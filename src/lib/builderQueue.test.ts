import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));
import { matchFolders, safeTogether, type QueueRow } from './builderQueue';
import type { BuilderItem, BuilderSource } from './businessBuilder';

const row = (name: string, id = name) => ({ session_id: id, name }) as QueueRow;
const file = (path: string) => ({ name: path.split('/').pop()!, webkitRelativePath: path });

describe('matchFolders', () => {
  const rows = [row('Mama Put & Sons'), row('Café Zara'), row('Twin Shop', 't1'), row('Twin Shop', 't2')];
  it('gives files to the business the folder is named after, at any depth', () => {
    const r = matchFolders([file('Batch/mama put and sons/menu.pdf'), file('Batch/Mama Put & Sons/photos/a.jpg'), file('Cafe Zara/b.jpg')], rows);
    expect(r.matched.map((m) => [m.row.name, m.files.length])).toEqual([['Mama Put & Sons', 2], ['Café Zara', 1]]);
    expect(r.unmatched).toEqual([]);
  });
  it('never guesses: near names, shared names and two names in one path are left out', () => {
    const r = matchFolders([file('Batch/Mama Put/a.jpg'), file('Batch/Twin Shop/b.jpg'), file('Cafe Zara/Mama Put & Sons/c.jpg'), file('Batch/loose.jpg')], rows);
    expect(r.matched).toEqual([]);
    expect(r.unmatched).toEqual(['Mama Put', 'Twin Shop', 'Mama Put & Sons', 'Batch']);
  });
  it('ignores the hidden files computers leave in folders', () => {
    expect(matchFolders([file('X/.DS_Store'), file('X/Thumbs.db')], rows)).toEqual({ matched: [], unmatched: [] });
  });
});

describe('safeTogether', () => {
  const src = (id: string, namesBusiness: boolean | null) => ({ id, reading: { namesBusiness } }) as BuilderSource;
  const item = (p: Partial<BuilderItem>) => ({ kind: 'field', field: 'phone', value: { value: '1' }, origin: 'found', status: 'pending', typed: false, edited: false, needs_choice: false, note: '', source_ids: ['a'], ...p }) as BuilderItem;
  it('takes only plain facts from material about this business', () => {
    expect(safeTogether(item({}), [src('a', true)])).toBe(true);
    expect(safeTogether(item({}), [src('a', false)])).toBe(false);
    expect(safeTogether(item({ source_ids: ['a', 'b'] }), [src('a', true), src('b', false)])).toBe(false);
    expect(safeTogether(item({ source_ids: [] }), [])).toBe(false);
    for (const p of [{ origin: 'written' }, { needs_choice: true }, { note: 'Check this' }, { edited: true }, { typed: true }, { status: 'approved' }, { value: { name: 'x', description_written: true } }] as Partial<BuilderItem>[]) {
      expect(safeTogether(item(p), [src('a', true)])).toBe(false);
    }
  });
});
