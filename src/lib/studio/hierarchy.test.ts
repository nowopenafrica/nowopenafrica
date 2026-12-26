import { describe, expect, it } from 'vitest';
import type { DesignObject, DesignPage } from './designDocument';
import { inPaintOrder } from './designDocument';
import { hitTest } from './editorGeometry';
import { expandSelection, groupObjects, syncGroups, ungroup } from './groups';
import { inherited, leavesOf, unitAt, unitsOf } from './hierarchy';
import { moveLayer, moveLayerTo } from './layers';
import { arrangeUnits, alignObjects } from './selection';

const at = (id: string, x: number, z: number): DesignObject => ({
  id, type: 'shape', shape: 'rect', name: id, x, y: 0.1, w: 0.1, h: 0.1, rotation: 0, opacity: 1, visible: true, locked: false, z,
} as DesignObject);
const base: DesignPage = { id: 'p', name: 'P', width: 1000, height: 1000, objects: [at('a', 0, 1), at('b', 0.2, 2), at('c', 0.4, 3), at('d', 0.6, 4)] };
const inner = groupObjects(base, ['a', 'b'], 'Inner');
const innerId = inner.objects.find((o) => o.name === 'Inner')!.id;
const nested = syncGroups(groupObjects(inner, ['a', 'b', 'c'], 'Outer'));
const outerId = nested.objects.find((o) => o.name === 'Outer')!.id;
const drawn = (p: DesignPage) => inPaintOrder(p).filter((o) => o.type !== 'group').map((o) => o.id);
const get = (p: DesignPage, id: string) => p.objects.find((o) => o.id === id)!;

describe('groups inside groups', () => {
  it('nests a whole group as itself', () => {
    expect(get(nested, innerId).parentId).toBe(outerId);
    expect(get(nested, 'c').parentId).toBe(outerId);
    expect(leavesOf(nested, outerId)).toEqual(['a', 'b', 'c']);
    expect(syncGroups(nested)).toBe(nested);
  });
  it('a click takes the outer group, then what is inside it once opened', () => {
    expect(expandSelection(nested, ['a'])).toEqual(['a', 'b', 'c']);
    expect(expandSelection(nested, ['a'], outerId)).toEqual(['a', 'b']);
    expect(expandSelection(nested, ['a'], innerId)).toEqual(['a']);
    expect(unitAt(nested, 'd', innerId)).toBe('d');
  });
  it('names a selection by its biggest whole thing', () => {
    expect(unitsOf(nested, ['a', 'b', 'c', 'd'])).toEqual([outerId, 'd']);
    expect(unitsOf(nested, ['a', 'b'])).toEqual([innerId]);
    expect(unitsOf(nested, ['a'])).toEqual(['a']);
  });
  it('comes apart one level at a time', () => {
    const p = syncGroups(ungroup(nested, outerId));
    expect(get(p, innerId).parentId).toBeNull();
    expect(get(p, 'a').parentId).toBe(innerId);
  });
  it('dissolves upwards when deletions leave one member', () => {
    const p = syncGroups({ ...nested, objects: nested.objects.filter((o) => !['b', 'c'].includes(o.id)) });
    expect(p.objects.map((o) => o.id).sort()).toEqual(['a', 'd']);
    expect(get(p, 'a').parentId).toBeNull();
  });
});

describe('a group acts on what is inside it', () => {
  const set = (patch: Partial<DesignObject>) => ({ ...nested, objects: nested.objects.map((o) => (o.id === outerId ? { ...o, ...patch } as DesignObject : o)) });
  it('hides, locks and fades its members, at any depth', () => {
    const p = inherited(set({ visible: false, locked: true, opacity: 0.5 }));
    expect(get(p, 'a')).toMatchObject({ visible: false, locked: true, opacity: 0.5 });
    expect(get(p, 'd')).toMatchObject({ visible: true, locked: false, opacity: 1 });
  });
  it('is not clickable while hidden', () => {
    expect(hitTest(nested, 0.05, 0.15)?.id).toBe('a');
    expect(hitTest(set({ visible: false }), 0.05, 0.15)).toBeNull();
  });
  it('leaves the look unchanged when ungrouped', () => {
    const p = ungroup(set({ opacity: 0.5, visible: false }), outerId);
    expect(get(p, 'c')).toMatchObject({ opacity: 0.5, visible: false });
    expect(get(p, innerId)).toMatchObject({ opacity: 0.5, visible: false });
  });
});

describe('stacking whole groups', () => {
  it('moves the members, not just the name', () => {
    expect(drawn(moveLayer(nested, outerId, 'top'))).toEqual(['d', 'a', 'b', 'c']);
  });
  it('moves a member among its own group only', () => {
    expect(drawn(moveLayer(nested, 'c', 'bottom'))).toEqual(['c', 'a', 'b', 'd']);
    expect(moveLayer(nested, 'c', 'top')).toBe(nested);
  });
  it('drops a layer into a group, and out again', () => {
    const joined = moveLayerTo(nested, 'd', innerId, 'inside');
    expect(get(joined, 'd').parentId).toBe(innerId);
    expect(drawn(joined)).toEqual(['a', 'b', 'd', 'c']);
    expect(get(moveLayerTo(joined, 'd', outerId, 'above'), 'd').parentId).toBeNull();
  });
  it('never puts a group inside itself', () => {
    expect(moveLayerTo(nested, outerId, 'a', 'above')).toBe(nested);
    expect(moveLayerTo(nested, outerId, innerId, 'inside')).toBe(nested);
  });
  it('keeps something in between from being caught inside a new group', () => {
    expect(drawn(groupObjects(base, ['a', 'c']))).toEqual(['b', 'a', 'c', 'd']);
  });
  it('aligns a group as one thing', () => {
    const p = arrangeUnits(nested, [{ id: outerId, leaves: ['a', 'b', 'c'] }, { id: 'd', leaves: ['d'] }], (q, ids) => alignObjects(q, ids, 'right'));
    expect(get(p, 'c').x).toBeCloseTo(0.6);
    expect(get(p, 'a').x).toBeCloseTo(0.2);
  });
});
