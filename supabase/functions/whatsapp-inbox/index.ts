/**
 * WhatsApp Command Centre: the server half of the admin inbox.
 *
 * Actions (POST JSON { action, ... }), all ADMIN ONLY:
 *   send      reply to a thread with free text, inside the 24h window
 *   suggest   ask the AI for a draft reply (never sends)
 *   templates list the WABA's message templates from Meta (read-only)
 *   media     download an inbound image / voice note / document for viewing
 *
 * Reuses `_shared/notify.ts` (the same Cloud API sender onboarding uses) and
 * `_shared/llm.ts` (the same model chain as the rest of the platform). No new
 * WhatsApp integration is introduced.
 *
 * verify_jwt is off in config.toml, because the gateway accepts the public
 * anon key as a valid JWT. The caller is resolved here with auth.getUser()
 * and must pass is_admin().
 */

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

import { sendWhatsAppText } from "../_shared/notify.ts";
import { runAgent } from "../_shared/llm.ts";
import {
  buildReplySystemPrompt, buildReplyUserPrompt, checkIdempotencyKey, checkReplyBody, isWaId,
  parseSuggestion, serviceWindow, type ThreadMessage,
} from "../_shared/whatsappInbox.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const service = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
const WHATSAPP_TOKEN = Deno.env.get("WHATSAPP_TOKEN") ?? "";
const WABA_ID = Deno.env.get("WHATSAPP_WABA_ID") ?? "";
const GRAPH = "https://graph.facebook.com/v21.0";

/** A reasoning model spends most of a small allowance thinking (see llm traps). */
const SUGGEST_MAX_TOKENS = 2400;
/** Largest media file this function will relay to the browser. */
const MAX_MEDIA_BYTES = 16 * 1024 * 1024;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
};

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
  return { userId: u.user.id };
}

async function loadThread(phone: string) {
  const { data, error } = await service
    .from("whatsapp_threads")
    .select("phone, display_name, last_inbound_at, marketing_consent")
    .eq("phone", phone)
    .maybeSingle();
  if (error) return { error: error.message };
  return { thread: data as { phone: string; display_name: string | null; last_inbound_at: string | null } | null };
}

// ── send ─────────────────────────────────────────────────────────────────

async function send(userId: string, input: Record<string, unknown>) {
  if (!isWaId(input.phone)) return json({ ok: false, error: "Unknown WhatsApp number." }, 400);
  const key = checkIdempotencyKey(input.idempotencyKey);
  if (!key) return json({ ok: false, error: "Missing send key; reload the inbox and try again." }, 400);
  const body = checkReplyBody(input.body);
  if (!body.ok) return json({ ok: false, error: body.reason }, 400);

  // Same key already used: return what happened the first time, send nothing.
  const { data: prior } = await service
    .from("whatsapp_outbound").select("id, status, error, provider_message_id").eq("idempotency_key", key).maybeSingle();
  if (prior) return json({ ok: prior.status === "sent", duplicate: true, row: prior });

  const loaded = await loadThread(input.phone);
  if ("error" in loaded) return json({ ok: false, error: `Could not read the thread: ${loaded.error}` }, 500);
  if (!loaded.thread) return json({ ok: false, error: "No conversation with this number. The inbox only replies to people who wrote in." }, 404);

  const base = {
    phone: input.phone, kind: "text", body: body.body, idempotency_key: key, sent_by: userId,
    ai_drafted: input.aiDrafted === true,
  };

  const window = serviceWindow(loaded.thread.last_inbound_at);
  if (!window.open) {
    const reason = "The 24-hour reply window has closed. WhatsApp only delivers free text within 24 hours of the person's last message; after that it needs an approved template.";
    await service.from("whatsapp_outbound").insert({ ...base, status: "refused", error: reason });
    return json({ ok: false, refused: true, error: reason }, 409);
  }

  // Claim the key BEFORE calling Meta, so a concurrent duplicate cannot also send.
  const { data: row, error: insErr } = await service
    .from("whatsapp_outbound").insert({ ...base, status: "sending" }).select("id").single();
  if (insErr || !row) {
    if (insErr?.code === "23505") return json({ ok: false, duplicate: true, error: "This reply is already being sent." }, 409);
    return json({ ok: false, error: `Could not record the reply: ${insErr?.message ?? "unknown"}` }, 500);
  }

  const result = await sendWhatsAppText(input.phone, body.body);
  const now = new Date().toISOString();

  if (!result.ok) {
    const error = result.skipped
      ? "WhatsApp is not configured on the server (WHATSAPP_TOKEN / WHATSAPP_PHONE_ID)."
      : [result.error, result.providerMessage].filter(Boolean).join(": ");
    await service.from("whatsapp_outbound").update({ status: "failed", error }).eq("id", row.id);
    return json({ ok: false, error }, 502);
  }

  await service.from("whatsapp_outbound").update({
    status: "sent", provider_message_id: result.messageId ?? null, delivery_status: "accepted", delivery_updated_at: now,
  }).eq("id", row.id);
  await service.from("whatsapp_threads").update({
    last_outbound_at: now, last_message_preview: body.body.slice(0, 160), unread_count: 0,
  }).eq("phone", input.phone);

  /*
   * "sent" means Meta accepted the request. Delivery arrives later through
   * whatsapp-webhook; the inbox shows "accepted" until then.
   */
  return json({ ok: true, id: row.id, messageId: result.messageId ?? null });
}

// ── suggest ──────────────────────────────────────────────────────────────

async function suggest(input: Record<string, unknown>) {
  if (!isWaId(input.phone)) return json({ ok: false, error: "Unknown WhatsApp number." }, 400);
  const loaded = await loadThread(input.phone);
  if ("error" in loaded) return json({ ok: false, error: loaded.error }, 500);
  if (!loaded.thread) return json({ ok: false, error: "No conversation with this number." }, 404);

  const { data: settings } = await service.from("whatsapp_settings").select("ai_mode").eq("id", true).maybeSingle();
  if (settings?.ai_mode === "off") return json({ ok: false, error: "AI drafting is switched off in Command Centre settings." }, 403);

  const [inb, outb, facts] = await Promise.all([
    service.from("whatsapp_inbound").select("body, message_type, received_at")
      .eq("from_phone", input.phone).order("received_at", { ascending: false }).limit(12),
    service.from("whatsapp_outbound").select("body, created_at")
      .eq("phone", input.phone).eq("status", "sent").order("created_at", { ascending: false }).limit(12),
    service.from("whatsapp_knowledge").select("topic, answer").eq("active", true).order("topic"),
  ]);
  if (inb.error || outb.error || facts.error) {
    return json({ ok: false, error: (inb.error ?? outb.error ?? facts.error)?.message }, 500);
  }

  const messages: ThreadMessage[] = [
    ...(inb.data ?? []).map((m) => ({ direction: "in" as const, body: m.body, type: m.message_type, at: m.received_at })),
    ...(outb.data ?? []).map((m) => ({ direction: "out" as const, body: m.body, at: m.created_at })),
  ].sort((a, b) => a.at.localeCompare(b.at)).slice(-12);
  if (!messages.some((m) => m.direction === "in")) return json({ ok: false, error: "Nothing from the customer to reply to." }, 400);

  const outcome = await runAgent(
    buildReplySystemPrompt(facts.data ?? []),
    [{ role: "user", content: buildReplyUserPrompt(messages, loaded.thread.display_name) }],
    [], undefined, { maxTokens: SUGGEST_MAX_TOKENS },
  );
  if (!outcome.ok) {
    const why = outcome.reason === "no_provider" ? "No AI provider key is configured."
      : outcome.reason === "rate_limited" ? "The AI provider is rate-limited right now. Try again in a minute."
      : outcome.reason === "auth" ? "The AI provider rejected its key."
      : "The AI provider did not answer.";
    return json({ ok: false, error: `${why} No draft was made.` }, 502);
  }
  const parsed = parseSuggestion(outcome.text);
  if (!parsed) return json({ ok: false, error: "The AI answered in a form that could not be read. No draft was made." }, 502);
  return json({ ok: true, suggestion: parsed, factsUsed: (facts.data ?? []).length });
}

// ── templates ────────────────────────────────────────────────────────────

async function templates() {
  if (!WHATSAPP_TOKEN || !WABA_ID) return json({ ok: false, error: "WHATSAPP_TOKEN or WHATSAPP_WABA_ID is not set." }, 503);
  const res = await fetch(
    `${GRAPH}/${WABA_ID}/message_templates?fields=name,status,category,language,components,quality_score&limit=100`,
    { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } },
  );
  const payload = await res.json().catch(() => null) as { data?: unknown[]; error?: { message?: string } } | null;
  if (!res.ok) return json({ ok: false, error: payload?.error?.message ?? `Meta returned ${res.status}` }, 502);
  return json({ ok: true, templates: payload?.data ?? [] });
}

// ── media ────────────────────────────────────────────────────────────────

async function media(input: Record<string, unknown>) {
  const id = typeof input.mediaId === "string" && /^[0-9]{5,30}$/.test(input.mediaId) ? input.mediaId : null;
  if (!id) return json({ ok: false, error: "Unknown media id." }, 400);
  // Only media that arrived in our own inbox, never an arbitrary Graph id.
  const { data: owned } = await service.from("whatsapp_inbound").select("id").eq("media_id", id).limit(1);
  if (!owned?.length) return json({ ok: false, error: "That media is not in the inbox." }, 404);
  if (!WHATSAPP_TOKEN) return json({ ok: false, error: "WHATSAPP_TOKEN is not set." }, 503);

  const meta = await fetch(`${GRAPH}/${id}`, { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } });
  const info = await meta.json().catch(() => null) as { url?: string; mime_type?: string; file_size?: number; error?: { message?: string } } | null;
  if (!meta.ok || !info?.url) {
    // Meta keeps inbound media for about 30 days; after that this is expected.
    return json({ ok: false, error: info?.error?.message ?? "Meta no longer has this file." }, 410);
  }
  if ((info.file_size ?? 0) > MAX_MEDIA_BYTES) return json({ ok: false, error: "The file is too large to preview here." }, 413);
  // Only Meta's own CDN, so a stored URL can never point this function elsewhere.
  const host = new URL(info.url).hostname;
  if (!/(^|\.)(fbsbx\.com|whatsapp\.net|fbcdn\.net)$/.test(host)) return json({ ok: false, error: "Unexpected media host." }, 502);

  const file = await fetch(info.url, { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } });
  if (!file.ok || !file.body) return json({ ok: false, error: `Download failed (${file.status}).` }, 502);
  return new Response(file.body, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": info.mime_type ?? "application/octet-stream",
      "Cache-Control": "private, no-store",
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);

  const who = await caller(req);
  if (!who) return json({ ok: false, error: "Admins only." }, 401);

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json({ ok: false, error: "Body must be JSON." }, 400);
  }

  try {
    switch (input.action) {
      case "send": return await send(who.userId, input);
      case "suggest": return await suggest(input);
      case "templates": return await templates();
      case "media": return await media(input);
      default: return json({ ok: false, error: "Unknown action." }, 400);
    }
  } catch (e) {
    console.error("whatsapp-inbox:", e);
    return json({ ok: false, error: "The inbox function failed. Nothing was sent." }, 500);
  }
});
