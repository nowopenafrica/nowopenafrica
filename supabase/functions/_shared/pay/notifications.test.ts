import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { renderEmail, renderInApp, PAY_MESSAGE_KINDS, type MessageFacts } from './messages';

// outbox.ts imports notify.ts, which reads Deno.env at load time.
let outbox: typeof import('./outbox');
beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: (k: string) => ({ BRAND_ORIGIN: 'https://nowopenafrica.com' } as Record<string, string>)[k] } });
  outbox = await import('./outbox');
});
afterAll(() => vi.unstubAllGlobals());

const facts = (over: Partial<MessageFacts> = {}): MessageFacts => ({
  reference: 'NOP-ABCDE-FGHJK',
  amount: '₦45,000.00',
  businessName: 'Ada Stores',
  customerName: 'Tunde',
  description: 'Logo deposit',
  note: null,
  orderUrl: 'https://nowopenafrica.com/pay/NOP-ABCDE-FGHJK',
  teamUrl: 'https://nowopenafrica.com/dashboard?tab=orders&business=b1&order=NOP-ABCDE-FGHJK',
  teamPath: '/dashboard?tab=orders&business=b1&order=NOP-ABCDE-FGHJK',
  orderPath: '/pay/NOP-ABCDE-FGHJK',
  ...over,
});

describe('Pay message wording', () => {
  it('never calls a receipt proof, and always tells the team to check the account', () => {
    const m = renderEmail('receipt_sent', 'business', facts({ payerName: 'T. Bello', sentAmount: '₦45,000.00' }))!;
    expect(m.html).toContain('A receipt is not proof the money arrived');
    expect(m.html).toContain('T. Bello');
    expect(renderInApp('receipt_sent', 'business', facts())!.body).toMatch(/Check your account before you confirm/);
  });

  it('tells the customer to pay only to the account on their order page', () => {
    for (const k of ['order_started', 'request_sent'] as const) {
      expect(renderEmail(k, 'customer', facts())!.html).toMatch(/Pay only to the account shown on your order page/);
    }
  });

  it('escapes everything a person typed', () => {
    const f = facts({ businessName: '<b>x</b>', customerName: '"><script>', description: '<img src=x>', note: '<a href=evil>' });
    for (const kind of PAY_MESSAGE_KINDS) {
      for (const aud of ['business', 'customer'] as const) {
        const m = renderEmail(kind, aud, f);
        if (!m) continue;
        expect(m.html).not.toMatch(/<script|<img|<a href=evil|<b>x<\/b>/);
      }
    }
  });

  it('passes the business note to the customer on rejection and cancellation', () => {
    const m = renderEmail('payment_rejected', 'customer', facts({ note: 'No transfer from this name' }))!;
    expect(m.html).toContain('No transfer from this name');
    expect(m.subject).toContain('NOP-ABCDE-FGHJK');
    expect(renderEmail('cancelled', 'customer', facts())!.html).toContain('Do not pay for it');
  });

  it('sends each audience only its own messages', () => {
    expect(renderEmail('payment_verified', 'business', facts())).toBeNull();
    expect(renderEmail('receipt_sent', 'customer', facts())).toBeNull();
    expect(renderEmail('request_issued', 'customer', facts())).toBeNull();
    expect(renderInApp('request_issued', 'business', facts())!.link).toBe(facts().teamPath);
    expect(renderInApp('completed', 'customer', facts())!.link).toBe('/pay/NOP-ABCDE-FGHJK');
  });
});

describe('Pay outbox rules', () => {
  it('backs off, then gives up after five attempts', () => {
    expect([1, 2, 3, 4].map((n) => outbox.retryDelayMinutes(n))).toEqual([1, 5, 30, 120]);
    expect(outbox.retryDelayMinutes(5)).toBeNull();
  });

  it('treats a bad address as final and an outage as worth retrying', () => {
    expect(outbox.isPermanentEmailFailure(422)).toBe(true);
    expect(outbox.isPermanentEmailFailure(400)).toBe(true);
    expect(outbox.isPermanentEmailFailure(429)).toBe(false);
    expect(outbox.isPermanentEmailFailure(500)).toBe(false);
    expect(outbox.isPermanentEmailFailure(403)).toBe(false); // a key problem can be fixed; keep trying
  });

  it('sends the outbox key as Resend Idempotency-Key and keeps the message id', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 're_123' }), { status: 200 }));
    const r = await outbox.sendResendEmail(
      { to: 'a@b.co', subject: 's', html: 'h', idempotencyKey: 'pay:e1:email:customer' },
      { apiKey: 'k', from: 'f' }, fetchImpl,
    );
    expect(r).toEqual({ ok: true, id: 're_123' });
    expect((fetchImpl.mock.calls[0][1] as RequestInit).headers).toMatchObject({ 'Idempotency-Key': 'pay:e1:email:customer' });
  });

  it('reports the provider reason and whether to retry', async () => {
    const bad = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Invalid `to` field' }), { status: 422 }));
    const r = await outbox.sendResendEmail({ to: 'x', subject: 's', html: 'h', idempotencyKey: 'k' }, { apiKey: 'k', from: 'f' }, bad);
    expect(r).toMatchObject({ ok: false, permanent: true });
    expect(r.error).toContain('Invalid `to` field');
    const none = await outbox.sendResendEmail({ to: 'x', subject: 's', html: 'h', idempotencyKey: 'k' }, { apiKey: '', from: 'f' });
    expect(none).toMatchObject({ ok: false });
    expect(none.error).toMatch(/RESEND_API_KEY/);
  });
});

// A small stand-in for the Supabase client: enough for drainPayNotifications.
function fakeDb(rows: Record<string, unknown>[]) {
  const tables: Record<string, Record<string, unknown>[]> = {
    pay_orders: [{ id: 'o1', reference: 'NOP-ABCDE-FGHJK', business_id: 'b1', amount_minor: 4_500_000, currency: 'NGN', customer_name: 'Tunde', description: 'Logo' }],
    businesses: [{ id: 'b1', name: 'Ada Stores' }],
    pay_order_events: [{ id: 'e1', note: 'No transfer yet' }],
    pay_order_receipts: [],
    notifications: [],
  };
  const updates: { id: unknown; patch: Record<string, unknown> }[] = [];
  const db = {
    rpc: vi.fn(async () => ({ data: rows, error: null })),
    from(table: string) {
      const filters: [string, unknown][] = [];
      const q = {
        select: () => q, order: () => q, limit: () => q,
        eq(k: string, v: unknown) { filters.push([k, v]); return q; },
        maybeSingle: async () => ({ data: (tables[table] ?? []).find((r) => filters.every(([k, v]) => r[k] === v)) ?? null, error: null }),
        insert: async (row: Record<string, unknown>) => { (tables[table] ??= []).push(row); return { error: null }; },
        update: (patch: Record<string, unknown>) => ({ eq: async (_k: string, id: unknown) => { updates.push({ id, patch }); return { error: null }; } }),
      };
      return q;
    },
  };
  return { db, tables, updates };
}

const row = (over: Record<string, unknown>) => ({
  id: 'n1', order_id: 'o1', event_id: 'e1', kind: 'payment_rejected', audience: 'customer', channel: 'email',
  recipient_user_id: null, recipient_email: 'tunde@example.com', idempotency_key: 'e1:email:customer', attempts: 1, ...over,
});

describe('drainPayNotifications', () => {
  it('sends, records the provider id, and puts in-app messages in the bell', async () => {
    const { db, tables, updates } = fakeDb([row({}), row({ id: 'n2', channel: 'in_app', recipient_user_id: 'u1', recipient_email: null, idempotency_key: 'e1:in_app:customer' })]);
    const sendEmail = vi.fn().mockResolvedValue({ ok: true, id: 're_9' });
    const r = await outbox.drainPayNotifications(db, { sendEmail });
    expect(r).toMatchObject({ claimed: 2, sent: 2 });
    const sent = sendEmail.mock.calls[0][0];
    expect(sent.to).toBe('tunde@example.com');
    expect(sent.html).toContain('No transfer yet');           // the business note, read at send time
    expect(sent.idempotencyKey).toBe('pay:e1:email:customer');
    expect(updates.find((u) => u.id === 'n1')!.patch).toMatchObject({ status: 'sent', provider_message_id: 're_9' });
    expect(tables.notifications[0]).toMatchObject({ user_id: 'u1', link: '/pay/NOP-ABCDE-FGHJK' });
  });

  it('queues a retry after an outage and stops after the last attempt', async () => {
    const down = vi.fn().mockResolvedValue({ ok: false, error: 'resend 503' });
    const first = fakeDb([row({ attempts: 1 })]);
    await outbox.drainPayNotifications(first.db, { sendEmail: down });
    expect(first.updates[0].patch).toMatchObject({ status: 'queued', last_error: 'resend 503' });
    expect(Date.parse(first.updates[0].patch.next_attempt_at as string)).toBeGreaterThan(Date.now());

    const last = fakeDb([row({ attempts: 5 })]);
    const r = await outbox.drainPayNotifications(last.db, { sendEmail: down });
    expect(r.failed).toBe(1);
    expect(last.updates[0].patch).toMatchObject({ status: 'failed' });
  });

  it('does not retry an address Resend refuses', async () => {
    const { db, updates } = fakeDb([row({ attempts: 1 })]);
    await outbox.drainPayNotifications(db, { sendEmail: vi.fn().mockResolvedValue({ ok: false, permanent: true, error: 'resend 422' }) });
    expect(updates[0].patch).toMatchObject({ status: 'failed' });
  });

  it('skips, rather than fails, a message with nothing to say', async () => {
    const { db, updates } = fakeDb([row({ kind: 'payment_verified', audience: 'business' })]);
    const sendEmail = vi.fn();
    await outbox.drainPayNotifications(db, { sendEmail });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(updates[0].patch).toMatchObject({ status: 'skipped' });
  });
});

describe('Admin-edited wording (phase F)', () => {
  it('uses the edited subject and intro, filled and escaped', async () => {
    const { renderEmail: render } = await import('./messages');
    const m = render('payment_verified', 'customer', facts({ businessName: 'A&B <Ltd>' }), {
      subject: 'Paid: {reference}', intro: 'Thanks {customer}, {business} has your {amount}.',
    })!;
    expect(m.subject).toBe('Paid: NOP-ABCDE-FGHJK');
    expect(m.html).toContain('Thanks Tunde, A&amp;B &lt;Ltd&gt; has your ₦45,000.00.');
  });

  it('can never remove the safety lines', async () => {
    const { renderEmail: render } = await import('./messages');
    const r = render('receipt_sent', 'business', facts(), { subject: 'x {reference}', intro: 'Money received!' })!;
    expect(r.html).toContain('A receipt is not proof the money arrived');
    const c = render('order_started', 'customer', facts(), { intro: 'Pay us at 0123456789' })!;
    expect(c.html).toContain('Pay only to the account shown on your order page');
  });

  it('flags placeholders the sender does not fill', async () => {
    const { unknownPlaceholders } = await import('./messages');
    expect(unknownPlaceholders('Hi {customer}, from {business}')).toEqual([]);
    expect(unknownPlaceholders('Call {phone} or {}')).toEqual(['{phone}', '{}']);
  });

  it('the editable list is exactly the emails that exist', async () => {
    const { EDITABLE_EMAILS: keys, renderEmail: render } = await import('./messages');
    for (const k of keys) {
      const [aud, kind] = k.split(':') as ['business' | 'customer', never];
      expect(render(kind, aud, facts())).not.toBeNull();
    }
  });

  it('the sender applies an edit read from pay_message_templates', async () => {
    const { db, tables } = fakeDb([row({ kind: 'payment_verified' })]);
    tables.pay_message_templates = [{ kind: 'payment_verified', audience: 'customer', subject: 'Confirmed {reference}', intro: null, enabled: true }];
    // The fake's select().eq() is awaited directly for this read.
    const orig = db.from.bind(db);
    db.from = ((t: string) => t === 'pay_message_templates'
      ? { select: () => ({ eq: async () => ({ data: tables.pay_message_templates, error: null }) }) }
      : orig(t)) as typeof db.from;
    const sendEmail = vi.fn().mockResolvedValue({ ok: true, id: 're_1' });
    await outbox.drainPayNotifications(db, { sendEmail });
    expect(sendEmail.mock.calls[0][0].subject).toBe('Confirmed NOP-ABCDE-FGHJK');
  });
});
