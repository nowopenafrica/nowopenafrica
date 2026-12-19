import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import { BRAND_ORIGIN, createNotification, emailShell, sendEmail } from "../_shared/notify.ts";
import { decryptAccount } from "../_shared/pay/accountCrypto.ts";
import { cleanText, recentlyChanged } from "../_shared/pay/methods.ts";
import { formatMinor } from "../_shared/pay/money.ts";
import { generatePayReference, normalisePayReference, PAY_REFERENCE_PATTERN } from "../_shared/pay/reference.ts";
import { isOpen } from "../_shared/pay/orderStatus.ts";
import { customerAmount, priceCart, validateCustomer, type CatalogueRow } from "../_shared/pay/orderInput.ts";
import { businessOrdersPath, escapeHtml, orderPagePath } from "../_shared/pay/links.ts";
import {
  isReceiptPathFor, MAX_RECEIPT_BYTES, MAX_RECEIPTS, mimeForPath, RECEIPT_BUCKET, RECEIPT_TYPES, receiptPath,
  sniffReceipt, takesReceipts, validateReceipt,
} from "../_shared/pay/receipts.ts";

// NowOpen Pay customer orders.
//
//   start — anyone (signed in or not) starts an order with a business that has
//           Pay switched on: "buy_now" for fixed-price items (priced here from
//           the business's own rows) or "customer" for an amount agreed with
//           the business. Returns the reference; the order page is the receipt.
//   view  — anyone holding a reference sees that one order. While it is still
//           to be paid, the business's payment details come with it, account
//           numbers decrypted here. Contact details are never returned.
//   receipt_slot   — a one-time signed upload slot for one receipt file, in a
//           private bucket nobody can read directly.
//   submit_receipt — checks the uploaded file really is the image or PDF it
//           claims, records it, and moves the order to confirmation_submitted.
//           That is "the customer says they paid", never "paid".
//
// The reference is a bearer token. It is never logged.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Application-Name",
};

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const KEY = Deno.env.get("PAY_ACCOUNT_KEY");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

class Refusal extends Error {
  constructor(message: string, public status = 400, public fields?: Record<string, string>) {
    super(message);
  }
}

async function callerId(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data?.user?.id ?? null;
}

interface Biz {
  id: string;
  name: string;
  username: string | null;
  user_id: string | null;
  logo_url: string | null;
}

async function loadBusiness(id: unknown): Promise<Biz> {
  if (typeof id !== "string" || !UUID.test(id)) throw new Refusal("Choose a business.");
  const { data, error } = await db.from("businesses").select("id,name,username,user_id,logo_url").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Refusal("That business was not found.", 404);
  return data as Biz;
}

async function payCurrencies(businessId: string): Promise<string[]> {
  const { data, error } = await db.rpc("pay_business_currencies", { p_business: businessId });
  if (error) throw error;
  return (data as string[] | null) ?? [];
}

async function notifyBusiness(biz: Biz, reference: string, amount: string, customerName: string, what: string) {
  if (!biz.user_id) return;
  const path = businessOrdersPath(biz.id, reference);
  await createNotification(db, {
    userId: biz.user_id,
    title: `New order ${reference}`,
    body: `${customerName} · ${amount} · ${what}`,
    type: "booking",
    link: path,
  });
  const { data } = await db.auth.admin.getUserById(biz.user_id);
  const to = data?.user?.email;
  if (!to) return;
  await sendEmail(
    to,
    `New order ${reference} — ${amount}`,
    emailShell("New order on NowOpen Pay", `
      <p><strong>${escapeHtml(customerName)}</strong> has started an order with <strong>${escapeHtml(biz.name)}</strong>.</p>
      <p>Order: <strong>${reference}</strong><br>Amount: <strong>${escapeHtml(amount)}</strong><br>For: ${escapeHtml(what)}</p>
      <p>They have been shown your payment details. <strong>Nothing has been paid yet.</strong> Check your account for a transfer
      with this order number before you fulfil it.</p>
      <p><a href="${BRAND_ORIGIN}${path}">Open the order</a></p>`),
  );
}

async function emailCustomer(to: string | null, biz: Biz, reference: string, amount: string) {
  if (!to) return;
  const link = `${BRAND_ORIGIN}${orderPagePath(reference)}`;
  await sendEmail(
    to,
    `Your order ${reference} with ${biz.name}`,
    emailShell("Your NowOpen Pay order", `
      <p>Your order with <strong>${escapeHtml(biz.name)}</strong> is ready to pay.</p>
      <p>Order: <strong>${reference}</strong><br>Amount: <strong>${escapeHtml(amount)}</strong></p>
      <p>The payment details and what to do next are on your order page. Keep this email: the link is how you get back to it.</p>
      <p><a href="${link}">${link}</a></p>
      <p>Pay only to the account shown on that page, and check the account name before you send money.</p>`),
  );
}

async function start(req: Request, body: Record<string, unknown>) {
  const biz = await loadBusiness(body.businessId);
  if (!biz.user_id) throw new Refusal("This business is not taking payments on NowOpen yet.");
  const currencies = await payCurrencies(biz.id);
  if (currencies.length === 0) throw new Refusal("This business is not taking payments on NowOpen yet.");

  const customer = validateCustomer((body.customer ?? {}) as Record<string, unknown>);
  if (!customer.ok) throw new Refusal("Some details need fixing.", 422, customer.errors);

  const note = cleanText(body.note, 1000);
  let source: "buy_now" | "customer";
  let items: unknown[] = [];
  let amountMinor: number;
  let currency: string;
  let description: string | null;

  if (body.source === "buy_now") {
    source = "buy_now";
    const lines = Array.isArray(body.items) ? body.items as Record<string, unknown>[] : [];
    const ids = (t: string) => lines.filter((l) => l?.type === t).map((l) => String(l.id)).filter((id) => UUID.test(id) || /^\d+$/.test(id));
    const [p, s] = await Promise.all([
      ids("product").length
        ? db.from("business_products").select("id,name,price_minor,price_currency").eq("business_id", biz.id).in("id", ids("product"))
        : Promise.resolve({ data: [], error: null }),
      ids("service").length
        ? db.from("business_services").select("id,name,price_minor,price_currency").eq("business_id", biz.id).in("id", ids("service"))
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (p.error) throw p.error;
    if (s.error) throw s.error;
    const norm = (rows: unknown[] | null) => (rows ?? []).map((r) => ({ ...(r as CatalogueRow), id: String((r as CatalogueRow).id) }));
    const priced = priceCart(lines, { products: norm(p.data), services: norm(s.data) });
    if (!priced.ok) throw new Refusal(priced.errors.items ?? "Check your cart.", 422, priced.errors);
    if (!currencies.includes(priced.value.currency)) {
      throw new Refusal(`This business is not taking ${priced.value.currency} payments on NowOpen.`, 422);
    }
    items = priced.value.items;
    amountMinor = priced.value.amount_minor;
    currency = priced.value.currency;
    description = priced.value.items.map((i) => `${i.name} × ${i.quantity}`).join(", ").slice(0, 300);
  } else if (body.source === "customer") {
    source = "customer";
    currency = typeof body.currency === "string" ? body.currency.toUpperCase() : "";
    if (!currencies.includes(currency)) throw new Refusal("Choose a currency this business accepts.", 422, { currency: "Choose a currency." });
    const amount = customerAmount(body.amount, currency);
    if (!amount.ok) throw new Refusal("Some details need fixing.", 422, amount.errors);
    amountMinor = amount.value;
    description = cleanText(body.description, 300);
    if (!description || description.length < 3) {
      throw new Refusal("Some details need fixing.", 422, { description: "Say what the payment is for." });
    }
  } else {
    throw new Refusal("Unknown order type.");
  }

  const customerUserId = await callerId(req);
  let reference = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    reference = generatePayReference();
    const { error } = await db.from("pay_orders").insert({
      reference,
      business_id: biz.id,
      source,
      customer_user_id: customerUserId,
      customer_name: customer.value.name,
      customer_email: customer.value.email,
      customer_phone: customer.value.phone,
      description,
      customer_note: note,
      items,
      amount_minor: amountMinor,
      currency,
      last_actor_id: customerUserId,
      last_actor_role: "customer",
    });
    if (!error) break;
    if (error.code !== "23505" || attempt === 2) throw error;
  }

  const amount = formatMinor(amountMinor, currency);
  await Promise.allSettled([
    notifyBusiness(biz, reference, amount, customer.value.name, description ?? ""),
    emailCustomer(customer.value.email, biz, reference, amount),
  ]);

  return { reference };
}

const ORDER_COLUMNS =
  "id,reference,business_id,source,customer_name,description,items,amount_minor,currency,status,status_note,created_at,status_changed_at";

async function orderByReference(raw: unknown) {
  const reference = normalisePayReference(String(raw ?? ""));
  if (!PAY_REFERENCE_PATTERN.test(reference)) throw new Refusal("That order was not found.", 404);
  const { data: order, error } = await db.from("pay_orders").select(ORDER_COLUMNS).eq("reference", reference).maybeSingle();
  if (error) throw error;
  if (!order) throw new Refusal("That order was not found.", 404);
  return order;
}

async function receiptsFor(orderId: string) {
  const { data, error } = await db.from("pay_order_receipts")
    .select("id,storage_path,mime_type,payer_name,amount_minor,paid_on,created_at")
    .eq("order_id", orderId).order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

async function receiptSlot(body: Record<string, unknown>) {
  const order = await orderByReference(body.reference);
  if (!takesReceipts(order.status)) throw new Refusal("This order is not taking receipts.", 409);
  const mime = typeof body.mimeType === "string" ? body.mimeType : "";
  if (!RECEIPT_TYPES[mime]) throw new Refusal("Send a photo (JPG, PNG, WebP) or a PDF.", 422, { file: "Send a photo or a PDF." });
  const size = Number(body.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_RECEIPT_BYTES) {
    throw new Refusal("Receipts can be up to 10 MB.", 422, { file: "Receipts can be up to 10 MB." });
  }
  if ((await receiptsFor(order.id)).length >= MAX_RECEIPTS) {
    throw new Refusal(`This order already has ${MAX_RECEIPTS} receipts. Contact the business directly.`, 409);
  }
  const path = receiptPath(order.id, crypto.randomUUID(), mime);
  const { data, error } = await db.storage.from(RECEIPT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("no upload slot");
  return { path: data.path, token: data.token };
}

async function submitReceipt(req: Request, body: Record<string, unknown>) {
  const order = await orderByReference(body.reference);
  if (!takesReceipts(order.status)) throw new Refusal("This order is not taking receipts.", 409);
  const path = body.path;
  if (!isReceiptPathFor(path, order.id)) throw new Refusal("Upload the receipt again.", 422, { file: "Upload the receipt again." });

  const checked = validateReceipt(
    { payerName: body.payerName, amount: body.amount, paidOn: body.paidOn, note: body.note },
    order.currency,
    typeof body.today === "string" ? body.today : "",
  );
  if (!checked.ok) throw new Refusal("Some details need fixing.", 422, checked.errors);

  const { data: existing } = await db.from("pay_order_receipts").select("id").eq("storage_path", path).maybeSingle();
  if (existing) return { ok: true, status: order.status };

  const { data: file, error: dlErr } = await db.storage.from(RECEIPT_BUCKET).download(path);
  if (dlErr || !file) throw new Refusal("We did not receive the file. Upload it again.", 422, { file: "Upload the receipt again." });
  const claimed = mimeForPath(path);
  const actual = sniffReceipt(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!claimed || actual !== claimed || file.size > MAX_RECEIPT_BYTES) {
    await db.storage.from(RECEIPT_BUCKET).remove([path]);
    throw new Refusal("That file is not a readable photo or PDF.", 422, { file: "Send a photo or a PDF of the receipt." });
  }

  const customerId = await callerId(req);
  const { error: insErr } = await db.from("pay_order_receipts").insert({
    order_id: order.id,
    business_id: order.business_id,
    storage_path: path,
    mime_type: claimed,
    size_bytes: file.size,
    ...checked.value,
    submitted_by: customerId,
  });
  if (insErr) {
    if (insErr.code === "22023") throw new Refusal(insErr.message, 409);
    throw insErr;
  }

  let status = order.status;
  if (order.status !== "confirmation_submitted") {
    const { error: upErr } = await db.from("pay_orders").update({
      status: "confirmation_submitted", status_note: null, last_actor_id: customerId, last_actor_role: "customer",
    }).eq("id", order.id).eq("status", order.status);
    if (upErr) throw upErr;
    status = "confirmation_submitted";
  }

  const { data: biz } = await db.from("businesses").select("id,name,username,user_id,logo_url").eq("id", order.business_id).maybeSingle();
  if (biz?.user_id) {
    const amount = formatMinor(order.amount_minor, order.currency);
    const sent = checked.value.amount_minor ? formatMinor(checked.value.amount_minor, order.currency) : null;
    const link = businessOrdersPath(biz.id, order.reference);
    await Promise.allSettled([
      createNotification(db, {
        userId: biz.user_id,
        title: `Payment confirmation for ${order.reference}`,
        body: `${checked.value.payer_name} says they paid${sent ? ` ${sent}` : ""}. Check your account before you confirm.`,
        type: "booking",
        link,
      }),
      (async () => {
        const { data } = await db.auth.admin.getUserById(biz.user_id);
        const to = data?.user?.email;
        if (!to) return;
        await sendEmail(
          to,
          `Payment confirmation for ${order.reference} — check your account`,
          emailShell("A customer says they have paid", `
            <p>The customer on order <strong>${order.reference}</strong> (${escapeHtml(amount)}) has sent a receipt.</p>
            <p>Paid from: <strong>${escapeHtml(checked.value.payer_name)}</strong>${sent ? `<br>Amount they sent: <strong>${escapeHtml(sent)}</strong>` : ""}${checked.value.paid_on ? `<br>Date: ${escapeHtml(checked.value.paid_on)}` : ""}</p>
            <p><strong>A receipt is not proof the money arrived.</strong> Screenshots can be edited. Check your bank or wallet for the transfer before you confirm the order or hand anything over.</p>
            <p><a href="${BRAND_ORIGIN}${link}">Open the order</a></p>`),
        );
      })(),
    ]);
  }

  return { ok: true, status };
}

async function view(body: Record<string, unknown>) {
  const order = await orderByReference(body.reference);

  const { data: biz } = await db.from("businesses").select("id,name,username,logo_url").eq("id", order.business_id).maybeSingle();

  let methods: unknown[] = [];
  if (isOpen(order.status)) {
    const { data: rows, error: mErr } = await db.from("pay_methods")
      .select("id,kind,label,details,account_ct,account_last4,instructions,is_default,details_changed_at")
      .eq("business_id", order.business_id).eq("currency", order.currency).eq("enabled", true).is("archived_at", null)
      .order("is_default", { ascending: false }).order("created_at", { ascending: true });
    if (mErr) throw mErr;
    methods = await Promise.all((rows ?? []).map(async (m) => {
      let accountNumber: string | null = null;
      if (m.account_ct) {
        try {
          accountNumber = await decryptAccount(m.account_ct as string, order.business_id as string, KEY);
        } catch (e) {
          // One unreadable account must not hide the others; it is left out.
          console.error("pay-order: could not read an account", e instanceof Error ? e.message : String(e));
          return null;
        }
      }
      const d = (m.details ?? {}) as Record<string, string>;
      return {
        id: m.id,
        kind: m.kind,
        label: m.label,
        bank_name: d.bank_name ?? null,
        account_name: d.account_name ?? null,
        account_type: d.account_type ?? null,
        branch: d.branch ?? null,
        provider: d.provider ?? null,
        url: d.url ?? null,
        account_number: accountNumber,
        instructions: m.instructions,
        is_default: m.is_default,
        recently_changed: recentlyChanged(m.details_changed_at as string),
      };
    })).then((list) => list.filter(Boolean));
  }

  const receipts = (await receiptsFor(order.id)).map((r) => ({
    id: r.id,
    kind: r.mime_type === "application/pdf" ? "pdf" : "image",
    payer_name: r.payer_name,
    amount_minor: r.amount_minor,
    paid_on: r.paid_on,
    created_at: r.created_at,
  }));

  return {
    receipts,
    can_send_receipt: takesReceipts(order.status) && receipts.length < MAX_RECEIPTS,
    order: {
      reference: order.reference,
      source: order.source,
      customer_first_name: String(order.customer_name).split(/\s+/)[0],
      description: order.description,
      items: order.items,
      amount_minor: order.amount_minor,
      currency: order.currency,
      status: order.status,
      status_note: order.status_note,
      created_at: order.created_at,
      status_changed_at: order.status_changed_at,
    },
    business: biz ? { id: biz.id, name: biz.name, username: biz.username, logo_url: biz.logo_url } : null,
    methods,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = getClientIp(req);
  if (isRateLimited(ip, 60, 60_000)) return json({ error: "Too many requests — please wait a moment." }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request." }, 400);
  }

  try {
    switch (body.action) {
      case "start":
        if (isRateLimited(`pay-start:${ip}`, 6, 10 * 60_000)) {
          return json({ error: "Too many orders started from here. Try again in a few minutes." }, 429);
        }
        if (typeof body.businessId === "string" && isRateLimited(`pay-start-biz:${body.businessId}`, 40, 60 * 60_000)) {
          return json({ error: "This business is receiving a lot of orders. Try again shortly." }, 429);
        }
        return json(await start(req, body));
      case "view":
        if (isRateLimited(`pay-view:${ip}`, 30, 60_000)) return json({ error: "Too many requests — please wait a moment." }, 429);
        return json(await view(body));
      case "receipt_slot":
        if (isRateLimited(`pay-slot:${ip}`, 10, 10 * 60_000)) return json({ error: "Too many uploads from here. Try again in a few minutes." }, 429);
        return json(await receiptSlot(body));
      case "submit_receipt":
        if (isRateLimited(`pay-receipt:${ip}`, 10, 10 * 60_000)) return json({ error: "Too many receipts from here. Try again in a few minutes." }, 429);
        return json(await submitReceipt(req, body));
      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (err) {
    if (err instanceof Refusal) return json({ error: err.message, fields: err.fields }, err.status);
    console.error("pay-order error:", err instanceof Error ? err.message : String(err));
    return json({ error: "Something went wrong with this order." }, 500);
  }
});
