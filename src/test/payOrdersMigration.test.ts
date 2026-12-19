import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NEXT_STATUS, ORDER_STATUSES } from '../../supabase/functions/_shared/pay/orderStatus';
import { PAY_REFERENCE_PATTERN } from '../../supabase/functions/_shared/pay/reference';
import { payableTotal, type CartLine } from '../components/CartModal';
import { EDITABLE_EMAILS } from '../../supabase/functions/_shared/pay/messages';

const sql = readFileSync('supabase/migrations/20261219020000_nowopen_pay_orders.sql', 'utf8');
const fn = readFileSync('supabase/functions/pay-order/index.ts', 'utf8');

describe('pay_orders migration', () => {
  it('enforces the same status map as the code', () => {
    const block = /v_next jsonb := '(\{[\s\S]*?\})'::jsonb/.exec(sql);
    expect(block).not.toBeNull();
    expect(JSON.parse(block![1])).toEqual(NEXT_STATUS);
  });

  it('allows exactly the statuses the code knows', () => {
    const check = /status\s+text NOT NULL DEFAULT 'awaiting_payment' CHECK \(status IN \(([\s\S]*?)\)\)/.exec(sql);
    expect(check).not.toBeNull();
    const listed = [...check![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual([...ORDER_STATUSES].sort());
  });

  it('checks the same reference shape as the code', () => {
    expect(sql).toContain(`'${PAY_REFERENCE_PATTERN.source}'`);
  });

  it('lets no browser write, and anon read nothing', () => {
    expect(sql).toMatch(/REVOKE ALL ON public\.pay_orders FROM anon;/);
    expect(sql).toMatch(/REVOKE ALL ON public\.pay_order_events FROM anon;/);
    expect(sql).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.pay_orders FROM authenticated;/);
    expect(sql).not.toMatch(/GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*pay_order/);
    expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/);
    expect(sql).toMatch(/pay_orders ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/pay_order_events ENABLE ROW LEVEL SECURITY/);
  });

  it('freezes amount, items and customer, and keeps history append-only', () => {
    expect(sql).toMatch(/NEW\.amount_minor, NEW\.currency, NEW\.items/);
    expect(sql).toMatch(/Order history cannot be changed/);
    expect(sql).toMatch(/Orders are cancelled, not deleted/);
  });

  it('exposes only currencies to the public, never accounts', () => {
    const f = /CREATE OR REPLACE FUNCTION public\.pay_business_currencies[\s\S]*?\$fn\$;/.exec(sql)![0];
    expect(f).not.toMatch(/account_ct|account_last4|details/);
    expect(f).toMatch(/RETURNS text\[\]/);
  });
});

describe('pay-order function', () => {
  it('lets the app call it', () => {
    expect(fn).toMatch(/Access-Control-Allow-Headers": "[^"]*X-Application-Name/);
  });

  it('never logs the request, the reference or contact details', () => {
    for (const m of fn.matchAll(/console\.(log|error|warn|info)\(([^;]*)\);/g)) {
      expect(m[2]).not.toMatch(/body|reference|customer|email|phone|account_number|accountNumber/);
    }
  });

  it('never returns contact details from view', () => {
    const view = /async function view[\s\S]*?\n}\n/.exec(fn)![0];
    expect(view).not.toMatch(/customer_email|customer_phone|customer_note/);
  });

  it('decrypts accounts only for an open order', () => {
    const view = /async function view[\s\S]*?\n}\n/.exec(fn)![0];
    expect(view.indexOf('isOpen(order.status)')).toBeGreaterThan(-1);
    expect(view.indexOf('isOpen(order.status)')).toBeLessThan(view.indexOf('decryptAccount'));
  });
});

describe('routes', () => {
  it('reserves /pay so no business can take it, and serves the page', () => {
    expect(readFileSync('middleware.ts', 'utf8')).toMatch(/'pay',/);
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('<Route path="/pay/:reference" element={<PayOrder />} />');
    expect(readFileSync('src/components/dashboard/BusinessForm.tsx', 'utf8')).toMatch(/'pay', 'order'/);
  });

  it('the order page is noindex and its canonical never carries the reference', () => {
    const page = readFileSync('src/pages/PayOrder.tsx', 'utf8');
    expect(page).toMatch(/robots: 'noindex, nofollow'/);
    expect(page).toMatch(/path: '\/pay',/);
  });
});

describe('payableTotal', () => {
  const line = (over: Partial<CartLine>): CartLine => ({ productId: 'p', name: 'x', quantity: 1, priceMinor: 1000, priceCurrency: 'NGN', ...over });
  it('totals a cart that is fully priced in an accepted currency', () => {
    expect(payableTotal([line({ quantity: 2 }), line({ priceMinor: 500 })], ['NGN'])).toEqual({ minor: 2500, currency: 'NGN' });
  });
  it('offers nothing when Pay cannot honestly take the cart', () => {
    expect(payableTotal([line({})], [])).toBeNull();
    expect(payableTotal([line({ priceMinor: null })], ['NGN'])).toBeNull();
    expect(payableTotal([line({}), line({ priceCurrency: 'USD' })], ['NGN', 'USD'])).toBeNull();
    expect(payableTotal([line({ priceCurrency: 'USD' })], ['NGN'])).toBeNull();
    expect(payableTotal([], ['NGN'])).toBeNull();
  });
});

describe('pay receipts migration', () => {
  const r = readFileSync('supabase/migrations/20261219030000_nowopen_pay_receipts.sql', 'utf8');

  it('keeps the bucket private, small and to the four file types', () => {
    expect(r).toMatch(/'pay-receipts', 'pay-receipts', false, 10485760/);
    expect(r).toMatch(/ARRAY\['application\/pdf', 'image\/png', 'image\/jpeg', 'image\/webp'\]/);
    expect(r).toMatch(/SET public = false/);
  });

  it('gives browsers no way into the bucket or the table', () => {
    expect(r).not.toMatch(/ON storage\.objects/);
    expect(r).toMatch(/REVOKE ALL ON public\.pay_order_receipts FROM anon;/);
    expect(r).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.pay_order_receipts FROM authenticated;/);
    expect(r).not.toMatch(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/);
  });

  it('ties every file to its own order', () => {
    expect(r).toMatch(/split_part\(storage_path, '\/', 1\) = order_id::text/);
  });
});

describe('pay-order receipts', () => {
  it('checks the bytes before recording a receipt, and never returns storage paths from view', () => {
    const submit = /async function submitReceipt[\s\S]*?\n}\n/.exec(fn)![0];
    expect(submit.indexOf('sniffReceipt')).toBeGreaterThan(-1);
    expect(submit.indexOf('sniffReceipt')).toBeLessThan(submit.indexOf('pay_order_receipts").insert'));
    const view = /async function view[\s\S]*?\n}\n/.exec(fn)![0];
    expect(view).not.toMatch(/storage_path:|signedUrl|createSignedUrl/);
  });
});

describe('pay-manage function', () => {
  const m = readFileSync('supabase/functions/pay-manage/index.ts', 'utf8');

  it('lets the app call it and requires a signed-in caller for everything', () => {
    expect(m).toMatch(/Access-Control-Allow-Headers": "[^"]*X-Application-Name/);
    expect(m.indexOf('await callerId(req)')).toBeLessThan(m.indexOf('switch (body.action)'));
  });

  it('only moves an order that is still where the person saw it', () => {
    const act = /async function act[\s\S]*?\n}\n/.exec(m)![0];
    expect(act).toMatch(/body\.expectedStatus !== order\.status/);
    expect(act).toMatch(/\.eq\("status", order\.status\)/);
    expect(act).toMatch(/actionsFor\(order\.status/);
  });

  it('serves receipts only as short-lived links, after checking access', () => {
    const r = /async function receiptLinks[\s\S]*?\n}\n/.exec(m)![0];
    expect(r.indexOf('await access(')).toBeLessThan(r.indexOf('createSignedUrls'));
    expect(m).toMatch(/const LINK_SECONDS = 300;/);
  });

  it('never logs request bodies or contact details', () => {
    for (const c of m.matchAll(/console\.(log|error|warn|info)\(([^;]*)\);/g)) {
      expect(c[2]).not.toMatch(/body|email|phone|customer|note/);
    }
  });

  it('the dashboard opens the Orders tab from notification links', () => {
    const d = readFileSync('src/pages/Dashboard.tsx', 'utf8');
    expect(d).toMatch(/id: 'orders'/);
    expect(d).toMatch(/initialReference=\{searchParams\.get\('order'\)\}/);
  });
});

describe('Pay notifications migration (phase E)', () => {
  const n = readFileSync('supabase/migrations/20261219040000_nowopen_pay_notifications.sql', 'utf8');
  const o = readFileSync('supabase/functions/pay-order/index.ts', 'utf8');
  const m = readFileSync('supabase/functions/pay-manage/index.ts', 'utf8');
  const notify = readFileSync('supabase/functions/pay-notify/index.ts', 'utf8');
  const hook = readFileSync('supabase/functions/resend-webhook/index.ts', 'utf8');

  it('cannot queue the same message twice', () => {
    expect(n).toMatch(/idempotency_key\s+text NOT NULL UNIQUE/);
    expect(n.match(/ON CONFLICT \(idempotency_key\) DO NOTHING/g)!.length).toBeGreaterThanOrEqual(5);
  });

  it('lets the team read only what was sent to its customers, and nobody write', () => {
    expect(n).toMatch(/REVOKE ALL ON public\.pay_notifications FROM anon, authenticated;/);
    expect(n).toMatch(/GRANT SELECT ON public\.pay_notifications TO authenticated;/);
    expect(n).toMatch(/USING \(audience = 'customer'/);
    expect(n).not.toMatch(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/);
  });

  it('keeps the sender functions away from browsers', () => {
    for (const fn of ['pay_notifications_claim\\(integer, uuid\\)', 'pay_notification_delivery\\(text, text, text\\)']) {
      expect(n).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn} FROM PUBLIC, anon, authenticated;`));
      expect(n).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn} TO service_role;`));
    }
    expect(n).toMatch(/FOR UPDATE SKIP LOCKED/);
  });

  it('never lets a message block a payment status change', () => {
    expect(n.match(/EXCEPTION WHEN OTHERS THEN\s+(--[^\n]*\n\s*)*RAISE WARNING/g)!.length).toBe(2);
  });

  it('wakes the retry sender only when something is due, with the automation key', () => {
    expect(n).toMatch(/IF NOT EXISTS \(\s*SELECT 1 FROM public\.pay_notifications/);
    expect(n).toMatch(/cron\.schedule\('nowopen-pay-notifications'/);
    expect(notify).toMatch(/if \(!AUTOMATION_SECRET\) return json\([^\n]*, 503\);/);
    expect(notify).toMatch(/sameSecret\(req\.headers\.get\("x-automation-key"\)/);
  });

  it('pay-order and pay-manage no longer send email inline', () => {
    for (const src of [o, m]) {
      expect(src).not.toMatch(/sendEmail\(/);
      expect(src).not.toMatch(/createNotification\(/);
      expect(src).toMatch(/drainPayNotifications\(db, \{ orderId \}\)/);
    }
    expect(m).toMatch(/queueRequestEmail\(db,/);
  });

  it('resend-webhook records Pay deliveries too', () => {
    expect(hook).toMatch(/db\.rpc\("pay_notification_delivery"/);
  });
});

describe('Pay admin migration (phase F)', () => {
  const f = readFileSync('supabase/migrations/20261219050000_nowopen_pay_admin.sql', 'utf8');
  const fns = [...f.matchAll(/CREATE OR REPLACE FUNCTION public\.(pay_admin_\w+)\(/g)].map((m) => m[1]);

  it('every admin function refuses anyone who is not an admin', () => {
    expect(fns.length).toBe(8);
    for (const name of fns) {
      const body = f.slice(f.indexOf(`FUNCTION public.${name}(`)).split(/END \$\$;/)[0];
      expect(body, name).toMatch(/IF NOT public\.is_admin\(\) THEN RAISE EXCEPTION 'Admins only\.' USING ERRCODE = '42501'/);
      expect(body, name).toMatch(/SECURITY DEFINER/);
      expect(body, name).toMatch(/SET search_path = public, pg_temp/);
    }
  });

  it('never returns an encrypted account or a full number', () => {
    expect(f.replace(/--[^\n]*/g, '')).not.toMatch(/account_ct/);   // code, not comments
    expect(f).toMatch(/'•••• ' \|\| m\.account_last4/);
    expect(f).toMatch(/public\.pay_mask_email\(o\.customer_email\)/);
    expect(f).toMatch(/public\.pay_mask_email\(n\.recipient_email\)/);
  });

  it('anon can call none of them', () => {
    expect(f).toMatch(/REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon/);
    for (const name of fns) expect(f).toContain(`'public.${name}(`);
  });

  it('writes are audited', () => {
    for (const a of ['pay_template_saved', 'pay_template_reset', 'pay_message_requeued']) expect(f).toContain(`'${a}'`);
  });

  it('the database accepts wording for exactly the emails the code can send', () => {
    const list = f.match(/CONSTRAINT pay_message_templates_known CHECK \(\(audience \|\| ':' \|\| kind\) IN \(([^)]*)\)\)/)![1];
    const sqlKeys = [...list.matchAll(/'([a-z_]+:[a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(sqlKeys).toEqual([...EDITABLE_EMAILS].sort());
  });

  it('the admin page is admins only and linked from the admin dashboard', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toMatch(/<Route path="\/admin\/pay" element=\{\s*<AdminRoute adminOnly>/);
    expect(readFileSync('src/pages/AdminDashboard.tsx', 'utf8')).toMatch(/to="\/admin\/pay"/);
  });
});

describe('Pay WhatsApp migration (phase G)', () => {
  const f = readFileSync('supabase/migrations/20261219060000_nowopen_pay_whatsapp.sql', 'utf8');
  const code = f.replace(/--[^\n]*/g, '');

  it('ships switched off', () => {
    expect(code).toMatch(/\('pay_whatsapp_alerts', false,/);
  });

  it('queues WhatsApp only for receipts, only while the switch is on, only for people who opted in', () => {
    const fn = code.slice(code.indexOf('FUNCTION public.pay_enqueue_team('));
    expect(fn).toMatch(/v_wa := p_kind = 'receipt_sent'\s+AND coalesce\(\(SELECT enabled FROM public\.feature_flags WHERE key = 'pay_whatsapp_alerts'\), false\)/);
    expect(fn).toMatch(/LEFT JOIN public\.pay_whatsapp_alerts a ON a\.business_id = p_business AND a\.user_id = t\.user_id/);
    expect(fn).toMatch(/IF v_wa AND r\.phone IS NOT NULL THEN/);
  });

  it('never touches marketing consent', () => {
    expect(code).not.toMatch(/marketing_consent\s*=\s*'opted_in'/);
    expect(code).toMatch(/ON CONFLICT \(phone\) DO NOTHING/);
  });

  it('only the money team opts in, each for themselves, with a country code', () => {
    const set = code.slice(code.indexOf('FUNCTION public.pay_whatsapp_alert_set('));
    expect(set).toMatch(/IF NOT public\.pay_is_money_team\(p_business, auth\.uid\(\)\)/);
    expect(set).toMatch(/VALUES \(p_business, auth\.uid\(\), v_phone\)/);
    expect(set).toMatch(/v_phone !~ '\^\[1-9\]\[0-9\]\{7,14\}\$'/);
    expect(code).toMatch(/'pay_whatsapp_alerts_on'/);
    expect(code).toMatch(/'pay_whatsapp_alerts_off'/);
  });

  it('no direct writes, and anon can call nothing', () => {
    expect(code).toMatch(/REVOKE ALL ON public\.pay_whatsapp_alerts FROM anon, authenticated;\s*GRANT SELECT ON public\.pay_whatsapp_alerts TO authenticated;/);
    for (const fn of ['pay_whatsapp_alert_status(uuid)', 'pay_whatsapp_alert_set(uuid, text)', 'pay_whatsapp_alert_clear(uuid)']) {
      expect(code).toContain(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon;`);
    }
  });

  it('a WhatsApp row must be to a business person with a number', () => {
    expect(code).toMatch(/channel = 'whatsapp' AND recipient_phone IS NOT NULL AND recipient_user_id IS NOT NULL AND audience = 'business'/);
  });
});
