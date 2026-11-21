/**
 * Look one business up and record how to reach it.
 *
 * Shared by `whatsapp-inbox` (an admin presses "Find contacts") and
 * `whatsapp-contact-sweep` (every 15 minutes). Reads only what the business
 * publishes itself, through the same `research()` Spotlight uses: the listing,
 * the Instagram profile via the official Graph API, and its own website and
 * Contact page with robots.txt honoured. It records findings; it never sends.
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { research } from "./spotlightResearch.ts";
import { ownWordsFacts, type IgResult, type ListingRow, type PageResult } from "./spotlight/facts.ts";
import { usageFromHeaders } from "./quota.ts";
import { gatherFindings, type Finding, type RawContact } from "./contactFinder.ts";

export interface EnrichResult {
  ok: boolean;
  findings: Finding[];
  added: number;
  outcome: "found" | "nothing" | "error" | "rate_limited";
  problems: string[];
  /** Highest Instagram usage percentage Meta reported, or null. */
  igSpent: number | null;
}

export async function enrichBusiness(service: SupabaseClient, businessId: string, trigger: "sweep" | "admin"): Promise<EnrichResult> {
  let r: Awaited<ReturnType<typeof research>>;
  try {
    // A few recent posts: businesses often put the number in a caption, not the bio.
    r = await research(service, { businessId }, { mediaLimit: 6, liveMedia: false });
  } catch (e) {
    const problems = [`Lookup failed: ${String(e).slice(0, 200)}`];
    await service.from("business_contact_sweeps").upsert({
      business_id: businessId, last_run_at: new Date().toISOString(), found: 0, outcome: "error", problems: problems.join(" "), trigger,
    });
    return { ok: false, findings: [], added: 0, outcome: "error", problems, igSpent: null };
  }

  const u = usageFromHeaders(r.igUsage ?? undefined);
  const igSpent = r.igUsage ? Math.max(u.callCount ?? 0, u.totalTime ?? 0, u.totalCpuTime ?? 0) : null;

  const listing = r.listing as unknown as ListingRow | null;
  const ig = r.instagram as IgResult | null;
  const site = r.website as PageResult | null;
  const raw: RawContact[] = [];

  if (listing) {
    raw.push({ kind: "phone", value: listing.phone, source: "listing" });
    raw.push({ kind: "whatsapp", value: listing.whatsapp, source: "listing" });
    raw.push({ kind: "email", value: listing.email, source: "listing" });
    const socials = (listing as unknown as { social_links?: Record<string, string> | null }).social_links ?? {};
    raw.push({ kind: "whatsapp", value: socials.whatsapp ?? null, source: "listing" });
  }
  if (site?.ok) {
    const url = site.url ?? null;
    raw.push({ kind: "phone", value: site.candidate?.phone, source: "website", sourceUrl: url });
    raw.push({ kind: "email", value: site.candidate?.email, source: "website", sourceUrl: url });
    for (const p of site.details?.facts?.phones ?? []) raw.push({ kind: "phone", value: p, source: "website", sourceUrl: url });
    raw.push({ kind: "whatsapp", value: site.details?.facts?.whatsapp, source: "website", sourceUrl: url });
  }
  if (ig?.ok) {
    // Instagram's own words: bio, link, captions, read by the Spotlight extractor.
    const facts = ownWordsFacts({ instagram: ig, website: null, listing: null });
    for (const k of ["phone", "whatsapp", "email"] as const) {
      const f = facts[k];
      if (f) raw.push({ kind: k, value: f.value, source: "instagram", sourceUrl: f.sourceUrl ?? ig.url ?? null });
    }
  }

  const findings = gatherFindings(raw);
  const now = new Date().toISOString();
  let added = 0;
  for (const f of findings) {
    const { data, error } = await service.from("business_contact_findings").upsert({
      business_id: businessId, kind: f.kind, value: f.value, wa_id: f.waId, source: f.source, source_url: f.sourceUrl,
      last_seen_at: now,
    }, { onConflict: "business_id,kind,value", ignoreDuplicates: false }).select("found_at");
    if (!error && data?.[0] && Date.parse(data[0].found_at as string) >= Date.parse(now) - 5_000) added += 1;
  }

  const rateLimited = r.igReason === "rate_limited";
  // Rate-limited only matters when nothing was found: the sweep retries those in an hour.
  const outcome: EnrichResult["outcome"] = findings.length ? "found" : rateLimited ? "rate_limited" : "nothing";
  await service.from("business_contact_sweeps").upsert({
    business_id: businessId, last_run_at: now, found: findings.length, outcome,
    problems: r.problems.length ? r.problems.join(" ").slice(0, 800) : null, trigger,
  });
  return { ok: true, findings, added, outcome, problems: r.problems, igSpent };
}
