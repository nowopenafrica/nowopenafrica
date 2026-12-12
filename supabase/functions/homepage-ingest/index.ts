/**
 * homepage-ingest — read a pasted media link for a homepage slide (NIDE Phase 3).
 *
 * Admins only. Takes { url } and answers with what the link is (YouTube, Vimeo,
 * an image or a video file), a poster, the title and credit, the shape and, for
 * files, type and size. It reads only: nothing is saved here. The admin page
 * puts the answer into the slide form, and saving still goes through
 * homepage_save_item(), which checks the rules again.
 *
 * All the logic, including the address checks on every request and redirect,
 * is in ../_shared/homepageIngest.ts.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { ingestLink, type Fetcher, type Resolver } from "../_shared/homepageIngest.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function isAdmin(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth) return false;
  const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: auth } } });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return false;
  const { data: admin } = await client.rpc("is_admin");
  return admin === true;
}

/** DNS answers for the host, so a public name that points inside a private network is refused. */
const resolve: Resolver | undefined = typeof Deno.resolveDns === "function"
  ? async (host: string) => {
    const out: string[] = [];
    for (const type of ["A", "AAAA"] as const) {
      try { out.push(...(await Deno.resolveDns(host, type)) as string[]); } catch { /* no records of this type */ }
    }
    return out;
  }
  : undefined;

const fetcher: Fetcher = (url, init) => fetch(url, init);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, reason: "POST only." }, 405);
  if (!(await isAdmin(req))) return json({ ok: false, reason: "Admins only." }, 403);

  let url = "";
  try {
    const body = await req.json();
    url = String(body?.url ?? "");
  } catch {
    return json({ ok: false, reason: "Send JSON with a url." }, 400);
  }

  try {
    return json(await ingestLink(url, { fetch: fetcher, resolve }));
  } catch (e) {
    return json({ ok: false, reason: `Could not read that link: ${(e as Error)?.message ?? "unknown error"}` }, 200);
  }
});
