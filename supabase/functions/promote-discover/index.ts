/**
 * promote-discover: record advertising structures mapped in OpenStreetMap
 * for the launch areas, as hidden discovered sites.
 *
 * Called weekly by pg_cron (tick_promote_discover) with x-automation-key, or
 * by an admin ("Fetch now" in the Integration Centre) with their own JWT.
 *
 * OpenStreetMap is open data (ODbL 1.0): reuse is allowed with the credit
 * "© OpenStreetMap contributors", which is stored on every site and on any
 * placement made from one.
 *
 * AWAITING AN OVERPASS ENDPOINT. The public server overpass-api.de answers
 * calls from Supabase with "Your queries are permanently banned ... install
 * your own Overpass API or use a commercial service" (seen 2026-12-12; the ban
 * is on the shared cloud addresses). Its public service is for human-operated
 * tools, so this function does not use it or any mirror to get round the ban.
 * Set the secret OVERPASS_URL to our own Overpass instance or a commercial
 * Overpass service we have an account with (its key, if any, in OVERPASS_KEY,
 * e.g. OVERPASS_URL=https://api.overspan.dev/api/interpreter); until then each run returns
 * "awaiting_endpoint" and records nothing.
 *
 * Nothing here is made public or offered for sale: promote_record_discovered
 * writes to an admin-only table. An admin decides whether to list a site.
 *
 * Body: {"mode":"osm"} (all areas) or {"mode":"osm","area":"Lagos"}
 */

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";

const OVERPASS = Deno.env.get("OVERPASS_URL") ?? "";
/** Optional API key, sent as a Bearer header (e.g. Overspan) so it never sits in a URL or a log. */
const OVERPASS_KEY = Deno.env.get("OVERPASS_KEY") ?? "";
const ATTEMPTS = 2; // 2 areas x 2 x 25 s + pause stays under the edge time limit
const RETRY_PAUSE_MS = 15_000;
const UA = "NowOpenPromoteDiscover/1.0 (+https://www.nowopenafrica.com)";
const FETCH_TIMEOUT_MS = 25_000;

/**
 * Launch areas (founder decision 5: Lagos and Abuja first), as boxes
 * (south, west, north, east) around the state boundary. Overpass area lookups
 * (by ISO code or by name) answered empty when called from Supabase on
 * 2026-12-12 while the same box query found the sites, so boxes are used.
 * A box reaches a little past the state line; the admin sees the map link.
 */
export const AREAS = [
  { name: "Lagos", bbox: "6.36,2.68,6.72,4.36", country: "NG" },
  { name: "Abuja (FCT)", bbox: "8.39,6.74,9.46,7.63", country: "NG" },
] as const;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-automation-key",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function isAdmin(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await asCaller.auth.getUser();
  if (ue || !u.user) return false;
  const { data, error } = await asCaller.rpc("is_admin");
  return !error && data === true;
}

interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** Overpass element → the record promote_record_discovered expects; null when it has no position. */
export function toRecord(e: OsmElement) {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  const tags = e.tags ?? {};
  return {
    external_id: `osm:${e.type}/${e.id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
    kind: tags.advertising ?? null,
    name: tags.name ?? null,
    operator: tags.operator ?? tags.brand ?? null,
    tags,
  };
}

/**
 * Overpass sometimes answers empty, 429 or 504 when it is at capacity. Retry a
 * few times with a pause; an empty answer after every attempt is recorded as
 * empty, and promote_record_discovered then marks nothing gone.
 */
async function fetchArea(bbox: string): Promise<{ elements: OsmElement[]; problems: string[] }> {
  const problems: string[] = [];
  for (let i = 0; i < ATTEMPTS; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, RETRY_PAUSE_MS));
    try {
      const elements = await fetchFrom(bbox);
      if (elements.length > 0) return { elements, problems };
      problems.push(`attempt ${i + 1}: empty`);
      if (i === ATTEMPTS - 1 && lastEmptyBody) problems.push(`last empty answer: ${lastEmptyBody}`);
    } catch (e) {
      if (e instanceof Refused) throw new Error(`Overpass refused: ${e.message}`);
      problems.push(`attempt ${i + 1}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (!problems.some((p) => p.endsWith(": empty"))) throw new Error(problems.join("; "));
  return { elements: [], problems };
}

let lastEmptyBody = "";

/** Overpass refused the query: retrying would not help. */
class Refused extends Error {}

async function fetchFrom(bbox: string): Promise<OsmElement[]> {
  const query = `[out:json][timeout:35];nwr["advertising"](${bbox});out tags center 5000;`;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(OVERPASS, {
      method: "POST",
      headers: {
        "User-Agent": UA, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded",
        ...(OVERPASS_KEY ? { Authorization: `Bearer ${OVERPASS_KEY}` } : {}),
      },
      body: new URLSearchParams({ data: query }),
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error(`Overpass answered ${res.status}`);
    const text = await res.text();
    let body: { elements?: OsmElement[]; remark?: string };
    try { body = JSON.parse(text); } catch { throw new Error(`Overpass sent non-JSON: ${text.slice(0, 160)}`); }
    // Overpass reports refusals (bans, quota) as {"error": "..."}: a failure, never "empty".
    const refusal = (body as { error?: unknown }).error;
    if (typeof refusal === "string") throw new Refused(refusal.slice(0, 200));
    if (!body.elements?.length) lastEmptyBody = text.slice(0, 300);
    // A remark means Overpass gave up part-way (timeout, memory): not a complete answer.
    if (body.remark) throw new Error(`Overpass incomplete: ${body.remark.slice(0, 200)}`);
    return body.elements ?? [];
  } finally {
    clearTimeout(t);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "POST only" }, 405);

  // Fail closed: no secret configured means no automation access at all.
  const automationKey = req.headers.get("x-automation-key");
  let allowed = false;
  if (automationKey !== null) {
    if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not set." }, 503);
    allowed = automationKey === AUTOMATION_SECRET;
  } else {
    allowed = await isAdmin(req);
  }
  if (!allowed) return json({ ok: false, reason: "Not allowed" }, 401);

  let body: { mode?: string; area?: string } = {};
  try { body = await req.json(); } catch { /* empty = osm, all areas */ }
  if ((body.mode ?? "osm") !== "osm") return json({ ok: false, reason: "Unknown mode" }, 400);
  const areas = body.area ? AREAS.filter((a) => a.name === body.area) : AREAS;
  if (areas.length === 0) return json({ ok: false, reason: "Unknown area" }, 400);
  if (!OVERPASS) {
    return json({
      ok: false,
      status: "awaiting_endpoint",
      reason: "No Overpass endpoint is set. The public overpass-api.de server bans calls from Supabase; set OVERPASS_URL to our own Overpass instance or a commercial Overpass service.",
    });
  }

  const results: unknown[] = [];
  for (const a of areas) {
    try {
      const got = await fetchArea(a.bbox);
      const records = got.elements.map(toRecord).filter((r) => r !== null);
      const { data, error } = await db.rpc("promote_record_discovered", {
        p_source: "openstreetmap", p_area: a.name, p_country: a.country, p_records: records,
      });
      if (error) throw new Error(error.message);
      results.push({ ...(data as Record<string, unknown>), problems: got.problems });
    } catch (e) {
      // One area failing leaves its sites as they were (nothing marked gone).
      results.push({ area: a.name, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return json({ ok: true, results });
});
