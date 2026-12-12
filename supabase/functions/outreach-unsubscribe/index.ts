// outreach-unsubscribe
// --------------------
// The one-click unsubscribe target of the List-Unsubscribe header (RFC 8058).
// Mail apps POST here with no page, no login and no confirmation, so the
// website's /unsubscribe page cannot serve it: a single-page app cannot answer
// a POST.
//
// It calls claimreach_unsubscribe, which records a permanent opt-out for the
// address the message went to, and always answers 200, whether or not the
// token was known, so the endpoint cannot be used to check whether an address
// is on file. A GET (someone opening the link) is sent to the website's page.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SITE = "https://www.nowopenafrica.com";

Deno.serve(async (req) => {
  const token = (new URL(req.url).searchParams.get("t") ?? "").slice(0, 300);

  if (req.method === "GET") {
    return Response.redirect(`${SITE}/unsubscribe${token ? `?t=${encodeURIComponent(token)}` : ""}`, 303);
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  if (token) {
    const db = createClient(SUPABASE_URL, ANON_KEY);
    const { error } = await db.rpc("claimreach_unsubscribe", { p_token: token });
    // A failure must not be reported as success: the mail app may retry on 5xx.
    if (error) return new Response("Could not record the request", { status: 500 });
  }
  return new Response("Unsubscribed", { status: 200, headers: { "Content-Type": "text/plain" } });
});
