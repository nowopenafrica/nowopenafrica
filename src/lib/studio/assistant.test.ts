import { describe, expect, it } from 'vitest';
import { freshCopies, placeCopies, takeCopy } from './copyObjects';
import type { DesignDocument, DesignObject, DesignPage, ShapeObject, TextObject } from './designDocument';
import { COMMANDS, commandFor, contrast, readable, suggest } from './assistant';
import { groupObjects, syncGroups } from './groups';
import { keepVersion, listVersions, adoptVersions } from './designVersions';
import { pageToSvg, svgBlockers } from './exportSvg';
import { duplicatePage } from './pages';
import { pictureFx, isNeutralAdjustments, maskCss, readMask } from './appearance';

const b = { rotation: 0, opacity: 1, visible: true, locked: false };
const text = (id: string, y: number, size: number, extra: Partial<TextObject> = {}) => ({ ...b, id, type: 'text', name: id, text: id, x: 0.2, y, w: 0.5, h: 0.1, size, z: 5, ...extra }) as TextObject;
const box = (id: string, x: number, y: number, extra: Partial<ShapeObject> = {}) => ({ ...b, id, type: 'shape', shape: 'rect', name: id, x, y, w: 0.3, h: 0.1, fill: '#222222', z: 1, ...extra }) as ShapeObject;
const page: DesignPage = {
  id: 'p', name: 'P', width: 1080, height: 1350, background: '#ffffff',
  objects: [box('button', 0.2, 0.6, { w: 0.5 }), text('Head', 0.1, 0.09), text('Sub', 0.3, 0.04, { colour: '#eeeeee' }), text('Call', 0.6, 0.03, { colour: '#ffffff' }), box('kept', 0.9, 0.9, { locked: true })],
};
const get = (p: DesignPage, id: string) => p.objects.find((o) => o.id === id) as DesignObject & { colour?: string; size?: number };

describe('assistant', () => {
  it('every command keeps every object, leaves locked ones alone, and does not touch the original', () => {
    const before = JSON.stringify(page);
    for (const c of COMMANDS) for (const s of suggest(page, c.key)) {
      expect(s.page.objects.map((o) => o.id), c.key).toEqual(page.objects.map((o) => o.id));
      expect(get(s.page, 'kept')).toEqual(get(page, 'kept'));
    }
    expect(JSON.stringify(page)).toBe(before);
  });
  it('makes the headline bigger without covering the line above or the words below', () => {
    const p: DesignPage = { ...page, objects: [text('Top', 0.04, 0.05), text('SALE', 0.16, 0.2, { h: 0.2 }), text('Under', 0.4, 0.05), text('Foot', 0.88, 0.05)] };
    const s = suggest(p, 'headline')[0].page;
    const [top, sale, under] = ['Top', 'SALE', 'Under'].map((i) => get(s, i));
    expect(sale.size!).toBeGreaterThan(0.2);
    expect(sale.y).toBeGreaterThanOrEqual(top.y + top.h - 1e-9);
    expect(sale.y + sale.h).toBeLessThanOrEqual(under.y + 1e-9);
  });
  it('recolours only what cannot be read', () => {
    const r = readable(page);
    expect(contrast(get(r, 'Sub').colour!, '#ffffff')).toBeGreaterThan(4.5);
    expect(get(r, 'Call').colour).toBe('#ffffff');
    expect(suggest(r, 'contrast')).toEqual([]);
  });
  it('keeps a button under its words in every layout, inside the page', () => {
    const all = suggest(page, 'layouts');
    expect(all).toHaveLength(3);
    for (const { page: p, title } of all) {
      const [t, s] = [get(p, 'Call'), get(p, 'button')];
      expect(t.x - s.x, title).toBeCloseTo(0, 6);
      expect(t.y - s.y, title).toBeCloseTo(0, 6);
      for (const o of p.objects) { expect(o.y, title).toBeGreaterThanOrEqual(0); expect(o.y + o.h, title).toBeLessThanOrEqual(1.0001); }
    }
  });
  it('understands the sentences people type', () => {
    expect(commandFor('Make this design more premium')).toBe('premium');
    expect(commandFor('Create a more balanced layout')).toBe('balance');
    expect(commandFor('Make the headline more prominent')).toBe('headline');
    expect(commandFor('Add a luxury background')).toBe('luxury');
    expect(commandFor('Generate three alternative compositions')).toBe('layouts');
    expect(commandFor('Align all the elements')).toBe('align');
    expect(commandFor('make the text red')).toBeNull();
  });
});

describe('copies', () => {
  const grouped = syncGroups(groupObjects(page, ['Head', 'Sub'], 'Words'));
  const gid = grouped.objects.find((o) => o.type === 'group')!.id;
  it('a copied group still holds its own members', () => {
    const { page: p, ids } = placeCopies(grouped, takeCopy(grouped, [gid]), { x: 0.05, y: 0 });
    const copy = p.objects.find((o) => o.type === 'group' && o.id !== gid)!;
    expect(ids).toHaveLength(2);
    expect(p.objects.filter((o) => o.parentId === copy.id).map((o) => o.id).sort()).toEqual([...ids].sort());
    expect(syncGroups(p).objects).toHaveLength(9);
  });
  it('a duplicated page keeps its groups', () => {
    const doc = duplicatePage({ schemaVersion: 2, title: 'T', pages: [grouped] } as DesignDocument, 0);
    expect(syncGroups(doc.pages[1]).objects.filter((o) => o.type === 'group')).toHaveLength(1);
    expect(new Set([...doc.pages[0].objects, ...doc.pages[1].objects].map((o) => o.id)).size).toBe(12);
  });
  it('gives every copy a new id', () => expect(freshCopies(page.objects).objects.some((o) => get(page, o.id))).toBe(false));
});

describe('versions', () => {
  const doc = (title: string) => ({ schemaVersion: 2, title, pages: [page] }) as DesignDocument;
  it('keeps each different one, skips repeats, and follows a first save', async () => {
    expect(await keepVersion('new', doc('A'), 'one', 1)).toBe(true);
    expect(await keepVersion('new', doc('A'), 'same', 2)).toBe(false);
    expect(await keepVersion('new', doc('B'), 'two', 3)).toBe(true);
    await adoptVersions('new', 'saved');
    expect((await listVersions('saved')).map((v) => v.doc.title)).toEqual(['B', 'A']);
    expect(await listVersions('new')).toEqual([]);
  });
});

describe('svg export', () => {
  it('writes words as words and parses back', () => {
    const svg = pageToSvg({ ...page, objects: [...page.objects, text('A & <b>', 0.8, 0.05)] }, (id) => [{ text: id, x: 10, y: 20 }], () => undefined, '#000000');
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect([...doc.querySelectorAll('text')].map((t) => t.textContent)).toContain('A & <b>');
    expect(doc.querySelectorAll('rect')).toHaveLength(3);
  });
  it('says what it cannot carry', () => {
    expect(svgBlockers(page)).toEqual([]);
    expect(svgBlockers({ ...page, objects: [{ ...page.objects[0], shadow: { x: 0, y: 0, blur: 0, colour: '#000000', opacity: 1 } } as DesignObject] })).toEqual(['shadows']);
  });
});

describe('picture effects', () => {
  it('does nothing at rest and something for each control', () => {
    expect(pictureFx({ brightness: 1.2 })).toBeNull();
    for (const k of ['exposure', 'temperature', 'tint', 'highlights', 'shadows', 'sharpen']) { expect(pictureFx({ [k]: 0.5 }), k).not.toBeNull(); expect(isNeutralAdjustments({ [k]: 0.5 })).toBe(false); }
    expect(isNeutralAdjustments({ vignette: 0.3 })).toBe(false);
  });
  it('draws moved, inverted and custom masks as pictures, and refuses unsafe paths', () => {
    expect(maskCss({ shape: 'star' }).clipPath).toBeTruthy();
    expect(maskCss({ shape: 'star', invert: true }).maskImage).toContain('data:image/svg+xml');
    expect(maskCss({ shape: 'custom', d: 'M0 0L100 0L50 100Z' }).maskImage).toContain('data:');
    expect(readMask({ shape: 'custom', d: '"/><script>' }).shape).toBe('none');
  });
});
