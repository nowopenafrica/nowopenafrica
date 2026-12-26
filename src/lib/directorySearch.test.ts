import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ calls: [] as [string, unknown[]][], rows: [] as unknown[], error: null as unknown }));
vi.mock('./supabase', () => ({
  supabase: {
    from: () => {
      const q: any = new Proxy({}, {
        get: (_t, name: string) => name === 'then'
          ? (ok: (v: unknown) => void) => ok({ data: h.rows, error: h.error })
          : (...args: unknown[]) => { h.calls.push([name, args]); return q; },
      });
      return q;
    },
  },
}));

import { DIRECTORY_CARD_COLUMNS, askKey, firstAnswer, likePattern } from './directorySearch';
import { PUBLIC_DIRECTORY_COLUMNS, SERVER_ROW_CAP } from './fetchAllBusinesses';

const args = (name: string) => h.calls.filter(([n]) => n === name).map(([, a]) => a);
beforeEach(() => { h.calls.length = 0; h.rows = []; h.error = null; });

describe('the first answer on the directory', () => {
  it('asks only for rows the public may see', async () => {
    for (const ask of [{ search: 'hotel', location: 'Accra, Ghana', category: '' }, { search: '', location: '', category: '' }]) {
      h.calls.length = 0;
      await firstAnswer(ask);
      const reads = args('select').length;
      expect(args('eq').filter(([c, v]) => c === 'is_listable' && v === true)).toHaveLength(reads);
      expect(args('eq').filter(([c, v]) => c === 'profile_state' && v === 'published')).toHaveLength(reads);
    }
  });

  it('searches name, description, category and secondary categories, by city', async () => {
    await firstAnswer({ search: 'Hotel', location: 'Accra, Ghana', category: '' });
    expect(args('ilike')).toEqual([['location', '%accra%']]);
    const or = String(args('or')[0][0]);
    expect(or).toContain('name.ilike."%hotel%"');
    expect(or).toContain('description.ilike."%hotel%"');
    expect(or).toContain('category.ilike."%hotel%"');
    expect(or).toContain('secondary_categories.ov.{"Hotel & Lodging"');
  });

  it('cannot be talked into another filter by what somebody types', () => {
    expect(likePattern('a",is_listable.eq.false)')).toBe('%a__is_listable_eq_false_%');
    expect(likePattern('100%')).toBe('%100_%');
    expect(likePattern('Café')).toBe('%caf_%');
  });

  it('says when the server cut the answer short, and nothing when it failed', async () => {
    h.rows = Array.from({ length: SERVER_ROW_CAP }, (_, i) => ({ id: String(i) }));
    expect((await firstAnswer({ search: 'hotel', location: '', category: '' }))?.capped).toBe(true);
    h.error = { message: 'down' };
    expect(await firstAnswer({ search: 'hotel', location: '', category: '' })).toBeNull();
  });

  it('treats the same question typed differently as the same question', () => {
    expect(askKey({ search: ' Hotel', location: 'Accra, Ghana', category: '' }))
      .toBe(askKey({ search: 'hotel', location: 'accra', category: '' }));
  });

  it('reads only columns the public directory already exposes', () => {
    for (const c of DIRECTORY_CARD_COLUMNS) expect(PUBLIC_DIRECTORY_COLUMNS).toContain(c);
  });

  it('carries every field the directory page reads off a listing', () => {
    const page = readFileSync('src/pages/Businesses.tsx', 'utf8') + readFileSync('src/components/directory/DirectoryCard.tsx', 'utf8');
    const read = [...page.matchAll(/\b(?:business|b)\.([a-z_0-9]+)\b/g)].map((m) => m[1]);
    const known = read.filter((f) => (PUBLIC_DIRECTORY_COLUMNS as readonly string[]).includes(f));
    expect(known.length).toBeGreaterThan(5);
    for (const f of known) expect(DIRECTORY_CARD_COLUMNS, f).toContain(f);
  });
});
