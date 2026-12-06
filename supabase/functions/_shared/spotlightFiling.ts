/**
 * A business found through Spotlight search that is not on NowOpen yet goes
 * into the Review queue, so a person can approve its listing.
 *
 * Filed as a PENDING radar_candidates row with only what the business
 * published: for an Instagram account, what Instagram returned (post LINKS
 * only, never media; the category it gives itself); for a website, the site's
 * own name and contact details. Nothing is published here, and nothing is
 * filed twice: an existing candidate for the same account or site, under any
 * source, is reported instead.
 *
 * Sources: a visitor's search files under the visitor-request sources
 * (public_instagram, whose licence is exactly "at the request of a visitor who
 * entered the handle", and public_suggestion); a staff member's under
 * manual_extraction.
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { normalizeHandle } from "./discovery/instagram.ts";
import { probableDuplicate, tokens } from "./nameMatch.ts";
import { categoryFromSelfDescription } from "./selfCategory.ts";

export interface FilingResult {
  status: "filed" | "already_filed" | "listed" | "not_enough" | "error";
  message: string;
}

interface IgFound {
  ok?: boolean; handle?: string | null;
  profile?: {
    name?: string | null; biography?: string | null; website?: string | null;
    followersCount?: number | null; mediaCount?: number | null; profilePictureUrl?: string | null;
    media?: Array<{ permalink?: string | null }>;
  };
}
interface SiteFound { ok?: boolean; url?: string | null; candidate?: Record<string, unknown> | null }

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function similarListing(db: SupabaseClient, name: string): Promise<{ id: string; name: string | null } | null> {
  const t = tokens(name);
  if (t.length < 2) return null;
  const probe = t.reduce((a, b) => (b.length > a.length ? b : a));
  const { data } = await db.from("businesses").select("id,name").eq("is_listable", true).eq("profile_state", "published").ilike("name", `%${probe}%`).limit(200);
  const hit = probableDuplicate(name, (data ?? []) as { id: string; name: string | null }[]);
  return hit ? hit.listing : null;
}

export async function fileFromSearch(
  db: SupabaseClient,
  found: { listing: unknown; instagram: unknown; website: unknown },
  who: { id: string | null; staff: boolean },
  opts: { where?: string; sources?: string[] } = {},
): Promise<FilingResult> {
  if (found.listing) return { status: "listed", message: "Already on NowOpen." };
  const ig = (found.instagram ?? null) as IgFound | null;
  const site = (found.website ?? null) as SiteFound | null;
  const day = new Date().toISOString().slice(0, 10);
  const by = who.staff ? "a NowOpen staff member" : who.id ? "a signed-in visitor" : "a visitor";
  const where = opts.where ?? "Spotlight search";
  const seenAt = (opts.sources ?? []).filter(Boolean).slice(0, 4);
  const sourcesNote = seenAt.length ? ` Search results it was found in: ${seenAt.join(", ")}.` : "";

  // ── Instagram account ──
  const handle = ig?.ok ? normalizeHandle(ig.handle ?? null) : null;
  const name = str(ig?.profile?.name);
  if (handle && name) {
    const profileUrl = `https://www.instagram.com/${handle}/`;
    const { data: existing, error: exErr } = await db.from("radar_candidates").select("id,status").eq("source_record_id", profileUrl).limit(1);
    if (exErr) return { status: "error", message: `The Review queue could not be checked: ${exErr.message}` };
    if ((existing ?? []).length) return { status: "already_filed", message: "Already in NowOpen's review queue." };

    const p = ig!.profile!;
    const dup = await similarListing(db, name);
    const staged: Record<string, unknown> = { instagram: profileUrl, instagram_username: handle, retrieved_at: new Date().toISOString() };
    const posts = (p.media ?? []).map((m) => str(m.permalink)).filter(Boolean).slice(0, 12);
    if (posts.length) staged.instagram_recent_posts = posts;
    if (typeof p.followersCount === "number") staged.instagram_followers = p.followersCount;
    if (typeof p.mediaCount === "number") staged.instagram_media_count = p.mediaCount;
    if (p.profilePictureUrl) staged.instagram_profile_picture_url = p.profilePictureUrl;
    const cat = categoryFromSelfDescription(p.biography ?? null, name);

    const { error } = await db.from("radar_candidates").insert({
      duplicate_of: dup?.id ?? null,
      source_key: who.staff ? "manual_extraction" : "public_instagram",
      source_record_id: profileUrl,
      source_url: profileUrl,
      name: name.slice(0, 200),
      description: str(p.biography) || null,
      website: str(p.website) || null,
      status: "pending",
      category: cat?.category ?? null,
      profile: staged,
      submitted_by: who.id,
      decision_reason:
        `Found through ${where} by ${by} on ${day}. Fields are as Instagram returned them for a public Business/Creator account; nothing was inferred.`
        + (dup ? ` Name matches an existing listing, "${dup.name}" — check before publishing.` : ""),
    });
    if (error) return { status: "error", message: `Could not add it to the review queue: ${error.message}` };
    await db.from("instagram_handle_checks").upsert({
      handle, outcome: "extracted", reason: null, last_checked_at: new Date().toISOString(), list_source: "spotlight search",
    }, { onConflict: "handle" });
    return { status: "filed", message: "Not on NowOpen yet, so it was added to the review queue. A person checks it before it is published." };
  }

  // ── Website only ──
  const c = site?.ok ? (site.candidate ?? {}) : {};
  const siteName = str(c.name);
  const siteUrl = str(site?.url);
  if (siteName && siteUrl) {
    let origin = siteUrl;
    let domain = "";
    try { const u = new URL(siteUrl); origin = `${u.protocol}//${u.host}/`; domain = u.hostname.replace(/^www\./, ""); } catch { /* keep as is */ }
    const [bySource, byDomain] = await Promise.all([
      db.from("radar_candidates").select("id").eq("source_record_id", origin).limit(1),
      domain ? db.from("radar_candidates").select("id").eq("domain", domain).limit(1) : Promise.resolve({ data: [], error: null }),
    ]);
    const exErr = bySource.error ?? byDomain.error;
    if (exErr) return { status: "error", message: `The Review queue could not be checked: ${exErr.message}` };
    if ((bySource.data ?? []).length || (byDomain.data ?? []).length) return { status: "already_filed", message: "Already in NowOpen's review queue." };
    const dup = await similarListing(db, siteName);
    const { error } = await db.from("radar_candidates").insert({
      duplicate_of: dup?.id ?? null,
      source_key: who.staff ? "manual_extraction" : "public_suggestion",
      source_record_id: origin,
      source_url: siteUrl,
      name: siteName.slice(0, 200),
      website: origin,
      domain: domain || null,
      phone: str(c.phone) || null,
      email: str(c.email) || null,
      address: str(c.address) || null,
      city: str(c.city) || null,
      category: str(c.category) || null,
      status: "pending",
      submitted_by: who.id,
      decision_reason:
        `Found through ${where} by ${by} on ${day}, from the business's own website (structured details only; anything the site did not say came from the search results and needs checking).${sourcesNote}`
        + (dup ? ` Name matches an existing listing, "${dup.name}" — check before publishing.` : ""),
    });
    if (error) return { status: "error", message: `Could not add it to the review queue: ${error.message}` };
    return { status: "filed", message: "Not on NowOpen yet, so it was added to the review queue. A person checks it before it is published." };
  }

  return { status: "not_enough", message: "Not enough was found to add it to the review queue." };
}
