import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Premium refinement 10.3, 2026-12-07.
 *
 * Eighteen error messages in 14 files told business owners, and on the booking, cart,
 * enquiry and review forms even CUSTOMERS, to "run
 * scripts/sql/apply_all_migrations.sql in the Supabase SQL editor". That is an
 * instruction for us, not for them. Technical detail belongs in the console;
 * the screen gets a plain sentence. Admin screens may still say it.
 */
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsxFiles(p);
    return p.endsWith('.tsx') && !p.includes('.test.') ? [p] : [];
  });
}

describe('user-facing copy carries no developer instructions', () => {
  it('only admin screens mention the migration script', () => {
    const root = join(process.cwd(), 'src');
    const offenders = tsxFiles(root)
      .filter((p) => !/admin/i.test(relative(root, p)))
      .filter((p) => /apply_all_migrations|Supabase SQL editor/.test(readFileSync(p, 'utf8')));
    expect(offenders.map((p) => relative(root, p))).toEqual([]);
  });
});
