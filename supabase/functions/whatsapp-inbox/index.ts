/**
 * WhatsApp Command Centre: the server half of the admin inbox.
 *
 * Actions (POST JSON { action, ... }), all ADMIN ONLY:
 *   send      reply to a thread with free text, inside the 24h window
 *   suggest   ask the AI for a draft reply (never sends)
 *   templates list the WABA's message templates from Meta (read-only)
 *   media     download an inbound image / voice note / document for viewing
 *   start_chat     message a new number with an approved template
 *   import         add contacts from a CSV the browser parsed (re-validated here)
 *   broadcast_*    create / start / process / mark / state
 *   delete_thread  delete a conversation and its messages (an opt-out is kept)
 *   log_phone_send record a message handed to the admin's own WhatsApp app (wa.me)
 *   submit_template  send one of NowOpen's own templates to Meta for approval (messages nobody)
 *   enrich         look a business up now (listing, Instagram, website) and record its contacts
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

import { sendWhatsAppTemplate, sendWhatsAppText } from "../_shared/notify.ts";
import { taskAgent } from "../_shared/nowopenAi.ts";
import {
  buildReplySystemPrompt, buildReplyUserPrompt, checkIdempotencyKey, checkReplyBody, isWaId,
  parseSuggestion, serviceWindow, type ThreadMessage,
} from "../_shared/whatsappInbox.ts";
import {
  checkParams, cleanTag, eligibleFor, mergeConsent, renderBody, renderParams, templateUsable,
  type Consent, type TemplateInfo,
} from "../_shared/whatsappBulk.ts";
import { enrichBusiness } from "../_shared/contactEnrich.ts";
import { NOWOPEN_TEMPLATES, templateProblems } from "../_shared/nowopenTemplates.ts";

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

  const outcome = await taskAgent("operations.whatsapp_reply")(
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

let templateCache: { at: number; list: TemplateInfo[] } | null = null;

async function loadTemplates(): Promise<{ list: TemplateInfo[] } | { error: string; status: number }> {
  if (templateCache && Date.now() - templateCache.at < 60_000) return { list: templateCache.list };
  if (!WHATSAPP_TOKEN || !WABA_ID) return { error: "WHATSAPP_TOKEN or WHATSAPP_WABA_ID is not set.", status: 503 };
  const res = await fetch(
    `${GRAPH}/${WABA_ID}/message_templates?fields=name,status,category,language,components,quality_score&limit=100`,
    { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } },
  );
  const payload = await res.json().catch(() => null) as { data?: TemplateInfo[]; error?: { message?: string } } | null;
  if (!res.ok) return { error: payload?.error?.message ?? `Meta returned ${res.status}`, status: 502 };
  templateCache = { at: Date.now(), list: payload?.data ?? [] };
  return { list: templateCache.list };
}

async function templates() {
  const r = await loadTemplates();
  if ("error" in r) return json({ ok: false, error: r.error }, r.status);
  return json({ ok: true, templates: r.list });
}

/** Re-read from Meta at send time: a template the browser listed may since have been paused. */
async function usableTemplate(name: unknown, language: unknown): Promise<{ t: TemplateInfo } | { error: string }> {
  if (typeof name !== "string" || typeof language !== "string") return { error: "Choose a template." };
  const r = await loadTemplates();
  if ("error" in r) return { error: r.error };
  const t = r.list.find((x) => x.name === name && x.language === language);
  if (!t) return { error: `Template ${name} (${language}) is not on the account.` };
  const u = templateUsable(t);
  if (!u.ok) return { error: `${name} cannot be sent: ${u.reason}.` };
  return { t };
}

// ── delete a chat ────────────────────────────────────────────────────────

/**
 * Deletes every message, reply and note for a number. If the person opted
 * out, the contact row itself stays (emptied), because deleting it would
 * forget their STOP and let a later import or bulk send reach them again.
 */
async function deleteThread(input: Record<string, unknown>) {
  if (!isWaId(input.phone)) return json({ ok: false, error: "Unknown WhatsApp number." }, 400);
  const phone = input.phone;
  const { data: t, error: te } = await service.from("whatsapp_threads").select("phone, marketing_consent").eq("phone", phone).maybeSingle();
  if (te) return json({ ok: false, error: te.message }, 500);
  if (!t) return json({ ok: false, error: "That conversation no longer exists." }, 404);

  const inbound = await service.from("whatsapp_inbound").delete({ count: "exact" }).eq("from_phone", phone);
  if (inbound.error) return json({ ok: false, error: `Could not delete messages: ${inbound.error.message}` }, 500);

  if (t.marketing_consent === "opted_out") {
    const [o, n] = await Promise.all([
      service.from("whatsapp_outbound").delete({ count: "exact" }).eq("phone", phone),
      service.from("whatsapp_thread_notes").delete().eq("phone", phone),
    ]);
    if (o.error || n.error) return json({ ok: false, error: (o.error ?? n.error)?.message }, 500);
    await service.from("whatsapp_threads").update({
      last_message_preview: null, unread_count: 0, last_inbound_at: null, last_outbound_at: null, status: "resolved", tags: [],
    }).eq("phone", phone);
    return json({ ok: true, deletedMessages: (inbound.count ?? 0) + (o.count ?? 0), keptOptOut: true });
  }

  // Replies, notes and bulk-recipient rows go with the thread (foreign keys cascade).
  const { count: replies } = await service.from("whatsapp_outbound").select("id", { count: "exact", head: true }).eq("phone", phone);
  const { error: de } = await service.from("whatsapp_threads").delete().eq("phone", phone);
  if (de) return json({ ok: false, error: `Could not delete the conversation: ${de.message}` }, 500);
  return json({ ok: true, deletedMessages: (inbound.count ?? 0) + (replies ?? 0), keptOptOut: false });
}

// ── a message sent from the admin's phone ────────────────────────────────

async function logPhoneSend(userId: string, input: Record<string, unknown>) {
  if (!isWaId(input.phone)) return json({ ok: false, error: "Unknown WhatsApp number." }, 400);
  const key = checkIdempotencyKey(input.idempotencyKey);
  if (!key) return json({ ok: false, error: "Missing key." }, 400);
  const body = checkReplyBody(input.body);
  if (!body.ok) return json({ ok: false, error: body.reason }, 400);
  const { data: t } = await service.from("whatsapp_threads").select("phone, marketing_consent").eq("phone", input.phone).maybeSingle();
  if (!t) {
    const name = typeof input.name === "string" && input.name.trim() ? input.name.trim().slice(0, 120) : null;
    const { error } = await service.from("whatsapp_threads").insert({ phone: input.phone, display_name: name, source: "manual", status: "open" });
    if (error && error.code !== "23505") return json({ ok: false, error: error.message }, 500);
  } else if (t.marketing_consent === "opted_out") {
    // Still recorded (the admin chose to), but they should know.
    await service.from("whatsapp_outbound").insert({
      phone: input.phone, kind: "text", body: body.body, idempotency_key: key, sent_by: userId, status: "opened_on_phone",
    });
    return json({ ok: true, warning: "This person opted out of messages from NowOpen." });
  }
  const { error } = await service.from("whatsapp_outbound").insert({
    phone: input.phone, kind: "text", body: body.body, idempotency_key: key, sent_by: userId, status: "opened_on_phone",
  });
  if (error && error.code !== "23505") return json({ ok: false, error: error.message }, 500);
  await service.from("whatsapp_threads").update({ last_outbound_at: new Date().toISOString(), last_message_preview: body.body.slice(0, 160) })
    .eq("phone", input.phone);
  return json({ ok: true });
}

// ── NowOpen's own templates ──────────────────────────────────────────────

/** Only names from the catalogue: the wording is reviewed in code, not typed in a browser. */
async function submitTemplate(input: Record<string, unknown>) {
  const t = NOWOPEN_TEMPLATES.find((x) => x.name === input.name);
  if (!t) return json({ ok: false, error: "Not one of NowOpen's templates." }, 400);
  const problems = templateProblems(t);
  if (problems.length) return json({ ok: false, error: `Template has problems: ${problems.join("; ")}` }, 400);
  if (!WHATSAPP_TOKEN || !WABA_ID) return json({ ok: false, error: "WHATSAPP_TOKEN or WHATSAPP_WABA_ID is not set." }, 503);

  const res = await fetch(`${GRAPH}/${WABA_ID}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: t.name, language: "en", category: t.category,
      components: [{ type: "BODY", text: t.body, example: { body_text: [t.example] } }],
    }),
  });
  const out = await res.json().catch(() => null) as
    { id?: string; status?: string; category?: string; error?: { message?: string; error_user_msg?: string } } | null;
  templateCache = null; // the next list shows it
  if (!res.ok) {
    // Meta's own words: "already exists", a wording rule, a category refusal.
    return json({ ok: false, error: out?.error?.error_user_msg ?? out?.error?.message ?? `Meta returned ${res.status}` }, 502);
  }
  return json({ ok: true, name: t.name, id: out?.id ?? null, status: out?.status ?? "PENDING", category: out?.category ?? t.category });
}

// ── new chat ─────────────────────────────────────────────────────────────

async function startChat(userId: string, input: Record<string, unknown>) {
  if (!isWaId(input.phone)) return json({ ok: false, error: "Enter the number with its country code, e.g. +234 803 000 0000." }, 400);
  const key = checkIdempotencyKey(input.idempotencyKey);
  if (!key) return json({ ok: false, error: "Missing send key; reload and try again." }, 400);
  const { data: prior } = await service.from("whatsapp_outbound").select("id, status, error").eq("idempotency_key", key).maybeSingle();
  if (prior) return json({ ok: prior.status === "sent", duplicate: true, row: prior });

  const tpl = await usableTemplate(input.template, input.language);
  if ("error" in tpl) return json({ ok: false, error: tpl.error }, 400);
  const params = checkParams(tpl.t, input.params);
  if (!params.ok) return json({ ok: false, error: params.reason }, 400);

  const name = typeof input.name === "string" && input.name.trim() ? input.name.trim().slice(0, 120) : null;
  const { data: existing, error: exErr } = await service.from("whatsapp_threads")
    .select("phone, display_name, marketing_consent").eq("phone", input.phone).maybeSingle();
  if (exErr) return json({ ok: false, error: `Could not read the contact: ${exErr.message}` }, 500);
  if (!existing) {
    const { error } = await service.from("whatsapp_threads").insert({ phone: input.phone, display_name: name, source: "manual", status: "open" });
    if (error && error.code !== "23505") return json({ ok: false, error: `Could not create the contact: ${error.message}` }, 500);
  }
  const consent = (existing?.marketing_consent ?? "unknown") as Consent;
  const ok = eligibleFor(tpl.t.category, consent);
  if (!ok.ok) {
    const why = ok.reason === "opted_out" ? "This person opted out of messages from NowOpen."
      : ok.reason === "no_marketing_consent" ? "This is a MARKETING template and this person has no recorded marketing opt-in."
      : "This template category cannot start a chat.";
    return json({ ok: false, refused: true, error: why }, 409);
  }

  const values = renderParams(params.spec, { name: name ?? existing?.display_name ?? null, phone: input.phone });
  const body = renderBody(tpl.t, values);
  const { data: row, error: insErr } = await service.from("whatsapp_outbound").insert({
    phone: input.phone, kind: "template", template_name: tpl.t.name, template_language: tpl.t.language, body,
    idempotency_key: key, sent_by: userId, status: "sending",
  }).select("id").single();
  if (insErr || !row) return json({ ok: false, error: insErr?.code === "23505" ? "Already sending." : `Could not record: ${insErr?.message}` }, 409);

  const result = await sendWhatsAppTemplate(input.phone, { template: tpl.t.name, lang: tpl.t.language, params: values });
  const now = new Date().toISOString();
  if (!result.ok) {
    const error = result.skipped ? "WhatsApp is not configured on the server." : [result.error, result.providerMessage].filter(Boolean).join(": ");
    await service.from("whatsapp_outbound").update({ status: "failed", error }).eq("id", row.id);
    return json({ ok: false, error }, 502);
  }
  await service.from("whatsapp_outbound").update({
    status: "sent", provider_message_id: result.messageId ?? null, delivery_status: "accepted", delivery_updated_at: now,
  }).eq("id", row.id);
  await service.from("whatsapp_threads").update({ last_outbound_at: now, last_message_preview: body.slice(0, 160) }).eq("phone", input.phone);
  return json({ ok: true, id: row.id });
}

// ── import ───────────────────────────────────────────────────────────────

const MAX_IMPORT = 5000;
type ThreadLite = { display_name: string | null; tags: string[]; marketing_consent: Consent; business_id: string | null };

async function importContacts(userId: string, input: Record<string, unknown>) {
  const rows = Array.isArray(input.rows) ? input.rows as Array<Record<string, unknown>> : [];
  if (!rows.length) return json({ ok: false, error: "No contacts to import." }, 400);
  if (rows.length > MAX_IMPORT) return json({ ok: false, error: `At most ${MAX_IMPORT} contacts per import.` }, 400);
  const consent = input.consent === "opted_in" ? "opted_in" : input.consent === "unknown" ? "unknown" : null;
  if (!consent) return json({ ok: false, error: "Say what consent these people gave." }, 400);
  const consentSource = typeof input.consentSource === "string" ? input.consentSource.trim().slice(0, 300) : "";
  if (consent === "opted_in" && !consentSource) return json({ ok: false, error: "An opt-in needs a source: where and when these people agreed." }, 400);
  const tag = typeof input.tag === "string" ? cleanTag(input.tag) : "";

  // Re-validate everything the browser sent; the browser is not trusted.
  const clean = new Map<string, { name: string | null; tags: string[]; businessId: string | null }>();
  let rejected = 0;
  for (const r of rows) {
    if (!isWaId(r.waId)) { rejected += 1; continue; }
    const tags = Array.isArray(r.tags)
      ? (r.tags as unknown[]).filter((t): t is string => typeof t === "string").map(cleanTag).filter(Boolean).slice(0, 10) : [];
    if (tag) tags.push(tag);
    const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 120) : null;
    const prev = clean.get(r.waId);
    const businessId = typeof r.businessId === "string" && /^[0-9a-f-]{36}$/i.test(r.businessId) ? r.businessId : null;
    clean.set(r.waId, { name: prev?.name ?? name, tags: [...new Set([...(prev?.tags ?? []), ...tags])], businessId: prev?.businessId ?? businessId });
  }
  if (!clean.size) return json({ ok: false, error: "None of the numbers were valid." }, 400);

  const { data: imp, error: impErr } = await service.from("whatsapp_imports").insert({
    file_name: typeof input.fileName === "string" ? input.fileName.slice(0, 200) : null,
    tag: tag || null, consent_basis: consent, consent_source: consentSource || null,
    total: rows.length, rejected, created_by: userId,
  }).select("id").single();
  if (impErr || !imp) return json({ ok: false, error: `Could not record the import: ${impErr?.message}` }, 500);

  const phones = [...clean.keys()];
  const existing = new Map<string, ThreadLite>();
  for (let i = 0; i < phones.length; i += 500) {
    const { data, error } = await service.from("whatsapp_threads")
      .select("phone, display_name, tags, marketing_consent, business_id").in("phone", phones.slice(i, i + 500));
    if (error) return json({ ok: false, error: `Could not read existing contacts: ${error.message}` }, 500);
    for (const t of (data ?? []) as Array<ThreadLite & { phone: string }>) existing.set(t.phone, t);
  }

  const now = new Date().toISOString();
  const inserts: Record<string, unknown>[] = [];
  let updated = 0;
  for (const [phone, c] of clean) {
    const e = existing.get(phone);
    if (!e) {
      inserts.push({
        phone, display_name: c.name, tags: c.tags, source: "import", import_id: imp.id, status: "open", business_id: c.businessId,
        marketing_consent: consent, consent_at: consent === "opted_in" ? now : null,
        consent_source: consent === "opted_in" ? consentSource : null,
      });
      continue;
    }
    const merged = mergeConsent(e.marketing_consent, consent);
    const patch: Record<string, unknown> = {
      display_name: e.display_name ?? c.name,
      tags: [...new Set([...(e.tags ?? []), ...c.tags])],
      business_id: e.business_id ?? c.businessId,
    };
    if (merged !== e.marketing_consent) {
      patch.marketing_consent = merged; patch.consent_at = now; patch.consent_source = consentSource;
    }
    const { error } = await service.from("whatsapp_threads").update(patch).eq("phone", phone);
    if (!error) updated += 1;
  }
  let created = 0;
  for (let i = 0; i < inserts.length; i += 500) {
    const chunk = inserts.slice(i, i + 500);
    const { error } = await service.from("whatsapp_threads").insert(chunk);
    if (error) {
      await service.from("whatsapp_imports").update({ created, updated }).eq("id", imp.id);
      return json({ ok: false, error: `Stopped after ${created} new contacts: ${error.message}` }, 500);
    }
    created += chunk.length;
  }
  await service.from("whatsapp_imports").update({ created, updated }).eq("id", imp.id);
  return json({ ok: true, importId: imp.id, created, updated, rejected, tag: tag || null });
}

// ── broadcasts ───────────────────────────────────────────────────────────

type AudienceRow = { phone: string; display_name: string | null; marketing_consent: Consent };

/** Contacts matching an audience, read in pages (PostgREST caps a response at 1000 rows). */
async function audienceContacts(tags: string[]): Promise<AudienceRow[]> {
  const out: AudienceRow[] = [];
  for (let from = 0; ; from += 1000) {
    let q = service.from("whatsapp_threads").select("phone, display_name, marketing_consent").order("phone").range(from, from + 999);
    if (tags.length) q = q.overlaps("tags", tags);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...(data ?? []) as AudienceRow[]);
    if (!data || data.length < 1000) break;
  }
  return out;
}

const MAX_BROADCAST = 2000;

async function broadcastCreate(userId: string, input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : "";
  if (!name) return json({ ok: false, error: "Name the broadcast." }, 400);
  const mode = input.mode === "api" || input.mode === "phone" ? input.mode : null;
  if (!mode) return json({ ok: false, error: "Choose how to send." }, 400);
  const aud = (input.audience ?? {}) as Record<string, unknown>;
  const tags = Array.isArray(aud.tags)
    ? (aud.tags as unknown[]).filter((t): t is string => typeof t === "string").map(cleanTag).filter(Boolean) : [];
  const onlyOptedIn = aud.onlyOptedIn === true;

  let tpl: TemplateInfo | null = null;
  let params: unknown = null;
  let message: string | null = null;
  if (mode === "api") {
    const r = await usableTemplate(input.template, input.language);
    if ("error" in r) return json({ ok: false, error: r.error }, 400);
    const p = checkParams(r.t, input.params);
    if (!p.ok) return json({ ok: false, error: p.reason }, 400);
    tpl = r.t; params = p.spec;
  } else {
    message = typeof input.message === "string" ? input.message.trim() : "";
    if (!message) return json({ ok: false, error: "Write the message." }, 400);
    if (message.length > 3000) return json({ ok: false, error: "Keep the message under 3,000 characters (it travels in a link)." }, 400);
  }

  const contacts = await audienceContacts(tags);
  const excluded: Record<string, number> = {};
  const recipients: Array<{ phone: string; display_name: string | null }> = [];
  for (const c of contacts) {
    let reason: string | null = null;
    if (c.marketing_consent === "opted_out") reason = "opted_out";
    else if (onlyOptedIn && c.marketing_consent !== "opted_in") reason = "no_marketing_consent";
    else if (tpl) { const e = eligibleFor(tpl.category, c.marketing_consent); if (!e.ok) reason = e.reason; }
    if (reason) excluded[reason] = (excluded[reason] ?? 0) + 1;
    else recipients.push({ phone: c.phone, display_name: c.display_name });
  }
  if (!recipients.length) return json({ ok: false, error: "No one in this audience can receive it.", excluded }, 400);
  if (recipients.length > MAX_BROADCAST) {
    return json({ ok: false, error: `${recipients.length} recipients; split it into groups of ${MAX_BROADCAST} or fewer with tags.`, excluded }, 400);
  }

  const { data: b, error } = await service.from("whatsapp_broadcasts").insert({
    name, mode, created_by: userId, status: "draft", total: recipients.length, excluded,
    template_name: tpl?.name ?? null, template_language: tpl?.language ?? null, template_category: tpl?.category ?? null,
    params, message, audience: { tags, onlyOptedIn },
  }).select("id").single();
  if (error || !b) return json({ ok: false, error: `Could not save: ${error?.message}` }, 500);
  for (let i = 0; i < recipients.length; i += 500) {
    const { error: re } = await service.from("whatsapp_broadcast_recipients")
      .insert(recipients.slice(i, i + 500).map((r) => ({ broadcast_id: b.id, phone: r.phone, display_name: r.display_name })));
    if (re) {
      await service.from("whatsapp_broadcasts").delete().eq("id", b.id);
      return json({ ok: false, error: `Could not queue recipients: ${re.message}` }, 500);
    }
  }
  return json({ ok: true, id: b.id, total: recipients.length, excluded });
}

type Broadcast = {
  id: string; mode: "api" | "phone"; status: string; total: number;
  template_name: string | null; template_language: string | null; params: unknown;
};

async function loadBroadcast(id: unknown): Promise<Broadcast | null> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data, error } = await service.from("whatsapp_broadcasts").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Broadcast | null;
}

async function recount(id: string) {
  const counts: Record<string, number> = {};
  for (const st of ["queued", "sending", "sent", "failed", "skipped"]) {
    const { count } = await service.from("whatsapp_broadcast_recipients").select("id", { count: "exact", head: true })
      .eq("broadcast_id", id).eq("status", st);
    counts[st] = count ?? 0;
  }
  return counts;
}

async function broadcastStart(userId: string, input: Record<string, unknown>) {
  const b = await loadBroadcast(input.id);
  if (!b) return json({ ok: false, error: "Broadcast not found." }, 404);
  if (b.status !== "draft") return json({ ok: false, error: `It is already ${b.status}.` }, 409);
  // The admin typed the recipient count: a typo or a stale screen cannot start it.
  if (Number(input.confirmTotal) !== b.total) return json({ ok: false, error: `Type ${b.total} to confirm.` }, 400);
  await service.from("whatsapp_broadcasts")
    .update({ status: "sending", confirmed_by: userId, confirmed_at: new Date().toISOString() }).eq("id", b.id);
  return json({ ok: true });
}

/** Meta codes after which continuing would only fail every remaining send, or harm the number. */
const STOP_CODES = [131042, 131031, 131048, 131056, 130429, 368, 131047];
const BATCH = 10;

async function broadcastProcess(userId: string, input: Record<string, unknown>) {
  const b = await loadBroadcast(input.id);
  if (!b) return json({ ok: false, error: "Broadcast not found." }, 404);
  if (b.mode !== "api") return json({ ok: false, error: "Phone broadcasts are sent by hand." }, 400);
  if (b.status !== "sending") return json({ ok: true, status: b.status, counts: await recount(b.id) });

  // Meta reports a delivery failure later, by webhook. Stop at the first sign of a blocker.
  const { data: bad } = await service.from("whatsapp_outbound").select("failure_code, failure_detail, failure_advice")
    .eq("broadcast_id", b.id).eq("delivery_status", "failed").in("failure_code", STOP_CODES).limit(1);
  if (bad?.length) {
    await service.from("whatsapp_broadcasts").update({ status: "paused" }).eq("id", b.id);
    return json({ ok: true, status: "paused", stoppedBy: bad[0], counts: await recount(b.id) });
  }

  const r = await usableTemplate(b.template_name, b.template_language);
  if ("error" in r) {
    await service.from("whatsapp_broadcasts").update({ status: "paused" }).eq("id", b.id);
    return json({ ok: false, error: `Paused: ${r.error}` }, 409);
  }
  const spec = checkParams(r.t, b.params);
  if (!spec.ok) return json({ ok: false, error: spec.reason }, 409);

  const { data: queued } = await service.from("whatsapp_broadcast_recipients").select("id, phone, display_name")
    .eq("broadcast_id", b.id).eq("status", "queued").order("id").limit(BATCH);
  let tried = 0;
  let syncFail = 0;
  for (const rec of (queued ?? []) as Array<{ id: string; phone: string; display_name: string | null }>) {
    // Claim: only one worker can move a row out of 'queued'.
    const { data: claimed } = await service.from("whatsapp_broadcast_recipients").update({ status: "sending" })
      .eq("id", rec.id).eq("status", "queued").select("id");
    if (!claimed?.length) continue;

    // Consent can change after the broadcast was built (someone sent STOP).
    const { data: t } = await service.from("whatsapp_threads").select("marketing_consent, display_name").eq("phone", rec.phone).maybeSingle();
    const ok = eligibleFor(r.t.category, (t?.marketing_consent ?? "unknown") as Consent);
    if (!ok.ok) {
      await service.from("whatsapp_broadcast_recipients").update({ status: "skipped", error: ok.reason }).eq("id", rec.id);
      continue;
    }
    tried += 1;
    const values = renderParams(spec.spec, { name: t?.display_name ?? rec.display_name, phone: rec.phone });
    const body = renderBody(r.t, values);
    const { data: out } = await service.from("whatsapp_outbound").insert({
      phone: rec.phone, kind: "template", template_name: r.t.name, template_language: r.t.language, body,
      idempotency_key: `bc-${rec.id}`, sent_by: userId, status: "sending", broadcast_id: b.id,
    }).select("id").single();
    const res = await sendWhatsAppTemplate(rec.phone, { template: r.t.name, lang: r.t.language, params: values });
    const now = new Date().toISOString();
    if (res.ok) {
      if (out) {
        await service.from("whatsapp_outbound").update({
          status: "sent", provider_message_id: res.messageId ?? null, delivery_status: "accepted", delivery_updated_at: now,
        }).eq("id", out.id);
      }
      await service.from("whatsapp_broadcast_recipients").update({ status: "sent", sent_at: now, outbound_id: out?.id ?? null }).eq("id", rec.id);
      await service.from("whatsapp_threads").update({ last_outbound_at: now, last_message_preview: body.slice(0, 160) }).eq("phone", rec.phone);
    } else {
      syncFail += 1;
      const error = [res.error, res.providerMessage].filter(Boolean).join(": ") || "WhatsApp is not configured";
      if (out) await service.from("whatsapp_outbound").update({ status: "failed", error }).eq("id", out.id);
      await service.from("whatsapp_broadcast_recipients").update({ status: "failed", error, outbound_id: out?.id ?? null }).eq("id", rec.id);
    }
    await new Promise((done) => setTimeout(done, 250));
  }

  const counts = await recount(b.id);
  let status = "sending";
  if (tried >= 3 && syncFail === tried) status = "paused"; // Meta refused every send in the batch
  else if (counts.queued === 0 && counts.sending === 0) status = "done";
  await service.from("whatsapp_broadcasts").update({ status, sent: counts.sent, failed: counts.failed }).eq("id", b.id);
  return json({ ok: true, status, counts });
}

async function broadcastMark(input: Record<string, unknown>) {
  const b = await loadBroadcast(input.id);
  if (!b || b.mode !== "phone") return json({ ok: false, error: "Phone broadcast not found." }, 404);
  // 'done' too, so a tap marked by mistake can be undone after the last one.
  if (b.status !== "sending" && b.status !== "done") return json({ ok: false, error: `It is ${b.status}.` }, 409);
  const st = input.status === "sent" || input.status === "skipped" || input.status === "queued" ? input.status : null;
  if (!st || typeof input.recipientId !== "string") return json({ ok: false, error: "Bad request." }, 400);
  const { error } = await service.from("whatsapp_broadcast_recipients")
    .update({ status: st, sent_at: st === "sent" ? new Date().toISOString() : null })
    .eq("id", input.recipientId).eq("broadcast_id", b.id);
  if (error) return json({ ok: false, error: error.message }, 500);
  const counts = await recount(b.id);
  const status = counts.queued === 0 ? "done" : "sending";
  await service.from("whatsapp_broadcasts").update({ status, sent: counts.sent }).eq("id", b.id);
  return json({ ok: true, status, counts });
}

async function broadcastState(input: Record<string, unknown>) {
  const b = await loadBroadcast(input.id);
  if (!b) return json({ ok: false, error: "Broadcast not found." }, 404);
  const to = input.to;
  const allowed: Record<string, string[]> = { paused: ["sending"], sending: ["paused"], cancelled: ["draft", "sending", "paused"] };
  if (typeof to !== "string" || !allowed[to]?.includes(b.status)) {
    return json({ ok: false, error: `Cannot go from ${b.status} to ${String(to)}.` }, 409);
  }
  await service.from("whatsapp_broadcasts").update({ status: to }).eq("id", b.id);
  if (to === "cancelled") {
    await service.from("whatsapp_broadcast_recipients").update({ status: "skipped", error: "cancelled" })
      .eq("broadcast_id", b.id).eq("status", "queued");
  }
  return json({ ok: true, status: to });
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
      case "start_chat": return await startChat(who.userId, input);
      case "import": return await importContacts(who.userId, input);
      case "broadcast_create": return await broadcastCreate(who.userId, input);
      case "broadcast_start": return await broadcastStart(who.userId, input);
      case "broadcast_process": return await broadcastProcess(who.userId, input);
      case "broadcast_mark": return await broadcastMark(input);
      case "broadcast_state": return await broadcastState(input);
      case "submit_template": return await submitTemplate(input);
      case "delete_thread": return await deleteThread(input);
      case "log_phone_send": return await logPhoneSend(who.userId, input);
      case "enrich": {
        const id = typeof input.businessId === "string" && /^[0-9a-f-]{36}$/i.test(input.businessId) ? input.businessId : null;
        if (!id) return json({ ok: false, error: "Unknown business." }, 400);
        const r = await enrichBusiness(service, id, "admin");
        return json({ ok: r.ok, findings: r.findings, added: r.added, outcome: r.outcome, problems: r.problems, ...(r.ok ? {} : { error: r.problems[0] }) }, r.ok ? 200 : 502);
      }
      default: return json({ ok: false, error: "Unknown action." }, 400);
    }
  } catch (e) {
    console.error("whatsapp-inbox:", e);
    return json({ ok: false, error: "The inbox function failed. Nothing was sent." }, 500);
  }
});
