import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import {
  buildSearchPath, DEFAULT_SETTINGS, failureFor, MAGNIFIC_BASE, parseSearch, readSettings,
  searchKey, trimResults, type ProviderSettings, type StockFailure, type StockPage,
} from "../_shared/magnific.ts";

// Creative asset search for NowOpen Create (stage 01a).
//
// Magnific (formerly Freepik) stock search, proxied so the key never reaches a
// browser. SEARCH AND PREVIEW ONLY: this function never calls a download
// endpoint, stores no provider file and charges nothing. Placing an asset in a
// customer's design waits on the licence question recorded in
// docs/create-studio-upgrade/STAGE-0-AUDIT-2026-12-07.md.
//
//   GET   health: is search available, and with what settings
//   POST  { kind, term, page, orientation?, colour?, licence? }  → StockPage
//
// Secrets: MAGNIFIC_API_KEY (Supabase function secret). Without it the
// function answers ok:false reason "not_configured" and the editor hides the
// panel's search box rather than offering something that cannot work.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

// Search is free on the provider side, but it is still our key: a signed-in
// user gets 30 searches a minute, and one IP 60 (several people behind one
// office router are normal in Lagos).
const PER_USER = 30;
const PER_IP = 60;
const WINDOW_MS = 60_000;

// Same search from anyone returns the same public results, so a short
// in-isolate cache saves repeat calls when people page back and forth.
// Short on purpose: provider preview URLs can be signed and expire.
const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 500;
const cache = new Map<string, { at: number; page: StockPage }>();

const SETTINGS_MS = 60_000;
let settingsCache: { at: number; value: ProviderSettings } | null = null;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const fail = (reason: StockFailure, status = 200) => json({ ok: false, reason }, status);

/**
 * Admin settings row, or the defaults. A missing table (migration not yet
 * applied) or a read error falls back to the defaults rather than switching
 * search off: the defaults already hide premium and never allow insert.
 */
async function settings(): Promise<ProviderSettings> {
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_MS) return settingsCache.value;
  let value = DEFAULT_SETTINGS;
  if (serviceKey) {
    const db = createClient(supabaseUrl, serviceKey);
    const { data, error } = await db
      .from("creative_asset_providers")
      .select("search_enabled, enabled_kinds, show_premium")
      .eq("provider", "magnific")
      .maybeSingle();
    if (error) console.warn("creative-assets settings unread, using defaults:", error.code, error.message);
    else value = readSettings(data);
  }
  settingsCache = { at: Date.now(), value };
  return value;
}

async function signedInUser(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
  const { data, error } = await client.auth.getUser();
  return error || !data.user ? null : data.user.id;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  const key = Deno.env.get("MAGNIFIC_API_KEY") ?? "";
  const s = await settings();

  if (req.method === "GET") {
    return json({
      ok: true,
      provider: "magnific",
      configured: Boolean(key),
      searchEnabled: Boolean(key) && s.searchEnabled,
      enabledKinds: s.enabledKinds,
      showPremium: s.showPremium,
      // Stage 01a: there is no insert path at all, whatever the settings say.
      insertEnabled: false,
    });
  }
  if (req.method !== "POST") return json({ ok: false, reason: "bad_request" }, 405);

  if (!key) return fail("not_configured");
  if (!s.searchEnabled) return fail("disabled");

  const userId = await signedInUser(req);
  if (!userId) return json({ ok: false, reason: "auth_required" }, 401);
  if (isRateLimited(`u:${userId}`, PER_USER, WINDOW_MS) || isRateLimited(`ip:${getClientIp(req)}`, PER_IP, WINDOW_MS)) {
    return fail("rate_limited", 429);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return fail("bad_request", 400); }
  const search = parseSearch(body);
  if (!search) return fail("bad_request", 400);
  if (!s.enabledKinds.includes(search.kind)) return fail("disabled");
  // Premium hidden by the admin: the browser cannot ask for it anyway.
  if (!s.showPremium) search.licence = "free";

  const cacheKey = searchKey(search);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return json({ ok: true, cached: true, ...hit.page });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(`${MAGNIFIC_BASE}${buildSearchPath(search)}`, {
      headers: { "x-magnific-api-key": key, Accept: "application/json", "Accept-Language": "en-US" },
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error("magnific search failed", res.status, (await res.text()).slice(0, 200));
      return fail(failureFor(res.status));
    }
    const page = trimResults(search.kind, await res.json(), search.page);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(cacheKey, { at: Date.now(), page });
    return json({ ok: true, cached: false, ...page });
  } catch (error) {
    console.error("magnific search error", error instanceof Error ? error.message : error);
    return fail("unavailable");
  } finally {
    clearTimeout(timer);
  }
});
