/**
 * Instagram accounts found by a search become Autopilot leads.
 *
 * Instagram has no name search, so /instagram and /spotlight check a few likely
 * usernames for what a person typed. Every real Business/Creator account that
 * comes back and is not on NowOpen yet is noted in instagram_discovery_queue
 * (found_via 'search'). The Instagram Autopilot reads that queue every 15
 * minutes and files each one into the Review queue, where a person approves it.
 * Nothing is published from a search.
 *
 * One status per account, so the page can say what will happen to it:
 *   listed   - already a NowOpen listing with this exact handle
 *   filed    - already in the Review queue
 *   queued   - noted now; the Autopilot files it on its next run
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { normalizeHandle } from "./discovery/instagram.ts";

export type LeadStatus = "listed" | "filed" | "queued";

export interface ListedRow { id: string; name: string | null; username: string | null; instagram: string | null }

/** Pure: which status each found handle gets, given what NowOpen already holds. */
export function classifyFinds(
  handles: string[],
  listed: Array<{ instagram: string | null }>,
  filedUrls: string[],
): Record<string, LeadStatus> {
  const listedSet = new Set(listed.map((r) => normalizeHandle(r.instagram ?? "")).filter(Boolean) as string[]);
  const filedSet = new Set(filedUrls.map((u) => normalizeHandle(u)).filter(Boolean) as string[]);
  const out: Record<string, LeadStatus> = {};
  for (const raw of handles) {
    const h = normalizeHandle(raw);
    if (!h) continue;
    out[h] = listedSet.has(h) ? "listed" : filedSet.has(h) ? "filed" : "queued";
  }
  return out;
}

/** Text kept with the lead so a reviewer sees why it was found. */
export function searchNote(query: string, page: "instagram" | "spotlight"): string {
  const q = String(query ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  return `search on /${page}: "${q}"`;
}

/**
 * Classify the accounts a search found and note the new ones as leads.
 * Returns each handle's status plus, for listed ones, the listing to link to.
 */
export async function noteSearchFinds(
  db: SupabaseClient,
  handles: string[],
  query: string,
  page: "instagram" | "spotlight",
): Promise<{ status: Record<string, LeadStatus>; listings: Record<string, { id: string; name: string | null; username: string | null }> }> {
  const clean = [...new Set(handles.map((h) => normalizeHandle(h)).filter(Boolean) as string[])];
  if (!clean.length) return { status: {}, listings: {} };

  const listedRows: Array<ListedRow> = [];
  for (const h of clean) {
    const { data, error } = await db.from("businesses").select("id,name,username,social_links")
      .eq("is_listable", true).eq("profile_state", "published")
      .ilike("social_links->>instagram", `%${h}%`).limit(10);
    if (error) throw new Error(`listing check failed: ${error.message}`);
    for (const r of (data ?? []) as Array<{ id: string; name: string | null; username: string | null; social_links: Record<string, string> | null }>) {
      listedRows.push({ id: r.id, name: r.name, username: r.username, instagram: r.social_links?.instagram ?? null });
    }
  }
  const { data: filedRows, error: fErr } = await db.from("radar_candidates").select("source_record_id")
    .in("source_record_id", clean.map((h) => `https://www.instagram.com/${h}/`));
  if (fErr) throw new Error(`review queue check failed: ${fErr.message}`);

  const status = classifyFinds(clean, listedRows, ((filedRows ?? []) as Array<{ source_record_id: string }>).map((r) => r.source_record_id));
  const listings: Record<string, { id: string; name: string | null; username: string | null }> = {};
  for (const r of listedRows) {
    const h = normalizeHandle(r.instagram ?? "");
    if (h && status[h] === "listed" && !listings[h]) listings[h] = { id: r.id, name: r.name, username: r.username };
  }

  const note = searchNote(query, page);
  for (const [h, s] of Object.entries(status)) {
    if (s !== "queued") continue;
    const { error } = await db.rpc("note_instagram_handle", { p_handle: h, p_via: "search", p_in: note });
    if (error) throw new Error(`could not queue @${h}: ${error.message}`);
  }
  return { status, listings };
}
