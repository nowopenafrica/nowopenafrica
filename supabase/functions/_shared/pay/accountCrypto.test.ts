import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { AccountKeyMissing, decryptAccount, encryptAccount, keyUsable } from './accountCrypto';

const KEY = 'k'.repeat(40);
const BIZ_A = '11111111-1111-4111-8111-111111111111';
const BIZ_B = '22222222-2222-4222-8222-222222222222';

describe('accountCrypto', () => {
  it('round-trips an account number for the same business', async () => {
    const ct = await encryptAccount('0123456789', BIZ_A, KEY);
    expect(ct.startsWith('v1:')).toBe(true);
    expect(ct).not.toContain('0123456789');
    expect(await decryptAccount(ct, BIZ_A, KEY)).toBe('0123456789');
  });

  it('uses a fresh IV every time', async () => {
    const a = await encryptAccount('0123456789', BIZ_A, KEY);
    const b = await encryptAccount('0123456789', BIZ_A, KEY);
    expect(a).not.toBe(b);
  });

  it('a ciphertext moved to another business does not decrypt', async () => {
    const ct = await encryptAccount('0123456789', BIZ_A, KEY);
    await expect(decryptAccount(ct, BIZ_B, KEY)).rejects.toThrow(/another business/);
  });

  it('a different key does not decrypt', async () => {
    const ct = await encryptAccount('0123456789', BIZ_A, KEY);
    await expect(decryptAccount(ct, BIZ_A, 'z'.repeat(40))).rejects.toThrow();
  });

  it('fails closed with no key or a short one', async () => {
    expect(keyUsable(undefined)).toBe(false);
    expect(keyUsable('short')).toBe(false);
    await expect(encryptAccount('0123456789', BIZ_A, undefined)).rejects.toBeInstanceOf(AccountKeyMissing);
    await expect(encryptAccount('0123456789', BIZ_A, 'short')).rejects.toBeInstanceOf(AccountKeyMissing);
  });

  it('refuses plaintext and malformed envelopes on read', async () => {
    await expect(decryptAccount('0123456789', BIZ_A, KEY)).rejects.toThrow(/malformed/);
    await expect(decryptAccount('v2:a:b', BIZ_A, KEY)).rejects.toThrow(/malformed/);
  });

  it('what it writes passes the database CHECK, and a plain number does not', async () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261219010000_nowopen_pay_methods.sql'), 'utf8');
    const m = /account_ct ~ '([^']+)'/.exec(sql);
    expect(m).not.toBeNull();
    const check = new RegExp(m![1]);
    expect(check.test(await encryptAccount('0123456789', BIZ_A, KEY))).toBe(true);
    expect(check.test('0123456789')).toBe(false);
  });
});
