import { describe, expect, it } from 'vitest';
import { formatMinor, parseMajor } from './money';
import { generatePayReference, normalisePayReference, PAY_REFERENCE_PATTERN } from './reference';
import { canMove, CUSTOMER_LABELS, isOpen, NEXT_STATUS, ORDER_STATUSES } from './orderStatus';
import { customerAmount, priceCart, validateCustomer } from './orderInput';

describe('parseMajor', () => {
  it('reads what people type into minor units', () => {
    expect(parseMajor('150,000', 'NGN')).toBe(15_000_000);
    expect(parseMajor('₦ 2,500.5', 'NGN')).toBe(250_050);
    expect(parseMajor('0.01', 'NGN')).toBe(1);
    expect(parseMajor(5000, 'NGN')).toBe(500_000);
    expect(parseMajor('5000', 'UGX')).toBe(5000);
  });
  it('refuses anything that is not one clear positive amount', () => {
    for (const bad of ['', '0', '0.00', '-5', '5-10', '5,000 to 6,000', '1.234', 'abc', '1e5', '5000.5'.repeat(2)]) {
      expect(parseMajor(bad, 'NGN'), bad).toBeNull();
    }
    expect(parseMajor('5000.5', 'UGX')).toBeNull();
    expect(parseMajor('1000000001', 'NGN')).toBeNull();
    expect(parseMajor(null, 'NGN')).toBeNull();
  });
  it('formats with the currency', () => {
    expect(formatMinor(15_000_000, 'NGN')).toMatch(/150,000\.00/);
    expect(formatMinor(5000, 'UGX')).toMatch(/5,000/);
  });
});

describe('pay reference', () => {
  it('is NOP + two crypto groups, never the excluded letters', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const r = generatePayReference();
      expect(r).toMatch(PAY_REFERENCE_PATTERN);
      expect(r.slice(4)).not.toMatch(/[ILOU]/);
      seen.add(r);
    }
    expect(seen.size).toBe(500);
  });
  it('forgives lowercase, missing dashes and look-alikes', () => {
    expect(normalisePayReference('nop7k2qxm9d4t')).toBe('NOP-7K2QX-M9D4T');
    expect(normalisePayReference('N0P-7K2QX-M9D4T')).toBe('NOP-7K2QX-M9D4T');
    expect(normalisePayReference('NOP-OK2QX-M9D4I')).toBe('NOP-0K2QX-M9D41');
    expect(PAY_REFERENCE_PATTERN.test(normalisePayReference('nonsense'))).toBe(false);
  });
});

describe('order status map', () => {
  it('only knows real statuses and every status has customer words', () => {
    for (const [from, tos] of Object.entries(NEXT_STATUS)) {
      expect(ORDER_STATUSES).toContain(from);
      for (const t of tos ?? []) expect(ORDER_STATUSES).toContain(t);
    }
    for (const s of ORDER_STATUSES) expect(CUSTOMER_LABELS[s].title.length).toBeGreaterThan(3);
  });
  it('never lets a finished order reopen, and refunds only after verification', () => {
    expect(canMove('cancelled', 'awaiting_payment')).toBe(false);
    expect(canMove('refunded', 'refund_requested')).toBe(false);
    expect(canMove('awaiting_payment', 'refund_requested')).toBe(false);
    expect(canMove('confirmation_submitted', 'completed')).toBe(false);
    expect(canMove('payment_verified', 'cancelled')).toBe(false);
    expect(canMove('confirmation_submitted', 'payment_verified')).toBe(true);
  });
  it('shows payment details only while the customer still has to pay', () => {
    expect(isOpen('awaiting_payment')).toBe(true);
    expect(isOpen('payment_rejected')).toBe(true);
    for (const s of ['confirmation_submitted', 'payment_verified', 'cancelled', 'completed', 'refunded']) {
      expect(isOpen(s), s).toBe(false);
    }
  });
});

describe('validateCustomer', () => {
  it('needs a name and one way to reach them', () => {
    expect(validateCustomer({ name: 'A' }).ok).toBe(false);
    const none = validateCustomer({ name: 'Ada Obi' });
    expect(none.ok).toBe(false);
    const ok = validateCustomer({ name: '  Ada  Obi ', phone: '+234 803 000 0000' });
    expect(ok).toEqual({ ok: true, value: { name: 'Ada Obi', email: null, phone: '+2348030000000' } });
  });
  it('lowercases email and refuses broken contact details', () => {
    const r = validateCustomer({ name: 'Ada', email: 'Ada@Example.COM' });
    expect(r.ok && r.value.email).toBe('ada@example.com');
    expect(validateCustomer({ name: 'Ada', email: 'not-an-email' }).ok).toBe(false);
    expect(validateCustomer({ name: 'Ada', phone: '12' }).ok).toBe(false);
  });
});

describe('priceCart', () => {
  const rows = {
    products: [
      { id: 'p1', name: 'Jollof', price_minor: 250_000, price_currency: 'NGN' },
      { id: 'p2', name: 'Chapman', price_minor: 150_000, price_currency: 'NGN' },
      { id: 'p3', name: 'Ask us', price_minor: null, price_currency: null },
      { id: 'p4', name: 'Imported', price_minor: 1_000, price_currency: 'USD' },
    ],
    services: [{ id: 's1', name: 'Delivery', price_minor: 100_000, price_currency: 'NGN' }],
  };

  it('prices from the business rows and ignores any price the browser sends', () => {
    const r = priceCart([
      { id: 'p1', type: 'product', quantity: 2, price: 1 } as never,
      { id: 's1', type: 'service', quantity: 1 },
    ], rows);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.amount_minor).toBe(600_000);
    expect(r.value.currency).toBe('NGN');
    expect(r.value.items[0]).toMatchObject({ name: 'Jollof', unit_minor: 250_000, line_minor: 500_000 });
  });
  it('merges repeated lines', () => {
    const r = priceCart([{ id: 'p2', type: 'product', quantity: 1 }, { id: 'p2', type: 'product', quantity: 2 }], rows);
    expect(r.ok && r.value.items).toHaveLength(1);
    expect(r.ok && r.value.amount_minor).toBe(450_000);
  });
  it('refuses what it cannot price honestly', () => {
    expect(priceCart([], rows).ok).toBe(false);
    expect(priceCart([{ id: 'p3', type: 'product', quantity: 1 }], rows).ok).toBe(false);
    expect(priceCart([{ id: 'zz', type: 'product', quantity: 1 }], rows).ok).toBe(false);
    expect(priceCart([{ id: 's1', type: 'product', quantity: 1 }], rows).ok).toBe(false);
    expect(priceCart([{ id: 'p1', type: 'product', quantity: 1 }, { id: 'p4', type: 'product', quantity: 1 }], rows).ok).toBe(false);
    for (const q of [0, -1, 1.5, 100, '2']) {
      expect(priceCart([{ id: 'p1', type: 'product', quantity: q }], rows).ok, String(q)).toBe(false);
    }
    expect(priceCart([{ id: 'p1', type: 'product', quantity: 60 }, { id: 'p1', type: 'product', quantity: 60 }], rows).ok).toBe(false);
    expect(priceCart(Array.from({ length: 21 }, () => ({ id: 'p1', type: 'product', quantity: 1 })), rows).ok).toBe(false);
  });
});

describe('customerAmount', () => {
  it('accepts one positive amount', () => {
    expect(customerAmount('45,000', 'NGN')).toEqual({ ok: true, value: 4_500_000 });
    expect(customerAmount('', 'NGN').ok).toBe(false);
    expect(customerAmount('about 5k', 'NGN').ok).toBe(false);
  });
});

import { isReceiptPathFor, receiptPath, sniffReceipt, takesReceipts, validateReceipt } from './receipts';

describe('receipts', () => {
  const ORDER = '11111111-1111-4111-8111-111111111111';
  const FILE = '22222222-2222-4222-8222-222222222222';

  it('only accepts a path issued for this order', () => {
    const p = receiptPath(ORDER, FILE, 'image/jpeg');
    expect(p).toBe(`${ORDER}/${FILE}.jpg`);
    expect(isReceiptPathFor(p, ORDER)).toBe(true);
    expect(isReceiptPathFor(p, FILE)).toBe(false);
    expect(isReceiptPathFor(`${ORDER}/../x/${FILE}.jpg`, ORDER)).toBe(false);
    expect(isReceiptPathFor(`${ORDER}/${FILE}.exe`, ORDER)).toBe(false);
    expect(isReceiptPathFor(42, ORDER)).toBe(false);
    expect(() => receiptPath(ORDER, FILE, 'text/html')).toThrow();
  });

  it('knows a file by its bytes, not its name', () => {
    expect(sniffReceipt(new TextEncoder().encode('%PDF-1.7'))).toBe('application/pdf');
    expect(sniffReceipt(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffReceipt(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffReceipt(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffReceipt(new TextEncoder().encode('<html><script>'))).toBeNull();
    expect(sniffReceipt(new Uint8Array([]))).toBeNull();
  });

  it('takes receipts only while the business has not decided', () => {
    expect(takesReceipts('awaiting_payment')).toBe(true);
    expect(takesReceipts('payment_rejected')).toBe(true);
    expect(takesReceipts('confirmation_submitted')).toBe(true);
    for (const s of ['payment_verified', 'cancelled', 'completed', 'refunded']) expect(takesReceipts(s), s).toBe(false);
  });

  it('validates what the customer says about the transfer', () => {
    const today = '2026-12-19';
    expect(validateReceipt({ payerName: 'Ada Obi', amount: '45,000', paidOn: '2026-12-19' }, 'NGN', today))
      .toEqual({ ok: true, value: { payer_name: 'Ada Obi', amount_minor: 4_500_000, paid_on: '2026-12-19', note: null } });
    expect(validateReceipt({ payerName: 'Ada Obi', amount: '' }, 'NGN', today).ok).toBe(true);
    expect(validateReceipt({ payerName: 'A' }, 'NGN', today).ok).toBe(false);
    expect(validateReceipt({ payerName: 'Ada', amount: 'lots' }, 'NGN', today).ok).toBe(false);
    expect(validateReceipt({ payerName: 'Ada', paidOn: '2026-12-25' }, 'NGN', today).ok).toBe(false);
    expect(validateReceipt({ payerName: 'Ada', paidOn: '2026-12-20' }, 'NGN', today).ok).toBe(true);
    expect(validateReceipt({ payerName: 'Ada', paidOn: '2026-09-01' }, 'NGN', today).ok).toBe(false);
    expect(validateReceipt({ payerName: 'Ada', paidOn: '19/12/2026' }, 'NGN', today).ok).toBe(false);
  });
});

import { ACTIONS, actionsFor, BUSINESS_ACTIONS, BUSINESS_LABELS } from './manage';

describe('business actions', () => {
  it('every action is a move the status map allows', () => {
    for (const a of BUSINESS_ACTIONS) {
      for (const from of ACTIONS[a].from) expect(canMove(from, ACTIONS[a].to), `${a}: ${from}`).toBe(true);
    }
    for (const s of ORDER_STATUSES) expect(BUSINESS_LABELS[s].title.length).toBeGreaterThan(2);
  });

  it('only finance, managers and the owner confirm or reject money', () => {
    const owner = { owner: true, roles: [] };
    expect(actionsFor('confirmation_submitted', owner)).toEqual(['verify', 'reject', 'cancel']);
    expect(actionsFor('confirmation_submitted', { owner: false, roles: ['finance'] })).toEqual(['verify', 'reject', 'cancel']);
    expect(actionsFor('confirmation_submitted', { owner: false, roles: ['booking_manager'] })).toEqual(['cancel']);
    expect(actionsFor('confirmation_submitted', { owner: false, roles: ['support'] })).toEqual([]);
    expect(actionsFor('confirmation_submitted', { owner: false, roles: [] })).toEqual([]);
  });

  it('a paid order can be fulfilled but not cancelled, and a closed one is done', () => {
    const owner = { owner: true, roles: [] };
    expect(actionsFor('payment_verified', owner)).toEqual(['start', 'complete']);
    expect(actionsFor('processing', owner)).toEqual(['complete']);
    for (const s of ['completed', 'cancelled', 'refunded']) expect(actionsFor(s, owner), s).toEqual([]);
  });

  it('asks for a reason the customer reads, and a check before confirming money', () => {
    expect(ACTIONS.reject.needsNote && ACTIONS.cancel.needsNote).toBe(true);
    expect(ACTIONS.verify.needsCheck).toBe(true);
    expect(BUSINESS_LABELS.confirmation_submitted.title).toMatch(/check your account/);
  });
});
