import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * Launch-day bug: the site's Supabase client sent `x-application-name` on
 * every call (it no longer does; tabs opened earlier still do), remove-background did not allow it, and the browser blocked the
 * request before it arrived, so the Studio said removal was switched off.
 * curl never sends that header, so only the browser saw it.
 */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('remove-background CORS', () => {
  it('allows every header the site client sends', () => {
    const client = read('../supabase.ts');
    const sent = [...client.matchAll(/'(x-[a-z0-9-]+)'\s*:/gi)].map((m) => m[1].toLowerCase());
    const fn = read('../../../supabase/functions/remove-background/index.ts');
    const allowed = (fn.match(/"Access-Control-Allow-Headers":\s*"([^"]+)"/)?.[1] ?? '')
      .split(',').map((h) => h.trim().toLowerCase());
    for (const h of [...sent, 'x-application-name', 'authorization', 'apikey', 'content-type', 'x-client-info']) {
      expect(allowed, `${h} must be allowed`).toContain(h);
    }
  });
});
