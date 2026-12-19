import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { NOWOPEN_TEMPLATES, templateProblems } from '../nowopenTemplates';

// outbox.ts reads Deno.env; PAY_WA_TEMPLATE is read at send time, so each test sets it.
let env: Record<string, string> = {};
let outbox: typeof import('./outbox');
beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] } });
  outbox = await import('./outbox');
});
afterAll(() => vi.unstubAllGlobals());

type Rows = Record<string, Record<string, unknown>[]>;

function fakeDb(over: Partial<Rows> = {}, notif: Record<string, unknown> = {}) {
  const tables: Rows = {
    pay_orders: [{ id: 'o1', reference: 'NOP-ABCDE-FGHJK', business_id: 'b1', amount_minor: 4_500_000, currency: 'NGN', customer_name: 'Tunde', description: null }],
    businesses: [{ id: 'b1', name: 'Ada Stores' }],
    pay_order_events: [{ id: 'e1', note: null }],
    pay_order_receipts: [],
    feature_flags: [{ key: 'pay_whatsapp_alerts', enabled: true }],
    pay_whatsapp_alerts: [{ business_id: 'b1', user_id: 'u1', phone: '2348030000000', updated_at: '2026-12-19T10:00:00Z' }],
    whatsapp_threads: [{ phone: '2348030000000', marketing_consent: 'unknown', consent_at: null }],
    whatsapp_outbound: [],
    ...over,
  };
  const updates: { table: string; id: unknown; patch: Record<string, unknown> }[] = [];
  const row = {
    id: 'n1', order_id: 'o1', business_id: 'b1', event_id: 'e1', kind: 'receipt_sent', audience: 'business', channel: 'whatsapp',
    recipient_user_id: 'u1', recipient_email: null, recipient_phone: '2348030000000',
    idempotency_key: 'e1:whatsapp:business:u1', attempts: 1, ...notif,
  };
  const db = {
    rpc: vi.fn(async () => ({ data: [row], error: null })),
    from(table: string) {
      const filters: [string, unknown][] = [];
      const match = () => (tables[table] ?? []).find((r) => filters.every(([k, v]) => r[k] === v)) ?? null;
      const q = {
        select: () => q, order: () => q, limit: () => q,
        eq(k: string, v: unknown) { filters.push([k, v]); return q; },
        maybeSingle: async () => ({ data: match(), error: null }),
        insert(r: Record<string, unknown>) {
          const list = (tables[table] ??= []);
          const dup = table === 'whatsapp_outbound' && list.some((x) => x.idempotency_key === r.idempotency_key);
          if (!dup) list.push({ id: `ob${list.length + 1}`, ...r });
          const result = dup ? { data: null, error: { code: '23505', message: 'duplicate' } } : { data: list[list.length - 1], error: null };
          return { select: () => ({ single: async () => result }), then: (f: (v: unknown) => unknown) => f({ error: result.error }) };
        },
        update: (patch: Record<string, unknown>) => ({ eq: async (_k: string, id: unknown) => { updates.push({ table, id, patch }); return { error: null }; } }),
      };
      return q;
    },
  };
  return { db, tables, updates };
}

const result = (u: ReturnType<typeof fakeDb>['updates']) => u.find((x) => x.table === 'pay_notifications')!.patch;

beforeEach(() => { env = { BRAND_ORIGIN: 'https://nowopenafrica.com', PAY_WA_TEMPLATE: 'nowopen_pay_receipt_v1' }; });

describe('Pay WhatsApp alerts (phase G)', () => {
  it('sends the approved template with order, amount, business and link, and logs it in the WhatsApp inbox', async () => {
    const { db, tables, updates } = fakeDb();
    const sendWhatsApp = vi.fn().mockResolvedValue({ ok: true, messageId: 'wamid.1' });
    const r = await outbox.drainPayNotifications(db, { sendWhatsApp });
    expect(r.sent).toBe(1);
    expect(sendWhatsApp).toHaveBeenCalledWith('2348030000000', {
      template: 'nowopen_pay_receipt_v1', lang: 'en',
      params: ['NOP-ABCDE-FGHJK', '₦45,000.00', 'Ada Stores', 'https://nowopenafrica.com/dashboard?tab=orders&business=b1&order=NOP-ABCDE-FGHJK'],
    });
    expect(tables.whatsapp_outbound[0]).toMatchObject({ phone: '2348030000000', template_name: 'nowopen_pay_receipt_v1', idempotency_key: 'pay:e1:whatsapp:business:u1' });
    expect(result(updates)).toMatchObject({ status: 'sent', provider_message_id: 'wamid.1' });
    expect(updates.find((u) => u.table === 'whatsapp_outbound')!.patch).toMatchObject({ status: 'sent', delivery_status: 'accepted' });
  });

  it.each([
    ['the switch is off', { feature_flags: [{ key: 'pay_whatsapp_alerts', enabled: false }] }, {}, 'switched off'],
    ['the person turned alerts off', { pay_whatsapp_alerts: [] }, {}, 'turned off'],
    ['the number changed since it was queued', {}, { recipient_phone: '2348039999999' }, 'turned off'],
    ['they replied STOP after turning alerts on',
      { whatsapp_threads: [{ phone: '2348030000000', marketing_consent: 'opted_out', consent_at: '2026-12-19T11:00:00Z' }] }, {}, 'STOP'],
  ])('skips, and sends nothing, when %s', async (_n, tables, notif, reason) => {
    const { db, updates } = fakeDb(tables as Partial<Rows>, notif);
    const sendWhatsApp = vi.fn();
    await outbox.drainPayNotifications(db, { sendWhatsApp });
    expect(sendWhatsApp).not.toHaveBeenCalled();
    expect(result(updates)).toMatchObject({ status: 'skipped' });
    expect(String(result(updates).last_error)).toContain(reason);
  });

  it('a STOP before they turned alerts on again does not block them', async () => {
    const { db } = fakeDb({ whatsapp_threads: [{ phone: '2348030000000', marketing_consent: 'opted_out', consent_at: '2026-12-18T09:00:00Z' }] });
    const sendWhatsApp = vi.fn().mockResolvedValue({ ok: true, messageId: 'wamid.2' });
    await outbox.drainPayNotifications(db, { sendWhatsApp });
    expect(sendWhatsApp).toHaveBeenCalled();
  });

  it('never sends without a template, or with a Meta sample', async () => {
    for (const t of [undefined, 'hello_world']) {
      env = { BRAND_ORIGIN: 'https://nowopenafrica.com', ...(t ? { PAY_WA_TEMPLATE: t } : {}) };
      const { db, updates } = fakeDb();
      const sendWhatsApp = vi.fn();
      await outbox.drainPayNotifications(db, { sendWhatsApp });
      expect(sendWhatsApp).not.toHaveBeenCalled();
      expect(result(updates)).toMatchObject({ status: 'skipped' });
    }
  });

  it('keeps Meta\'s reason; a 4xx is final, an outage is retried', async () => {
    const bad = fakeDb();
    await outbox.drainPayNotifications(bad.db, {
      sendWhatsApp: vi.fn().mockResolvedValue({ ok: false, error: 'whatsapp 400', providerMessage: 'Template name does not exist' }),
    });
    expect(result(bad.updates)).toMatchObject({ status: 'failed', last_error: 'whatsapp 400: Template name does not exist' });

    const down = fakeDb();
    await outbox.drainPayNotifications(down.db, { sendWhatsApp: vi.fn().mockResolvedValue({ ok: false, error: 'whatsapp 503' }) });
    expect(result(down.updates)).toMatchObject({ status: 'queued' });
  });

  it('a retry after Meta already took the message does not send it twice', async () => {
    const { db, updates } = fakeDb({
      whatsapp_outbound: [{ id: 'ob1', idempotency_key: 'pay:e1:whatsapp:business:u1', status: 'sent', provider_message_id: 'wamid.0' }],
    });
    const sendWhatsApp = vi.fn();
    await outbox.drainPayNotifications(db, { sendWhatsApp });
    expect(sendWhatsApp).not.toHaveBeenCalled();
    expect(result(updates)).toMatchObject({ status: 'sent', provider_message_id: 'wamid.0' });
  });
});

describe('The Pay WhatsApp template', () => {
  const t = NOWOPEN_TEMPLATES.find((x) => x.name === 'nowopen_pay_receipt_v1')!;
  it('meets Meta\'s rules, is UTILITY, and its slots match what the sender fills', () => {
    expect(templateProblems(t)).toEqual([]);
    expect(t.category).toBe('UTILITY');
    expect(t.params).toEqual(['Order number', 'Amount', 'Business name', 'Link to the order']);
  });
  it('carries the safety line and the way out, and no marketing', () => {
    expect(t.body).toContain('A receipt is not proof of payment');
    expect(t.body).toContain('Reply STOP');
    expect(t.body).not.toMatch(/free|offer|discount|upgrade|try/i);
  });
});
