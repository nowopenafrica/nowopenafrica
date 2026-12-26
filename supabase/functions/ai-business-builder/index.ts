/**
 * ai-business-builder: reads the materials added for one listing, by an admin
 * (unclaimed) or by its owner, and turns them into a private draft
 * (builder_items).
 *
 * WHAT IT MAY WRITE: builder_sources, builder_items, and the session's own
 * status. It never touches a business. An item reaches a page only through
 * builder_approve(), which a person calls.
 *
 * The caller's own sign-in, checked by builder_may_read(): an admin for an
 * unclaimed listing, the owner for their own. An owner also has a daily share
 * (builder_spend). Except "work": pg_cron's tick_builder() sends that with
 * x-automation-key, and it reads the next business in the queue. Fails closed.
 *
 * Reading takes about a minute a picture on the
 * free model, so a call starts the work and returns; the workspace watches the
 * tables and calls again while anything is still waiting.
 *
 * Body: {"action":"read","session_id":"..."}
 *       {"action":"write","session_id":"...","field":"about"}   redo one text
 *       {"action":"find","session_id":"...","source_id":"..."}   photos and videos behind a link
 *       {"action":"find","session_id":"...","url":"..."}   the same for any other page, whose words are not read
 *       {"action":"fetch","session_id":"...","url":"...","pass":"..."}   one of them, as bytes
 *       {"action":"work"}   the queue, from cron only
 *
 * Instagram: Meta's official business lookup, one account the admin named. It
 * reads business and creator accounts only. Reading copies no pictures; a
 * person may choose some with "find", see links.ts for when they are copied.
 *
 * Websites: one page per link the admin gave, never followed further. Social
 * platforms are refused by name; robots.txt is honoured; unreadable = refusal.
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { fetchBusinessPage } from "../_shared/enrichment/safeFetch.ts";
import { assertSafeToFetch, checkFetchUrl } from "../_shared/discovery/safeUrl.ts";
import { robotsAllowUrl } from "../_shared/discovery/robots.ts";
import { termsRefusedBy } from "../_shared/discovery/platformTerms.ts";
import { lookupInstagramBusiness } from "../_shared/discovery/instagram.ts";
import { PATIENT_RETRY } from "../_shared/llm.ts";
import { fetchMedia, findBehind } from "./links.ts";
import { runTask, type TaskOutcome } from "../_shared/nowopenAi.ts";
import { isDailyCapRefusal } from "../_shared/aiGateway.ts";
import {
  applyGroups, applyWritten, buildGroupMessage, buildGroupPrompt, groupable, instagramText, nameAcrossFile, parseGroups, picturesOf, queueOutcome, withInstagramFacts, buildReadPrompt, buildWriteMessage, buildWritePrompt, fieldsToWrite, groundReading, itemKey,
  forOwner, materialsText, mergeReadings, parseReading, parseWritten, TASK_READ_IMAGE, TASK_READ_TEXT, TASK_WRITE, WRITTEN_FIELDS,
  type DraftItem, type ExistingProfile, type InstagramFacts, type ReadSource, type SourceKind, type WriteRequest, type WrittenField,
} from "../_shared/businessBuilder.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const UA = "NowOpenAfricaBuilder";
const TIME_BUDGET_MS = 100_000;
/** Must outlast the budget plus one slow call, or a second reader starts. */
const LEASE_SECONDS = 200;
const MODEL_TEXT_CHARS = 9000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** The signed-in caller, if this workspace is theirs to use. */
async function callerFor(req: Request, sessionId: string): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const c = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u, error } = await c.auth.getUser();
  if (error || !u.user) return null;
  const { data, error: e } = await c.rpc("builder_may_read", { p_session: sessionId });
  return !e && data === true ? u.user.id : null;
}

/** supabase-js resolves with { error }; a failed write must not look like success. */
function must<T extends { error: { message: string } | null }>(r: T, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r;
}

interface SourceRow {
  id: string; kind: SourceKind; label: string; read_path: string | null; url: string | null; input_text: string | null;
  width: number | null; height: number | null; thumb: string | null; keep_both: boolean; status: string; attempts: number; reading: ReadSource["reading"] | null;
}

/** Waiting would help (rate limit), waiting until tomorrow would, or neither. */
class Pause extends Error {}

function pauseFor(out: TaskOutcome): void {
  if (out.ok) return;
  if (isDailyCapRefusal(out)) throw new Pause("daily: Today's AI reading allowance is used up. Press Read materials again tomorrow; nothing is lost.");
  if (out.reason === "rate_limited") throw new Pause("busy: The AI is busy. Trying again shortly.");
  if (out.reason === "no_provider") throw new Pause("stopped: No AI model that can do this is switched on. Check the builder tasks in the AI Command Centre.");
}

/** One AI call, counted against an owner's daily share. Handed back if the AI gave no answer. */
async function ask(sessionId: string, kind: "read" | "write", ...args: Parameters<typeof runTask>): Promise<TaskOutcome> {
  const { data: allowed } = must(await db.rpc("builder_spend", { p_session: sessionId, p_kind: kind }), "the daily share");
  if (!allowed) {
    throw new Pause(kind === "read"
      ? "daily: You have used today's 20 readings. Press Read materials again tomorrow; nothing is lost."
      : "daily: You have used today's 10 writings. Try again tomorrow, or write it yourself.");
  }
  const out = await runTask(...args);
  if (!out.ok) {
    const { error } = await db.rpc("builder_spend", { p_session: sessionId, p_kind: kind, p_back: true });
    if (error) console.error("handing back:", error.message);
  }
  return out;
}

/* ── One website page ────────────────────────────────────────────────────── */

async function openPage(url: string, maxHtml?: number) {
  const safe = assertSafeToFetch(url);
  const host = new URL(safe).hostname;
  if (termsRefusedBy(host)) throw new Error("This platform does not allow automatic reading. Upload screenshots of the page instead.");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  let robots = "";
  try {
    const res = await fetch(new URL("/robots.txt", safe), { signal: ctl.signal, headers: { "User-Agent": `${UA}/1.0 (+https://www.nowopenafrica.com)` } });
    if (!checkFetchUrl(res.url).safe) throw new Error("unsafe redirect");
    if (res.ok) robots = (await res.text()).slice(0, 200_000);
    else {
      await res.body?.cancel();
      if (res.status !== 404 && res.status !== 410) throw new Error(`answered ${res.status}`);
    }
  } catch {
    throw new Error("The site's rules for automatic readers could not be checked. Upload screenshots instead.");
  } finally {
    clearTimeout(t);
  }
  if (robots && !robotsAllowUrl(robots, safe, UA).allow) throw new Error("The site asks automatic readers to stay away. Upload screenshots instead.");
  const page = await fetchBusinessPage(safe, undefined, maxHtml);
  if (!page.ok) throw new Error(`The page could not be read (${page.reason}).`);
  // A redirect may land on a platform that refuses us.
  if (termsRefusedBy(new URL(page.finalUrl).hostname)) throw new Error("The link leads to a platform that does not allow automatic reading. Upload screenshots instead.");
  return page;
}

async function readPage(url: string): Promise<string> {
  const page = await openPage(url);
  if (page.text.length < 40) throw new Error("The page has almost no text for us to read. Upload screenshots instead.");
  return page.text;
}

/* ── One Instagram account ───────────────────────────────────────────────── */

async function readInstagram(url: string, opts?: { mediaLimit: number; liveMedia: boolean }) {
  const r = await lookupInstagramBusiness(url, undefined, undefined, opts);
  if (r.ok) return r.profile;
  if (r.reason === "not_found") throw new Error("Instagram only lets us read public business and creator accounts, and this is not one. Check the link, or upload screenshots.");
  // Not a Pause: Instagram's wait can be an hour, and the other materials can go on.
  if (r.reason === "rate_limited") throw new Error("Instagram's hourly limit is reached. Try this one again in an hour.");
  if (r.reason === "error") throw new Error(`Instagram could not read this account: ${r.message}`);
  console.error("instagram:", r.reason, r.message);
  throw new Error("NowOpen's Instagram connection needs attention. Upload screenshots for now.");
}

/* ── One material ────────────────────────────────────────────────────────── */

async function readSource(s: SourceRow, businessName: string, userId: string, sessionId: string) {
  const opts = { userId, ref: s.id, retry: PATIENT_RETRY };
  let out: TaskOutcome;
  let known: string | null = null;
  let account: InstagramFacts | null = null;

  if (s.read_path && !s.input_text) {
    const file = await db.storage.from("builder-materials").download(s.read_path);
    if (file.error || !file.data) throw new Error("The uploaded file could not be opened. Remove it and upload it again.");
    const base64 = encodeBase64(new Uint8Array(await file.data.arrayBuffer()));
    out = await ask(sessionId, "read", TASK_READ_IMAGE, buildReadPrompt(businessName, true),
      [{ role: "user", content: "Read this material.", images: [{ mime: "image/jpeg", base64 }] }], opts);
  } else {
    if (s.kind === "instagram") account = await readInstagram(s.url ?? "");
    known = (account ? instagramText(account) : s.kind === "website" ? await readPage(s.url ?? "") : s.input_text ?? "").slice(0, MODEL_TEXT_CHARS);
    out = await ask(sessionId, "read", TASK_READ_TEXT, buildReadPrompt(businessName, false),
      [{ role: "user", content: `<material>\n${known}\n</material>` }], opts);
  }
  pauseFor(out);
  if (!out.ok) throw new Error("The AI could not read this. Try again.");
  let reading = parseReading(out.text);
  if (!reading) throw new Error("The AI's answer was not usable. Try again.");
  // Where the words are already known, facts are checked against those words
  // and never against the model's own copy of them.
  if (known !== null) reading.text = known;
  if (account) reading = withInstagramFacts(reading, account);
  return { reading: groundReading(reading, businessName), model: `${out.provider}/${out.model}` };
}

/* ── The draft ───────────────────────────────────────────────────────────── */

async function loadExisting(businessId: string) {
  const [b, sv, pr, pj] = await Promise.all([
    db.from("businesses").select("*").eq("id", businessId).single(),
    db.from("business_services").select("name").eq("business_id", businessId).eq("published", true),
    db.from("business_products").select("name").eq("business_id", businessId).eq("published", true),
    db.from("business_projects").select("title").eq("business_id", businessId),
  ]);
  must(b, "business"); must(sv, "services"); must(pr, "products"); must(pj, "projects");
  const fields = b.data as Record<string, unknown>;
  const existing: ExistingProfile = {
    fields,
    services: (sv.data ?? []).map((r) => String(r.name)),
    products: (pr.data ?? []).map((r) => String(r.name)),
    projects: (pj.data ?? []).map((r) => String(r.title)),
  };
  return existing;
}

const sourceRows = async (sessionId: string) =>
  (must(await db.from("builder_sources").select("*").eq("session_id", sessionId).order("created_at"), "materials").data ?? []) as SourceRow[];

const readSources = (rows: SourceRow[]): ReadSource[] => nameAcrossFile(rows.filter((r) => r.status === "read" && r.reading))
  .map((r) => ({ id: r.id, kind: r.kind, width: r.width, height: r.height, thumb: r.thumb, keep_both: r.keep_both, reading: r.reading! }));

/** Put portfolio photos of the same kind of work together. A miss leaves them as they were. */
async function group(items: DraftItem[], sources: ReadSource[], userId: string, sessionId: string): Promise<DraftItem[]> {
  const pics = groupable(items, sources);
  if (pics.length < 3) return items;
  try {
    const out = await ask(sessionId, "write", TASK_WRITE, buildGroupPrompt(), [{ role: "user", content: buildGroupMessage(pics) }], { userId, ref: sessionId, retry: PATIENT_RETRY });
    return out.ok ? applyGroups(parseGroups(out.text, pics), items, sources) : items;
  } catch (e) {
    console.error("group:", (e as Error).message);
    return items;
  }
}

async function write(existing: ExistingProfile, sources: ReadSource[], items: DraftItem[], want: WrittenField[], userId: string, sessionId: string, owned: boolean, describeOffers = true) {
  const offers = !describeOffers ? [] : items
    .filter((i) => (i.kind === "service" || i.kind === "product") && !i.value.description).map((i) => String(i.value.name)).slice(0, 15);
  const materials = materialsText(sources, items, existing, owned);
  if ((!want.length && !offers.length) || materials.trim().length < 20) return null;
  const f = existing.fields;
  const req: WriteRequest = {
    businessName: String(f.name ?? ""), category: String(f.category ?? ""), location: String(f.location ?? ""), materials, want, offers,
  };
  const out = await ask(sessionId, "write", TASK_WRITE, buildWritePrompt(), [{ role: "user", content: buildWriteMessage(req) }],
    { userId, ref: sessionId, retry: PATIENT_RETRY });
  pauseFor(out);
  const w = out.ok ? parseWritten(out.text, req) : null;
  if (!w) throw new Error("The AI could not write the missing text this time.");
  return w;
}

const save = async (sessionId: string, items: DraftItem[], replace: boolean) =>
  must(await db.rpc("builder_save_draft", {
    p_session: sessionId, p_items: items.map((i) => ({ ...i, item_key: itemKey(i) })), p_replace: replace,
  }), "saving the draft");

/** `patient`: a queued business waits for the writer; an open workspace takes what there is. */
async function draft(sessionId: string, businessId: string, userId: string, patient: boolean, owned: boolean): Promise<string | null> {
  const [existing, rows, decided] = await Promise.all([
    loadExisting(businessId), sourceRows(sessionId),
    db.from("builder_items").select("item_key, value, status").eq("session_id", sessionId).or("status.neq.pending,edited.eq.true"),
  ]);
  must(decided, "decisions");
  const sources = readSources(rows);
  const keys = new Set((decided.data ?? []).map((d) => String(d.item_key)));
  const placed = new Set((decided.data ?? []).filter((d) => d.status !== "rejected").flatMap((d) => picturesOf(d.value as Record<string, unknown>)));
  const items = await group(
    mergeReadings(sources, existing, { keys, pictures: placed }).filter((i) => !keys.has(itemKey(i))), sources, userId, sessionId);
  // The facts are saved before any writing, so a busy writer cannot lose them.
  let w = null;
  let message: string | null = null;
  try {
    w = await write(existing, sources, items, fieldsToWrite(existing.fields, items, keys), userId, sessionId, owned);
  } catch (e) {
    if (patient && e instanceof Pause) {
      await save(sessionId, items, true);
      throw e;
    }
    message = `note: Your materials were read, but the missing text was not written. Use "Write with AI" on a section to try again.`;
    console.error("write:", (e as Error).message);
  }
  await save(sessionId, w ? applyWritten(w, items, sources.map((s) => s.id)) : items, true);
  return message;
}

async function work(sessionId: string, businessId: string, name: string, userId: string, queued = false, owned = false): Promise<void> {
  const started = Date.now();
  let message: string | null = null;
  try {
    for (const s of (await sourceRows(sessionId)).filter((r) => r.status === "waiting")) {
      if (Date.now() - started > TIME_BUDGET_MS) { message = "more: Still reading."; return; }
      try {
        const r = await readSource(s, name, userId, sessionId);
        must(await db.from("builder_sources").update({
          status: "read", reading: r.reading, model: r.model, error: null, attempts: s.attempts + 1, read_at: new Date().toISOString(),
        }).eq("id", s.id), "saving a reading");
      } catch (e) {
        if (e instanceof Pause) throw e;
        must(await db.from("builder_sources").update({
          status: "failed", error: (e as Error).message.slice(0, 300), attempts: s.attempts + 1,
        }).eq("id", s.id), "saving a failure");
      }
    }
    if (Date.now() - started > TIME_BUDGET_MS) { message = "more: Almost done."; return; }
    message = await draft(sessionId, businessId, userId, queued, owned);
  } catch (e) {
    message = e instanceof Pause ? e.message : "stopped: Something went wrong while reading. Press Read materials to try again.";
    if (!(e instanceof Pause)) console.error("ai-business-builder:", e);
  } finally {
    if (queued) await report(sessionId, message);
    if (owned && message) message = forOwner(message);
    const { error } = await db.from("builder_sessions").update({ reading_until: null, message }).eq("id", sessionId);
    if (error) console.error("release:", error.message);
  }
}

/** Tell the queue what became of this business. */
async function report(sessionId: string, message: string | null) {
  const { data, error } = await db.from("builder_sources").select("status, error").eq("session_id", sessionId).order("created_at");
  if (error) console.error("queue sources:", error.message);
  const next = queueOutcome(message, (data ?? []) as { status: string; error: string | null }[], new Date());
  const r = await db.rpc("builder_queue_result", {
    p_session: sessionId, p_state: next.state, p_note: next.note, p_next: next.at?.toISOString() ?? null, p_all: next.all,
  });
  if (r.error) console.error("queue result:", r.error.message);
}

const background = async (job: Promise<unknown>) => {
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(job); else await job;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const key = req.headers.get("x-automation-key");
  if (key !== null) {
    if (!AUTOMATION_SECRET || key !== AUTOMATION_SECRET) return json({ ok: false, error: "Not allowed." }, 403);
    const { data: next, error } = await db.rpc("builder_next_queued", { p_seconds: LEASE_SECONDS });
    if (error) return json({ ok: false, error: error.message }, 500);
    if (!next) return json({ ok: true, idle: true });
    await background(work(next.session_id, next.business_id, next.name, next.user_id, true));
    return json({ ok: true, started: true });
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const sessionId = String(body.session_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return json({ ok: false, error: "session_id is required" }, 400);
  const userId = await callerFor(req, sessionId);
  if (!userId) return json({ ok: false, error: "This workspace is not yours to use, or the listing has a claim waiting." }, 403);
  const { data: s, error } = await db.from("builder_sessions")
    .select("id, business_id, owner_id, supplied_by_business, businesses(name)").eq("id", sessionId).maybeSingle();
  if (error) return json({ ok: false, error: error.message }, 500);
  const biz = s?.businesses as unknown as { name: string } | null;
  if (!s || !biz) return json({ ok: false, error: "That workspace no longer exists." }, 404);
  const owned = !!s.owner_id;

  if (body.action === "find" || body.action === "fetch") {
    try {
      const agreed = s.supplied_by_business === true;
      const page = body.action === "find" && typeof body.url === "string" ? body.url.trim() : "";
      if (body.action === "find" && !page) {
        const { data: src, error: se } = await db.from("builder_sources").select("kind, url").eq("id", String(body.source_id ?? "")).eq("session_id", sessionId).maybeSingle();
        if (se) throw new Error(se.message);
        if (!src) return json({ ok: false, error: "That material no longer exists." });
        return json({ ok: true, media: await findBehind(src, sessionId, agreed, openPage, readInstagram) });
      }
      const { data: allowed } = must(await db.rpc("builder_spend", { p_session: sessionId, p_kind: "file" }), "the daily share");
      if (!allowed) return json({ ok: false, error: "You have added today's 100 photos and videos from links. Carry on tomorrow, or upload the files." });
      if (page) {
        const url = /^https?:\/\//i.test(page) ? page : `https://${page}`;
        return json({ ok: true, media: await findBehind({ kind: "website", url }, sessionId, agreed, openPage, readInstagram) });
      }
      const bytes = await fetchMedia(String(body.url ?? ""), String(body.pass ?? ""), sessionId, agreed);
      // Never a type a browser would open: the page checks the bytes itself.
      return new Response(bytes, { headers: { ...cors, "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
    } catch (e) {
      return json({ ok: false, error: (e as Error).message });
    }
  }

  const { data: got, error: le } = await db.rpc("builder_claim_reading", { p_session: sessionId, p_seconds: LEASE_SECONDS });
  if (le) return json({ ok: false, error: le.message }, 500);
  if (!got) return json({ ok: true, already: true });

  if (body.action === "write") {
    const field = String(body.field ?? "") as WrittenField;
    try {
      if (!WRITTEN_FIELDS.includes(field)) return json({ ok: false, error: "That section cannot be written by AI." }, 400);
      const [existing, rows] = await Promise.all([loadExisting(s.business_id), sourceRows(sessionId)]);
      const sources = readSources(rows);
      // Facts only: `items` here feeds the writer, and is not saved again.
      const facts = mergeReadings(sources, { fields: {}, services: [], products: [], projects: [] }).filter((i) => i.field !== field);
      const w = await write(existing, sources, facts, [field], userId, sessionId, owned, false);
      const item = w ? applyWritten(w, [], sources.map((x) => x.id)).find((i) => i.field === field) : null;
      if (!item) return json({ ok: false, error: `There is not enough ${owned ? "on your page or in your materials" : "in the materials"} to write this honestly. Add more, or write it yourself.` });
      must(await db.from("builder_items").delete().eq("session_id", sessionId).eq("item_key", itemKey(item)).neq("status", "approved"), "replacing the text");
      await save(sessionId, [item], false);
      return json({ ok: true });
    } catch (e) {
      const m = owned ? forOwner((e as Error).message) : (e as Error).message;
      return json({ ok: false, error: e instanceof Pause ? m.replace(/^\w+: /, "") : m });
    } finally {
      await db.from("builder_sessions").update({ reading_until: null }).eq("id", sessionId);
    }
  }

  await background(work(sessionId, s.business_id, biz.name, userId, false, owned));
  return json({ ok: true, started: true });
});
