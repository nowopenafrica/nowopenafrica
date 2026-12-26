import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignDocument, DesignObject, GroupObject } from '../lib/studio/designDocument';

/*
 * The whole editor page against a stand-in for the database: what is saved
 * must come back as the same separate objects, and work done while a save is
 * on its way must not be called saved.
 */
type Row = { id: string; kind: string; document: DesignDocument; version: number; title: string; updated_at: string };
const db = vi.hoisted(() => ({ rows: [] as unknown[], inserts: 0, saves: [] as { p_expected_version: number }[], hold: null as Promise<void> | null }));
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

vi.mock('../contexts/AuthContext', () => { const user = { id: 'u1', email: 'a@example.com' }; return { useAuth: () => ({ user, loading: false, profile: null }) }; });
vi.mock('../components/credits/CreditBalanceChip', () => ({ default: () => null }));
vi.mock('../components/templates/TemplateLibraryPanel', () => ({ default: () => null }));
vi.mock('../lib/supabase', () => {
  const rows = () => db.rows as Row[];
  const query = (table: string) => {
    let id: string | null = null;
    let row: Row | null = null;
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q, is: () => q, in: () => q, neq: () => q, not: () => q,
      eq: (k: string, v: string) => { if (k === 'id') id = v; return q; },
      insert: (r: { document: DesignDocument; title: string }) => { db.inserts += 1; row = { id: 'proj-1', kind: 'design', document: copy(r.document), version: 1, title: r.title, updated_at: new Date().toISOString() }; rows().push(row); return q; },
      single: async () => { await db.hold; return { data: row, error: null }; },
      maybeSingle: async () => ({ data: table === 'design_projects' ? copy(rows().find((r) => r.id === id) ?? null) : null, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0 }).then(ok),
    };
    return q;
  };
  return { supabase: {
    from: query,
    rpc: async (name: string, a: { p_id: string; p_document: DesignDocument; p_expected_version: number }) => {
      if (name !== 'save_design_project') return { data: null, error: null };
      const sent = copy(a.p_document);
      db.saves.push(a);
      await db.hold;
      const r = rows().find((x) => x.id === a.p_id)!;
      if (r.version !== a.p_expected_version) return { data: null, error: null };
      r.document = sent; r.version += 1;
      return { data: r.version, error: null };
    },
    storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: `https://files.test/${p}` } }), list: async () => ({ data: [], error: null }) }) },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) }), removeChannel: () => {},
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  } };
});

import StudioEditor from '../pages/StudioEditor';

const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}><Routes><Route path="/media/studio" element={<StudioEditor />} /><Route path="/media/studio/:id" element={<StudioEditor />} /></Routes></MemoryRouter>,
);
const press = (key: string, more: KeyboardEventInit = {}) => fireEvent.keyDown(document.body, { key, ...more });
const saved = () => (db.rows[0] as Row).document;
const objects = () => saved().pages[0].objects;
const state = () => screen.getByTestId('save-state').textContent;
const panel = async (name: string) => { const nav = await screen.findByRole('navigation', { name: 'Tools' }); fireEvent.click(within(nav).getByRole('button', { name })); };

beforeEach(() => {
  db.rows = []; db.inserts = 0; db.saves = []; db.hold = null;
  localStorage.clear();
  vi.stubGlobal('innerWidth', 1440);
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('design studio: save and reopen', () => {
  it('brings back every object, group, lock and gradient as its own editable thing', async () => {
    const first = open('/media/studio?w=1080&h=1350');
    await panel('Text');
    fireEvent.click(await screen.findByText('SALE'));
    await panel('Elements');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Add Circle' }))[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Star' })[0]);
    press('a', { ctrlKey: true });
    press('g', { ctrlKey: true });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Rectangle' })[0]);
    press('l', { ctrlKey: true, shiftKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state()).toMatch(/saved/i));
    expect(db.inserts).toBe(1);

    const before = copy(objects());
    const group = before.find((o): o is GroupObject => o.type === 'group')!;
    expect(before.filter((o) => o.parentId === group.id)).toHaveLength(3);
    expect(before.find((o) => o.name === 'Rectangle')?.locked).toBe(true);
    expect((before.find((o) => o.type === 'text') as DesignObject & { gradient?: string }).gradient).toContain('linear-gradient');
    first.unmount();

    open('/media/studio/proj-1');
    const layers = await screen.findByTestId('layers');
    await waitFor(() => expect(layers.querySelectorAll('[data-layer]')).toHaveLength(before.length));
    /* One thing inside the reopened group can still be changed alone. */
    fireEvent.click(within(layers).getByRole('button', { name: /^Star/ }));
    press('ArrowRight', { shiftKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect((db.rows[0] as Row).version).toBe(2));
    const after = objects();
    for (const o of before.filter((x) => x.type !== 'group' && x.name !== 'Star')) expect(after.find((x) => x.id === o.id)).toEqual(o);
    const star = (list: DesignObject[]) => list.find((o) => o.name === 'Star')!;
    expect(star(after).x).toBeCloseTo(star(before).x + 10 / 1080, 6);
    expect(db.inserts).toBe(1);
  }, 30_000);

  it('does not say saved when something changed on the way, and never saves twice at once', async () => {
    open('/media/studio?w=1080&h=1080');
    await panel('Elements');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Add Circle' }))[0]);
    let let_go = () => {};
    db.hold = new Promise<void>((r) => { let_go = r; });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Star' })[0]);
    press('s', { ctrlKey: true });
    await act(async () => { let_go(); db.hold = null; });
    await waitFor(() => expect(db.saves).toHaveLength(1));
    await waitFor(() => expect(state()).toMatch(/saved/i));
    /* The second save waited, then went out with the version the first one made. */
    expect(db.inserts).toBe(1);
    expect(db.saves[0].p_expected_version).toBe(1);
    expect(objects().map((o) => o.name)).toEqual(['Circle', 'Star']);
  }, 30_000);
});
