// spotlight-write
// ---------------
// Writes the copy for one Spotlight Studio feature, or one section of it.
//
// Admin only (the same caller() check as brand-social-generate: verify_jwt
// accepts the public anon key, so the user is resolved and is_admin() asked).
// The browser sends CONFIRMED facts only and runs guardCopy() over the answer;
// this function returns the model's raw text plus who answered, so a failure
// can be explained without reading dashboard logs.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { PATIENT_RETRY } from "../_shared/llm.ts";
import { taskAgent } from "../_shared/nowopenAi.ts";
import {
  sanitiseFacts, SPOTLIGHT_MAX_TOKENS, SPOTLIGHT_SECTIONS, SPOTLIGHT_SYSTEM, spotlightUserPrompt,
  type SpotlightSection,
} from "../_shared/spotlightWriter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function caller(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth) return null;
  const db = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await db.auth.getUser();
  if (ue || !u.user) return null;
  const { data, error } = await db.rpc("is_admin");
  if (error || data !== true) return null;
  return { db, userId: u.user.id, email: u.user.email ?? null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, reason: "error", detail: "Method not allowed" }, 405);

  const who = await caller(req);
  if (!who) return json({ ok: false, reason: "auth", detail: "Admins only." }, 401);

  let body: { facts?: unknown; section?: unknown; tone?: unknown; projectId?: unknown };
  try { body = await req.json(); } catch { return json({ ok: false, reason: "error", detail: "Invalid JSON" }, 400); }

  const facts = sanitiseFacts(body.facts);
  if (!facts.name) return json({ ok: false, reason: "error", detail: "A confirmed business name is needed before anything can be written." }, 400);
  const section = SPOTLIGHT_SECTIONS.includes(body.section as SpotlightSection) ? (body.section as SpotlightSection) : null;
  const tone = typeof body.tone === "string" ? body.tone : null;

  const outcome = await taskAgent("media.spotlight_write")(
    SPOTLIGHT_SYSTEM,
    [{ role: "user", content: spotlightUserPrompt(facts, section, tone) }],
    // Someone pressed Write and is watching a progress message: wait out a busy free tier.
    [], undefined, { maxTokens: SPOTLIGHT_MAX_TOKENS, retry: PATIENT_RETRY },
  );

  const { error: auditErr } = await who.db.from("audit_log").insert({
    actor_id: who.userId,
    actor_email: who.email,
    action: "spotlight_copy_generated",
    entity_type: "spotlight_project",
    entity_id: typeof body.projectId === "string" ? body.projectId.slice(0, 64) : null,
    detail: {
      section,
      ok: outcome.ok,
      provider: outcome.ok ? outcome.provider : null,
      reason: outcome.ok ? null : outcome.reason,
      output_tokens: outcome.ok ? outcome.usage?.outputTokens ?? null : null,
    },
  });

  if (!outcome.ok) {
    return json({ ok: false, reason: outcome.reason, detail: outcome.detail ?? null, status: outcome.status ?? null, auditError: auditErr?.message ?? null });
  }
  return json({ ok: true, text: outcome.text, provider: outcome.provider, model: outcome.model, auditError: auditErr?.message ?? null });
});
