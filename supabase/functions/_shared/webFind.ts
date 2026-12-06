/**
 * A person's search, run across the open web, with every new business sent to
 * the Review queue. Shared by /instagram (instagram-intake, anonymous) and
 * /spotlight (spotlight-public, signed in) so both behave the same.
 *
 *   1. A website typed in the box is read directly (robots.txt honoured): free.
 *      A name, brand or handle goes to the web search (webBusinessSearch).
 *   2. Answers are cached per query for 7 days, and web searches are capped per
 *      UTC day for the whole platform: the free search allowance is small and
 *      shared, so one busy afternoon must not use up a week.
 *   3. Each business found is checked against NowOpen:
 *        listed  — already a listing (same website host or Instagram handle)
 *        filed   — already in the Review queue
 *        queued  — its Instagram handle is noted as a lead; the Instagram
 *                  Autopilot verifies and files it within about 15 minutes
 *        filed   — website only: the site's own details are read and filed now
 *      Everything filed is PENDING. A person approves it; nothing is published.
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { normalizeHandle } from "./discovery/instagram.ts";
import { noteSearchFinds } from "./instagramLeads.ts";
import { readWebsite } from "./spotlightResearch.ts";
import { fileFromSearch } from "./spotlightFiling.ts";
import { hostOf, searchWebForBusinesses, websiteInQuery, type WebFind } from "./webBusinessSearch.ts";

export type WebStatus = "listed" | "filed" | "queued" | null;
export interface WebResult extends WebFind {
  status: WebStatus;
  listing: { id: string; name: string | null; username: string | null } | null;
  /** What happened, in a sentence the page can show. */
  note: string | null;
}

const CACHE_DAYS = 7;
const SCOPE = "web_business_search";
const MAX_SITE_READS = 3;

export function queryKey(q: string): string {
  return String(q ?? "").toLowerCase().replace(/^@/, "").replace(/\s+/g, " ").trim().slice(0, 120);
}

export function dailyCap(): number {
  // Unset must mean the default: Number("") is 0, which would switch the web search off.
  const raw = (Deno.env.get("WEB_SEARCH_DAILY_CAP") ?? "").trim();
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 40;
}

/** Count one platform-wide web search for today; false when the day's allowance is spent. Staff count too. */
async function spendPlatformSearch(db: SupabaseClient): Promise<boolean> {
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  const window_start = day.toISOString();
  const { data } = await db.from("rate_limit_buckets").select("hits").eq("scope", SCOPE).eq("subject", "platform").eq("window_start", window_start).maybeSingle();
  const hits = Number((data as { hits?: number } | null)?.hits ?? 0);
  if (hits >= dailyCap()) return false;
  await db.from("rate_limit_buckets").upsert({ scope: SCOPE, subject: "platform", window_start, hits: hits + 1 }, { onConflict: "scope,subject,window_start" });
  return true;
}

async function findsFor(db: SupabaseClient, q: string): Promise<{ finds: WebFind[]; problem: string | null; cached: boolean }> {
  const site = websiteInQuery(q);
  if (site) {
    return { finds: [{ name: hostOf(site) ?? site, website: site, instagram: null, phone: null, address: null, city: null, country: null, summary: null, sources: [site] }], problem: null, cached: false };
  }
  const key = queryKey(q);
  const since = new Date(Date.now() - CACHE_DAYS * 86_400_000).toISOString();
  const { data: hit } = await db.from("web_business_search_cache").select("finds").eq("q_key", key).gte("created_at", since).maybeSingle();
  if (hit) return { finds: ((hit as { finds: WebFind[] }).finds ?? []), problem: null, cached: true };

  if (!(await spendPlatformSearch(db))) {
    return { finds: [], problem: "Today's web searches are used up. NowOpen and Instagram results still work; try the web again tomorrow, or type the website.", cached: false };
  }
  const r = await searchWebForBusinesses(q);
  if (r.errors.length) console.error("web search provider errors:", r.errors.join(" | "));
  if (r.ok) {
    await db.from("web_business_search_cache").upsert({ q_key: key, provider: r.provider, finds: r.finds, created_at: new Date().toISOString() }, { onConflict: "q_key" });
  }
  return { finds: r.finds, problem: r.problem, cached: false };
}

async function listingFor(db: SupabaseClient, f: WebFind) {
  const host = f.website ? hostOf(f.website) : null;
  if (host) {
    const { data } = await db.from("businesses").select("id,name,username,website").ilike("website", `%${host}%`)
      .eq("is_listable", true).eq("profile_state", "published").limit(5);
    const row = ((data ?? []) as Array<{ id: string; name: string | null; username: string | null; website: string | null }>)
      .find((r) => hostOf(r.website ?? "") === host);
    if (row) return { id: row.id, name: row.name, username: row.username };
  }
  return null;
}

export async function webFind(
  db: SupabaseClient,
  q: string,
  who: { id: string | null; staff: boolean },
  page: "instagram" | "spotlight",
): Promise<{ ok: boolean; results: WebResult[]; problem: string | null; cached: boolean }> {
  const { finds, problem, cached } = await findsFor(db, q);
  if (!finds.length) return { ok: !problem, results: [], problem, cached };

  // Instagram handles: one call classifies them all and queues the new ones for the Autopilot.
  const handles = finds.map((f) => f.instagram).filter(Boolean) as string[];
  const leads = handles.length
    ? await noteSearchFinds(db, handles, q, page).catch(() => ({ status: {} as Record<string, string>, listings: {} as Record<string, { id: string; name: string | null; username: string | null }> }))
    : { status: {} as Record<string, string>, listings: {} as Record<string, { id: string; name: string | null; username: string | null }> };

  let siteReads = 0;
  const results = await Promise.all(finds.map(async (f): Promise<WebResult> => {
    const h = f.instagram ? normalizeHandle(f.instagram) : null;
    const listedBySite = await listingFor(db, f);
    if (listedBySite) return { ...f, status: "listed", listing: listedBySite, note: "Already on NowOpen." };
    if (h && leads.status[h]) {
      const s = leads.status[h] as "listed" | "filed" | "queued";
      return {
        ...f, status: s, listing: leads.listings[h] ?? null,
        note: s === "listed" ? "Already on NowOpen." : s === "filed" ? "Already in our review queue." : "Not on NowOpen yet: added to our review queue automatically.",
      };
    }
    if (f.website && siteReads < MAX_SITE_READS) {
      siteReads++;
      const w = await readWebsite(f.website);
      if (!w.ok) return { ...f, status: null, listing: null, note: `Its website could not be read: ${w.reason}` };
      const c = (w.candidate ?? {}) as Record<string, unknown>;
      // The site's own details win; the search's are kept where the site is silent.
      const candidate = { ...c, name: c.name || f.name, phone: c.phone || f.phone, address: c.address || f.address, city: c.city || f.city };
      const filed = await fileFromSearch(db, { listing: null, instagram: null, website: { ok: true, url: w.url, candidate } }, who, {
        where: `a web search on /${page} for "${q.slice(0, 80)}"`,
        sources: f.sources,
      }).catch(() => null);
      const s: WebStatus = filed?.status === "filed" || filed?.status === "already_filed" ? "filed" : null;
      return {
        ...f, name: String(candidate.name || f.name), phone: (candidate.phone as string) || f.phone, address: (candidate.address as string) || f.address,
        status: s, listing: null, note: filed?.message ?? null,
      };
    }
    return { ...f, status: null, listing: null, note: null };
  }));
  return { ok: true, results, problem: null, cached };
}
