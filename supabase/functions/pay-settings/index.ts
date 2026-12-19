import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import { BRAND_ORIGIN, createNotification, emailShell, sendEmail } from "../_shared/notify.ts";
import { AccountKeyMissing, decryptAccount, encryptAccount, keyUsable } from "../_shared/pay/accountCrypto.ts";
import {
  ACCOUNT_KINDS, MAX_METHODS, describeMethod, last4, recentlyChanged, validateMethod,
  type MethodInput, type PayKind,
} from "../_shared/pay/methods.ts";

// NowOpen Pay settings: the only way a business's receiving methods are
// written. Browsers have no write grant on pay_methods; this function checks
// the caller from their JWT, validates, encrypts account numbers and saves.
//
// Actions (POST JSON, all take businessId):
//   list    — owner, manager, finance or admin. Methods with masked numbers,
//             recent history, whether the caller may edit, whether the key
//             is configured.
//   save    — owner only. Add or edit one method.
//   archive — owner only. Remove a method (kept, switched off, for history).
//   reveal  — owner only. The full number of one method, so an owner can
//             check what they typed. Rate-limited.
//
// Only the owner changes where money goes. A manager can be trusted with
// orders and still not with the bank account; a stolen manager login must not
// be able to swap the account.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Application-Name",
};

const URL_ = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const KEY = Deno.env.get("PAY_ACCOUNT_KEY");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_COLUMNS =
  "id,kind,enabled,is_default,country,currency,label,details,account_last4,instructions,created_at,updated_at,details_changed_at";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

class Refusal extends Error {
  constructor(message: string, public status = 400, public fields?: Record<string, string>) {
    super(message);
  }
}

interface Caller {
  id: string;
  token: string;
}

async function caller(req: Request): Promise<Caller | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data?.user?.id ? { id: data.user.id, token } : null;
}

interface Biz {
  id: string;
  name: string;
  user_id: string | null;
}

async function loadBusiness(id: unknown): Promise<Biz> {
  if (typeof id !== "string" || !UUID.test(id)) throw new Refusal("Choose a business.");
  const { data, error } = await db.from("businesses").select("id,name,user_id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Refusal("That business was not found.", 404);
  return data as Biz;
}

/** Owner, active manager/finance member, or admin: the database decides, as the caller. */
async function canRead(c: Caller, biz: Biz): Promise<boolean> {
  if (biz.user_id === c.id) return true;
  const asUser = createClient(URL_, ANON, { global: { headers: { Authorization: `Bearer ${c.token}` } } });
  const { data, error } = await asUser.rpc("has_business_role", { biz: biz.id, roles: ["manager", "finance"] });
  if (error) throw error;
  return data === true;
}

function requireOwner(c: Caller, biz: Biz) {
  if (!biz.user_id || biz.user_id !== c.id) {
    throw new Refusal("Only the business owner can change where payments go.", 403);
  }
}

function shape(row: Record<string, unknown>) {
  return { ...row, recently_changed: recentlyChanged(row.details_changed_at as string) };
}

async function ownerEmail(userId: string): Promise<string | null> {
  const { data } = await db.auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}

/**
 * Tell the owner whenever where-the-money-goes changes. If it was them, it is
 * a receipt; if it was not, it is the alarm. Never blocks the save.
 */
async function alertOwner(biz: Biz, headline: string, line: string) {
  if (!biz.user_id) return { email: "skipped", inApp: "skipped" };
  const link = `${BRAND_ORIGIN}/dashboard?tab=businesses&open=payments&business=${biz.id}`;
  const inApp = await createNotification(db, {
    userId: biz.user_id,
    title: headline,
    body: line,
    type: "warning",
    link: `/dashboard?tab=businesses&open=payments&business=${biz.id}`,
  });
  const to = await ownerEmail(biz.user_id);
  const safeName = biz.name.replace(/[<>&"]/g, "");
  const safeLine = line.replace(/[<>&"]/g, "");
  const mail = to
    ? await sendEmail(
      to,
      `${headline} — ${safeName}`,
      emailShell(headline, `
        <p>${safeLine}</p>
        <p>Business: <strong>${safeName}</strong><br>Time: ${new Date().toUTCString()}</p>
        <p>If this was you, there is nothing to do.</p>
        <p><strong>If it was not you</strong>, change your NowOpen password now and check your payment settings:
        <a href="${link}">open payment settings</a>. Customers see a notice for 48 hours after an account changes.</p>`),
    )
    : { ok: false, skipped: true };
  return { email: mail.ok ? "accepted" : mail.skipped ? "skipped" : "failed", inApp: inApp.ok ? "sent" : "failed" };
}

async function list(c: Caller, biz: Biz) {
  if (!(await canRead(c, biz))) throw new Refusal("You do not have access to this business's payment settings.", 403);
  const [methods, history] = await Promise.all([
    db.from("pay_methods").select(LIST_COLUMNS).eq("business_id", biz.id).is("archived_at", null)
      .order("is_default", { ascending: false }).order("created_at", { ascending: true }),
    db.from("pay_settings_events").select("id,action,summary,created_at,actor_id").eq("business_id", biz.id)
      .order("created_at", { ascending: false }).limit(20),
  ]);
  if (methods.error) throw methods.error;
  if (history.error) throw history.error;
  return {
    keyConfigured: keyUsable(KEY),
    canEdit: biz.user_id === c.id,
    businessName: biz.name,
    methods: (methods.data ?? []).map(shape),
    history: (history.data ?? []).map((h) => ({ ...h, by_you: h.actor_id === c.id, actor_id: undefined })),
  };
}

async function save(c: Caller, biz: Biz, input: MethodInput) {
  requireOwner(c, biz);
  if (!keyUsable(KEY)) throw new AccountKeyMissing();

  let existing: Record<string, unknown> | null = null;
  if (input.id) {
    if (typeof input.id !== "string" || !UUID.test(input.id)) throw new Refusal("That payment method was not found.", 404);
    const { data, error } = await db.from("pay_methods")
      .select("id,kind,account_ct,account_last4,archived_at,business_id,details_changed_at")
      .eq("id", input.id).eq("business_id", biz.id).maybeSingle();
    if (error) throw error;
    if (!data || data.archived_at) throw new Refusal("That payment method was not found.", 404);
    existing = data;
    if (input.kind && input.kind !== data.kind) {
      throw new Refusal("A method's type cannot change. Remove it and add a new one.");
    }
    input.kind = data.kind as string;
  }

  const checked = validateMethod(input, Boolean(existing?.account_ct));
  if (!checked.ok) throw new Refusal("Some details need fixing.", 422, checked.errors);
  const m = checked.value;

  if (!existing) {
    const { count, error } = await db.from("pay_methods").select("id", { count: "exact", head: true })
      .eq("business_id", biz.id).is("archived_at", null);
    if (error) throw error;
    if ((count ?? 0) >= MAX_METHODS) throw new Refusal(`A business can keep up to ${MAX_METHODS} payment methods.`);
  }

  const row: Record<string, unknown> = {
    business_id: biz.id,
    kind: m.kind,
    country: m.country,
    currency: m.currency,
    label: m.label,
    enabled: m.enabled,
    is_default: m.is_default && m.enabled,
    instructions: m.instructions,
    details: m.details,
    updated_by: c.id,
  };
  const carriesAccount = ACCOUNT_KINDS.includes(m.kind as PayKind);
  if (carriesAccount && m.account_number) {
    row.account_ct = await encryptAccount(m.account_number, biz.id, KEY);
    row.account_last4 = last4(m.account_number);
  }

  // One default per currency: clear the old one first, or the unique index refuses.
  if (row.is_default) {
    let q = db.from("pay_methods").update({ is_default: false, updated_by: c.id })
      .eq("business_id", biz.id).eq("currency", m.currency).eq("is_default", true).is("archived_at", null);
    if (existing) q = q.neq("id", existing.id as string);
    const { error } = await q;
    if (error) throw error;
  }

  const result = existing
    ? await db.from("pay_methods").update(row).eq("id", existing.id as string).eq("business_id", biz.id)
      .select(LIST_COLUMNS).single()
    : await db.from("pay_methods").insert({ ...row, created_by: c.id }).select(LIST_COLUMNS).single();
  if (result.error) throw result.error;
  const saved = result.data as Record<string, unknown>;

  // The trigger moves details_changed_at only when the account itself changed
  // (number, bank, name, link, currency). A label or on/off edit does not alert.
  const accountMoved = !existing || saved.details_changed_at !== existing.details_changed_at;
  const alerted = accountMoved
    ? await alertOwner(
      biz,
      existing ? "Payment details changed" : "Payment method added",
      `${existing ? "Changed" : "Added"}: ${describeMethod(saved as never)}.`,
    )
    : null;

  return { method: shape(saved), alerted };
}

async function archive(c: Caller, biz: Biz, methodId: unknown) {
  requireOwner(c, biz);
  if (typeof methodId !== "string" || !UUID.test(methodId)) throw new Refusal("That payment method was not found.", 404);
  const { data, error } = await db.from("pay_methods")
    .update({ archived_at: new Date().toISOString(), enabled: false, is_default: false, updated_by: c.id })
    .eq("id", methodId).eq("business_id", biz.id).is("archived_at", null)
    .select("kind,label,details,account_last4").maybeSingle();
  if (error) throw error;
  if (!data) throw new Refusal("That payment method was not found.", 404);
  const alerted = await alertOwner(biz, "Payment method removed", `Removed: ${describeMethod(data as never)}.`);
  return { removed: true, alerted };
}

async function reveal(c: Caller, biz: Biz, methodId: unknown) {
  requireOwner(c, biz);
  if (typeof methodId !== "string" || !UUID.test(methodId)) throw new Refusal("That payment method was not found.", 404);
  const { data, error } = await db.from("pay_methods").select("account_ct")
    .eq("id", methodId).eq("business_id", biz.id).is("archived_at", null).maybeSingle();
  if (error) throw error;
  if (!data?.account_ct) throw new Refusal("That payment method has no account number.", 404);
  return { account_number: await decryptAccount(data.account_ct as string, biz.id, KEY) };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = getClientIp(req);
  if (isRateLimited(ip, 60, 60_000)) return json({ error: "Too many requests — please wait a moment." }, 429);

  const who = await caller(req);
  if (!who) return json({ error: "Sign in to manage payment settings." }, 401);

  let body: { action?: string; businessId?: unknown; method?: MethodInput; methodId?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request." }, 400);
  }

  try {
    const biz = await loadBusiness(body.businessId);
    switch (body.action) {
      case "list":
        return json(await list(who, biz));
      case "save":
        if (isRateLimited(`pay-save:${who.id}`, 20, 60 * 60_000)) {
          return json({ error: "Too many changes in an hour. Try again later." }, 429);
        }
        return json(await save(who, biz, { ...(body.method ?? {}) }));
      case "archive":
        return json(await archive(who, biz, body.methodId));
      case "reveal":
        if (isRateLimited(`pay-reveal:${who.id}`, 10, 60 * 60_000)) {
          return json({ error: "Too many requests to show account numbers. Try again later." }, 429);
        }
        return json(await reveal(who, biz, body.methodId));
      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (err) {
    if (err instanceof Refusal) return json({ error: err.message, fields: err.fields }, err.status);
    if (err instanceof AccountKeyMissing) return json({ error: err.message, code: "key_missing" }, 503);
    // Never log the request body: it can hold an account number.
    console.error("pay-settings error:", err instanceof Error ? err.message : String(err));
    return json({ error: "Something went wrong saving payment settings." }, 500);
  }
});
