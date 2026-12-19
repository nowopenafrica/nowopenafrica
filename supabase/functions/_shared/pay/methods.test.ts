import { describe, it, expect } from 'vitest';
import {
  PAY_COUNTRIES, accountDigits, currenciesFor, describeMethod, maskAccount, recentlyChanged, safeHttpsUrl,
  validateMethod, type MethodInput,
} from './methods';

const bank = (over: Partial<MethodInput> = {}): MethodInput => ({
  kind: 'bank_transfer', country: 'NG', currency: 'NGN', bank_name: 'Zenith Bank',
  account_name: 'Ada Stores Ltd', account_number: '0123456789', ...over,
});

describe('validateMethod — bank transfer', () => {
  it('accepts a Nigerian NUBAN and keeps only digits', () => {
    const r = validateMethod(bank({ account_number: '0123 456-789' }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.account_number).toBe('0123456789');
      expect(r.value.details).toEqual({ bank_name: 'Zenith Bank', account_name: 'Ada Stores Ltd' });
    }
  });

  it('refuses a Nigerian number that is not 10 digits', () => {
    const r = validateMethod(bank({ account_number: '123456789' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.account_number).toMatch(/10 digits/);
  });

  it('refuses letters in an account number', () => {
    const r = validateMethod(bank({ account_number: '01234abc89' }));
    expect(!r.ok && r.errors.account_number).toBe('Use digits only.');
  });

  it('requires a number when adding, not when editing a stored one', () => {
    expect(validateMethod(bank({ account_number: '' })).ok).toBe(false);
    const edit = validateMethod(bank({ account_number: '' }), true);
    expect(edit.ok).toBe(true);
    if (edit.ok) expect(edit.value.account_number).toBeNull();
  });

  it('allows 6 to 20 digits where the country fixes no length', () => {
    expect(validateMethod(bank({ country: 'KE', currency: 'KES', account_number: '123456' })).ok).toBe(true);
    expect(validateMethod(bank({ country: 'KE', currency: 'KES', account_number: '12345' })).ok).toBe(false);
  });

  it('requires bank and account name', () => {
    const r = validateMethod(bank({ bank_name: ' ', account_name: 'A' }));
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(['account_name', 'bank_name']);
  });

  it('only allows the local currency or USD', () => {
    expect(validateMethod(bank({ currency: 'USD' })).ok).toBe(true);
    const r = validateMethod(bank({ currency: 'GHS' }));
    expect(!r.ok && r.errors.currency).toMatch(/NGN or USD/);
  });

  it('refuses an unknown account type and drops stray fields', () => {
    expect(validateMethod(bank({ account_type: 'offshore' })).ok).toBe(false);
    const r = validateMethod({ ...bank(), url: 'https://evil.example', provider: 'X' } as MethodInput);
    expect(r.ok && r.value.details).toEqual({ bank_name: 'Zenith Bank', account_name: 'Ada Stores Ltd' });
  });

  it('strips control characters from text', () => {
    const r = validateMethod(bank({ account_name: 'Ada\u0000 Stores\n Ltd' }));
    expect(r.ok && r.value.details.account_name).toBe('Ada Stores Ltd');
  });
});

describe('validateMethod — other kinds', () => {
  it('mobile money needs a provider and a 7–15 digit wallet', () => {
    const ok = validateMethod({ kind: 'mobile_money', country: 'GH', currency: 'GHS', provider: 'MTN Mobile Money', account_name: 'Kofi A', account_number: '0241234567' });
    expect(ok.ok).toBe(true);
    const bad = validateMethod({ kind: 'mobile_money', country: 'GH', currency: 'GHS', account_name: 'Kofi A', account_number: '123' });
    expect(!bad.ok && Object.keys(bad.errors).sort()).toEqual(['account_number', 'provider']);
  });

  it('pay on delivery carries no account', () => {
    const r = validateMethod({ kind: 'pay_on_delivery', country: 'NG', currency: 'NGN', account_number: '0123456789', instructions: 'Cash to rider' });
    expect(r.ok && r.value.account_number).toBeNull();
    expect(r.ok && r.value.details).toEqual({});
  });

  it('external links must be https', () => {
    expect(validateMethod({ kind: 'external_link', country: 'NG', currency: 'NGN', url: 'https://paystack.com/pay/ada' }).ok).toBe(true);
    for (const url of ['http://paystack.com/pay/ada', 'javascript:alert(1)', 'https://user:pw@x.com', 'https://localhost']) {
      expect(validateMethod({ kind: 'external_link', country: 'NG', currency: 'NGN', url }).ok).toBe(false);
    }
  });

  it('refuses an unknown kind and country', () => {
    const r = validateMethod({ kind: 'crypto', country: 'XX', currency: 'BTC' });
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(['country', 'kind']);
  });

  it('a default must also be enabled is left to the server, but is_default is only true when asked', () => {
    const r = validateMethod(bank({ is_default: undefined }));
    expect(r.ok && r.value.is_default).toBe(false);
  });
});

describe('helpers', () => {
  it('every country lists its own currency first', () => {
    for (const c of PAY_COUNTRIES) expect(currenciesFor(c.code)).toEqual([c.currency, 'USD']);
  });

  it('masks and describes without the full number', () => {
    expect(maskAccount('6789')).toBe('•••• 6789');
    const d = describeMethod({ kind: 'bank_transfer', label: 'Main', details: { bank_name: 'GTBank' }, account_last4: '6789' });
    expect(d).toBe('Main · GTBank · •••• 6789');
    expect(describeMethod({ kind: 'external_link', details: { url: 'https://paystack.com/pay/x' } })).toBe('paystack.com');
  });

  it('accountDigits keeps what people type minus spaces and dashes', () => {
    expect(accountDigits(' 012-345 6789 ')).toBe('0123456789');
    expect(accountDigits(42)).toBeNull();
  });

  it('safeHttpsUrl normalises and refuses non-https', () => {
    expect(safeHttpsUrl('https://flutterwave.com/pay/abc')).toBe('https://flutterwave.com/pay/abc');
    expect(safeHttpsUrl('ftp://x.com')).toBeNull();
  });

  it('recentlyChanged is true for 48 hours only', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    expect(recentlyChanged('2026-12-18T12:00:01Z', now)).toBe(true);
    expect(recentlyChanged('2026-12-17T11:59:59Z', now)).toBe(false);
    expect(recentlyChanged('not a date', now)).toBe(false);
  });
});
