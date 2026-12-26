/** What a drawn card becomes: separate layers, in order, with nothing locked. */
import { describe, expect, it } from 'vitest';
import type { GroupObject, ImageObject, ShapeObject, TextObject } from './designDocument';
import { assetUrl } from './designAssets';
import { layersFromWalk } from './layersFromWalk';
import { qrDrawing } from './qrCode';
import type { Walk, WalkItem } from './walkPage';

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const item = (over: Partial<WalkItem> & Pick<WalkItem, 'kind' | 'name'>, b = box(100, 50, 200, 100)): WalkItem => ({ ...b, bounds: b, opacity: 1, group: null, ...over });
const walk = (items: WalkItem[], groups: Walk['groups'] = []): Walk => ({ w: 1000, h: 500, background: '#ffffff', items, groups, pieces: [], notes: [] });
const opts = { faceOf: (f: string) => (f === 'outfit' ? 'sans' as const : undefined), assetOf: (i: WalkItem) => i.src ?? '' };

describe('layersFromWalk', () => {
  it('gives every painted thing its own unlocked layer, in the order it was painted', () => {
    const { objects } = layersFromWalk(walk([
      item({ kind: 'shape', name: 'Box', fill: '#ff0000', radius: 20 }),
      item({ kind: 'image', name: 'Photo', src: 'https://x.test/a.jpg', focus: [0.2, 0.5], duotone: ['#000000', '#ffffff'] }),
      item({ kind: 'text', name: 'Hello', text: 'Hello', family: 'outfit', size: 40, weight: 700, colour: '#111111', role: 'headline' }),
    ]), opts);
    const [shape, photo, words] = objects as [ShapeObject, ImageObject, TextObject];
    expect(objects.map((o) => [o.type, o.z, o.locked, o.visible])).toEqual([['shape', 1, false, true], ['image', 2, false, true], ['text', 3, false, true]]);
    expect(shape).toMatchObject({ x: 0.1, y: 0.1, w: 0.2, h: 0.2, fill: '#ff0000', cornerRadius: 0.02 });
    expect(photo).toMatchObject({ assetId: 'https://x.test/a.jpg', crop: { zoom: 1, x: 0.2, y: 0.5 }, duotone: ['#000000', '#ffffff'] });
    expect(words).toMatchObject({ text: 'Hello', font: 'sans', size: 0.04, weight: 700, slotRole: 'headline' });
  });

  it('says which typeface it had to replace', () => {
    expect(layersFromWalk(walk([item({ kind: 'text', name: 'A', text: 'A', family: 'gloock', size: 10 })]), opts).flags).toEqual(['face gloock']);
  });

  it('keeps groups inside groups, and drops a group of one', () => {
    const { objects } = layersFromWalk(walk([
      item({ kind: 'shape', name: 'A', group: 1 }), item({ kind: 'shape', name: 'B', group: 1 }, box(400, 50, 100, 100)), item({ kind: 'shape', name: 'C', group: 0 }), item({ kind: 'shape', name: 'D', group: 2 }),
    ], [{ id: 0, name: 'Card', parent: null }, { id: 1, name: 'Row', parent: 0 }, { id: 2, name: 'Alone', parent: null }]), { ...opts, prefix: 'p2-' });
    const groups = objects.filter((o): o is GroupObject => o.type === 'group');
    expect(groups.map((g) => [g.name, g.parentId, g.childIds])).toEqual([['Card', undefined, ['p2-o3', 'p2-g1']], ['Row', 'p2-g0', ['p2-o1', 'p2-o2']]]);
    expect(groups[1]).toMatchObject({ x: 0.1, w: 0.4 });
    expect(objects.find((o) => o.name === 'D')?.parentId).toBeUndefined();
  });
});

describe('pictures and codes from a card', () => {
  it('reads a file of the site itself from the site, not from storage', () => {
    const stored = (p: string) => `https://store.test/${p}`;
    expect(assetUrl('/sample-qr.svg', stored)).toBe('/sample-qr.svg');
    expect(assetUrl('user/a.png', stored)).toBe('https://store.test/user/a.png');
  });

  it('draws a QR code that carries its own link, and refuses one that is too long', async () => {
    const a = await qrDrawing('https://example.com/one', '#ff0000');
    const b = await qrDrawing('https://example.com/two', '#ff0000');
    expect(a?.qr).toBe('https://example.com/one');
    expect(a?.parts[0].fill).toBe('#ff0000');
    expect(a?.parts[0].d).toMatch(/^M1 1H8V2H1Z/);
    expect(a?.parts[0].d).not.toBe(b?.parts[0].d);
    expect(await qrDrawing('x'.repeat(5000))).toBeNull();
  });
});
