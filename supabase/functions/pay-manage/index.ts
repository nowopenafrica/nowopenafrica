import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import { BRAND_ORIGIN, createNotification, emailShell, sendEmail } from "../_shared/notify.ts";
import { cleanText } from "../_shared/pay/methods.ts";
import { formatMinor } from "../_shared/pay/money.ts";
import { generatePayReference } from "../_shared/pay/reference.ts";
import { customerAmount, validateCustomer } from "../_shared/pay/orderInput.ts";
import { businessOrdersPath, escapeHtml, orderPagePath } from "../_shared/pay/links.ts";
import { RECEIPT_BUCKET } from "../_shared/pay/receipts.ts";
import { ACTIONS, actionsFor, READ_ROLES, REQUEST_ROLES, type BusinessAction } from "../_shared/pay/manage.ts";

// NowOpen Pay for the business team. Every call is signed in.
//
//   access         — what this person may do for one business (drives the UI).
//   act            — confirm a payment, say it was not found, cancel, mark as
//                    being prepared or completed. The order must still be in
//                    the status the person was looking at, so two people
//                    acting at once cannot both win.
//   receipt_links  — five-minute links to view the receipts on one order. The
//                    bucket itself has no read policy for anyone.
//   create_request — the business issues a payment request: an order with an
//                    amount it set, for one customer, with a link to send them.
//
// Reading the order list needs no function: RLS on pay_orders already lets
// the team read their own business's orders.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Application-Name",
};

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK_SECONDS = 300;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

class Refusal extends Error {
  constructor(message: string, public status = 400, public fields?: Record<string, string>) {
    super(message);
  }
}

interface Biz {
  id: string;
  name: string;
  user_id: string | null;
}

interface Access {
  biz: Biz;
  userId: string;
  owner: boolean;
  roles: string[];
  admin: boolean;
}

async function callerId(req: Request): Promise<string> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) throw new Refusal("Sign in to manage orders.", 401);
  const { data } = await db.auth.getUser(token);
  if (!data?.user?.id) throw new Refusal("Sign in to manage orders.", 401);
  return data.user.id;
}

async function access(userId: string, businessId: unknown): Promise<Access> {
  if (typeof businessId !== "string" || !UUID.test(businessId)) throw new Refusal("Choose a business.");
  const { data: biz, error } = await db.from("businesses").select("id,name,user_id").eq("id", businessId).maybeSingle();
  if (error) throw error;
  if (!biz) throw new Refusal("That business was not found.", 404);
  const [{ data: members, error: mErr }, { data: me, error: uErr }] = await Promise.all([
    db.from("business_members").select("role").eq("business_id", businessId).eq("user_id", userId).eq("status", "active"),
    db.from("users").select("role").eq("id", userId).maybeSingle(),
  ]);
  if (mErr) throw mErr;
  if (uErr) throw uErr;
  const a: Access = {
    biz: biz as Biz,
    userId,
    owner: biz.user_id === userId,
    roles: (members ?? []).map((m) => String(m.role)),
    admin: me?.role === "admin",
  };
  const canRead = a.owner || a.admin || a.roles.some((r) => (READ_ROLES as string[]).includes(r));
  if (!canRead) throw new Refusal("You don't manage this business's orders.", 403);
  return a;
}

async function loadOrder(orderId: unknown) {
  if (typeof orderId !== "string" || !UUID.test(orderId)) throw new Refusal("Choose an order.");
  const { data, error } = await db.from("pay_orders")
    .select("id,reference,business_id,status,amount_minor,currency,customer_name,customer_email,description")
    .eq("id", orderId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Refusal("That order was not found.", 404);
  return data;
}

const CUSTOMER_NEWS: Partial<Record<BusinessAction, (biz: string) => { subject: string; lead: string }>> = {
  verify: (biz) => ({ subject: `${biz} confirmed your payment`, lead: `${biz} has confirmed your payment arrived.` }),
  reject: (biz) => ({
    subject: `${biz} could not find your payment`,
    lead: `${biz} checked their account and could not match your payment yet. Their note is below. You can send another receipt from your order page.`,
  }),
  cancel: (biz) => ({ subject: `${biz} cancelled your order`, lead: `${biz} cancelled this order. Do not pay for it.` }),
  complete: (biz) => ({ subject: `${biz} completed your order`, lead: `${biz} has marked your order complete.` }),
};

async function act(userId: string, body: Record<string, unknown>) {
  const action = body.action_name as BusinessAction;
  const rule = ACTIONS[action];
  if (!rule) throw new Refusal("Unknown action.");
  const order = await loadOrder(body.orderId);
  const a = await access(userId, order.business_id);

  if (!actionsFor(order.status, { owner: a.owner, roles: a.roles }).includes(action)) {
    if (!(rule.from as string[]).includes(order.status)) {
      throw new Refusal("This order has moved on since you opened it. Refresh to see where it is.", 409);
    }
    throw new Refusal("Your role in this business can't do that. Ask the owner.", 403);
  }
  if (body.expectedStatus !== order.status) {
    throw new Refusal("This order has moved on since you opened it. Refresh to see where it is.", 409);
  }
  const note = cleanText(body.note, 500);
  if (rule.needsNote && (!note || note.length < 3)) {
    throw new Refusal("Add a short note for the customer.", 422, { note: "Tell the customer why." });
  }
  if (rule.needsCheck && body.checked !== true) {
    throw new Refusal("Confirm you checked your account first.", 422, { checked: "Check your bank or wallet first." });
  }

  const { data: updated, error } = await db.from("pay_orders").update({
    status: rule.to,
    status_note: rule.needsNote ? note : (note ?? null),
    last_actor_id: userId,
    last_actor_role: a.owner || a.roles.length ? "business" : "admin",
  }).eq("id", order.id).eq("status", order.status).select("id,status");
  if (error) throw error;
  if (!updated?.length) throw new Refusal("This order has moved on since you opened it. Refresh to see where it is.", 409);

  const news = CUSTOMER_NEWS[action]?.(a.biz.name);
  if (news && order.customer_email) {
    const link = `${BRAND_ORIGIN}${orderPagePath(order.reference)}`;
    await sendEmail(
      order.customer_email,
      `${news.subject} — ${order.reference}`,
      emailShell(news.subject, `
        <p>${escapeHtml(news.lead)}</p>
        <p>Order: <strong>${order.reference}</strong><br>Amount: <strong>${escapeHtml(formatMinor(order.amount_minor, order.currency))}</strong></p>
        ${note ? `<p><strong>Note from ${escapeHtml(a.biz.name)}:</strong> ${escapeHtml(note)}</p>` : ""}
        <p><a href="${link}">${link}</a></p>`),
    ).catch(() => undefined);
  }

  return { ok: true, status: rule.to };
}

async function receiptLinks(userId: string, body: Record<string, unknown>) {
  const order = await loadOrder(body.orderId);
  await access(userId, order.business_id);
  const { data: rows, error } = await db.from("pay_order_receipts")
    .select("id,storage_path,mime_type").eq("order_id", order.id).order("created_at");
  if (error) throw error;
  if (!rows?.length) return { links: [] };
  const { data, error: sErr } = await db.storage.from(RECEIPT_BUCKET)
    .createSignedUrls(rows.map((r) => r.storage_path), LINK_SECONDS);
  if (sErr) throw sErr;
  const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return {
    expires_in: LINK_SECONDS,
    links: rows.map((r) => ({ id: r.id, mime_type: r.mime_type, url: byPath.get(r.storage_path) ?? null })),
  };
}

async function createRequest(userId: string, body: Record<string, unknown>) {
  const a = await access(userId, body.businessId);
  if (!a.owner && !a.roles.some((r) => (REQUEST_ROLES as string[]).includes(r))) {
    throw new Refusal("Your role in this business can't issue payment requests.", 403);
  }
  const { data: currencies, error: cErr } = await db.rpc("pay_business_currencies", { p_business: a.biz.id });
  if (cErr) throw cErr;
  const currency = typeof body.currency === "string" ? body.currency.toUpperCase() : "";
  if (!(currencies as string[] | null)?.includes(currency)) {
    throw new Refusal("Add and switch on a payment method in this currency first.", 422, { currency: "No payment method in this currency." });
  }
  const customer = validateCustomer((body.customer ?? {}) as Record<string, unknown>);
  const amount = customerAmount(body.amount, currency);
  const description = cleanText(body.description, 300);
  const errors = { ...(customer.ok ? {} : customer.errors), ...(amount.ok ? {} : amount.errors) } as Record<string, string>;
  if (!description || description.length < 3) errors.description = "Say what the payment is for.";
  if (Object.keys(errors).length || !customer.ok || !amount.ok) throw new Refusal("Some details need fixing.", 422, errors);

  let reference = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    reference = generatePayReference();
    const { error } = await db.from("pay_orders").insert({
      reference,
      business_id: a.biz.id,
      source: "request",
      created_by: userId,
      customer_name: customer.value.name,
      customer_email: customer.value.email,
      customer_phone: customer.value.phone,
      description,
      items: [],
      amount_minor: amount.value,
      currency,
      last_actor_id: userId,
      last_actor_role: "business",
    });
    if (!error) break;
    if (error.code !== "23505" || attempt === 2) throw error;
  }

  const link = `${BRAND_ORIGIN}${orderPagePath(reference)}`;
  const total = formatMinor(amount.value, currency);
  let emailed = false;
  if (customer.value.email && body.sendEmail !== false) {
    const sent = await sendEmail(
      customer.value.email,
      `${a.biz.name} sent you a payment request — ${total}`,
      emailShell(`Payment request from ${a.biz.name}`, `
        <p>${escapeHtml(a.biz.name)} has asked you to pay <strong>${escapeHtml(total)}</strong> for: ${escapeHtml(description ?? "")}.</p>
        <p>Your order number is <strong>${reference}</strong>. The payment details are on your order page:</p>
        <p><a href="${link}">${link}</a></p>
        <p>Pay only to the account shown on that page, and check the account name before you send money. If you weren't expecting this, contact ${escapeHtml(a.biz.name)} on a number you already know.</p>`),
    ).catch(() => ({ ok: false }));
    emailed = Boolean((sent as { ok?: boolean }).ok);
  }
  if (a.biz.user_id && a.biz.user_id !== userId) {
    await createNotification(db, {
      userId: a.biz.user_id,
      title: `Payment request ${reference} issued`,
      body: `${customer.value.name} · ${total}`,
      type: "booking",
      link: businessOrdersPath(a.biz.id, reference),
    }).catch(() => undefined);
  }
  return { reference, link, emailed };
}

async function accessInfo(userId: string, body: Record<string, unknown>) {
  const a = await access(userId, body.businessId);
  return {
    owner: a.owner,
    roles: a.roles,
    admin: a.admin,
    can_request: a.owner || a.roles.some((r) => (REQUEST_ROLES as string[]).includes(r)),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = getClientIp(req);
  if (isRateLimited(`pay-manage:${ip}`, 120, 60_000)) return json({ error: "Too many requests — please wait a moment." }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request." }, 400);
  }

  try {
    const userId = await callerId(req);
    switch (body.action) {
      case "access":
        return json(await accessInfo(userId, body));
      case "act":
        return json(await act(userId, body));
      case "receipt_links":
        return json(await receiptLinks(userId, body));
      case "create_request":
        if (isRateLimited(`pay-request:${userId}`, 30, 60 * 60_000)) {
          return json({ error: "That's a lot of requests in an hour. Try again later." }, 429);
        }
        return json(await createRequest(userId, body));
      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (err) {
    if (err instanceof Refusal) return json({ error: err.message, fields: err.fields }, err.status);
    console.error("pay-manage error:", err instanceof Error ? err.message : String(err));
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
