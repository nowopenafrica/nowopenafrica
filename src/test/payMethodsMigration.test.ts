import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { PAY_KINDS } from '../../supabase/functions/_shared/pay/methods';

/**
 * Structural guards on the NowOpen Pay settings migration. It is applied to
 * production by hand, so its safety is its shape: browsers can read but never
 * write, account numbers cannot be stored in the clear, history is append-only.
 */

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261219010000_nowopen_pay_methods.sql'), 'utf8');
// Line comments only in this file; strip them so prose cannot satisfy or trip an assertion.
const code = sql.replace(/--[^\n]*/g, '');

describe('NowOpen Pay settings migration', () => {
  it('uses no block comments (they nest in Postgres)', () => {
    expect(sql).not.toMatch(/\/\*/);
  });

  it('enables RLS on both tables', () => {
    expect(code).toMatch(/ALTER TABLE public\.pay_methods ENABLE ROW LEVEL SECURITY/);
    expect(code).toMatch(/ALTER TABLE public\.pay_settings_events ENABLE ROW LEVEL SECURITY/);
  });

  it('grants browsers no write path: no write policies, write grants revoked', () => {
    const policies = code.match(/CREATE POLICY[\s\S]*?;/g) ?? [];
    expect(policies.length).toBe(2);
    for (const p of policies) {
      expect(p).toMatch(/FOR SELECT TO authenticated/);
      expect(p).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/);
    }
    expect(code).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.pay_methods FROM anon, authenticated/);
    expect(code).toMatch(/REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.pay_settings_events FROM anon, authenticated/);
    expect(code).toMatch(/REVOKE ALL ON public\.pay_methods FROM anon/);
  });

  it('reads are limited to owner, manager, finance and admin via has_business_role', () => {
    const policies = code.match(/CREATE POLICY[\s\S]*?;/g) ?? [];
    for (const p of policies) expect(p).toMatch(/has_business_role\(business_id, ARRAY\['manager', 'finance'\]\)/);
  });

  it('stores account numbers only as an envelope, and requires one exactly for account kinds', () => {
    expect(code).toMatch(/account_ct\s+text CHECK \(account_ct IS NULL OR account_ct ~ '\^v1:/);
    expect(code).toMatch(/\(kind IN \('bank_transfer', 'mobile_money'\)\) = \(account_ct IS NOT NULL AND account_last4 IS NOT NULL\)/);
    expect(code).toMatch(/account_last4\s+text CHECK \(account_last4 IS NULL OR account_last4 ~ '\^\[0-9\]\{2,4\}\$'\)/);
  });

  it('allows exactly the kinds the app knows', () => {
    const m = /kind\s+text NOT NULL CHECK \(kind IN \(([^)]+)\)\)/.exec(code);
    expect(m).not.toBeNull();
    const kinds = m![1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(kinds).toEqual([...PAY_KINDS]);
  });

  it('keeps one default per business and currency', () => {
    expect(code).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS pay_methods_one_default ON public\.pay_methods \(business_id, currency\)\s+WHERE is_default AND archived_at IS NULL/);
  });

  it('logs every write from a trigger and makes the log append-only', () => {
    expect(code).toMatch(/CREATE TRIGGER pay_methods_log AFTER INSERT OR UPDATE ON public\.pay_methods/);
    expect(code).toMatch(/CREATE TRIGGER pay_settings_events_immutable BEFORE UPDATE OR DELETE ON public\.pay_settings_events/);
    expect(code).toMatch(/CREATE TRIGGER pay_methods_no_delete BEFORE DELETE ON public\.pay_methods/);
  });

  it('never copies the ciphertext into the history', () => {
    const log = /CREATE OR REPLACE FUNCTION public\.pay_methods_log\(\)[\s\S]*?\$\$;/.exec(code)?.[0] ?? '';
    expect(log).not.toBe('');
    expect(log).not.toMatch(/account_ct/);
  });

  it('pins search_path on every function', () => {
    const fns = code.match(/CREATE OR REPLACE FUNCTION[\s\S]*?AS \$\$/g) ?? [];
    expect(fns.length).toBe(4);
    for (const f of fns) expect(f).toMatch(/SET search_path = public/);
  });

  it('is re-runnable', () => {
    for (const t of code.match(/CREATE TABLE [^(]+/g) ?? []) expect(t).toMatch(/IF NOT EXISTS/);
    for (const t of code.match(/CREATE (UNIQUE )?INDEX .+? ON /g) ?? []) expect(t).toMatch(/IF NOT EXISTS/);
    const triggers = (code.match(/CREATE TRIGGER (\w+)/g) ?? []).map((s) => s.split(' ')[2]);
    for (const name of triggers) expect(code).toMatch(new RegExp(`DROP TRIGGER IF EXISTS ${name} `));
    const policies = (code.match(/CREATE POLICY "([^"]+)"/g) ?? []).map((s) => s.slice(14));
    for (const p of policies) expect(code).toContain(`DROP POLICY IF EXISTS ${p}`);
  });
});
