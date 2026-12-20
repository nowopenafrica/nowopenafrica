import { describe, expect, it } from 'vitest';
import type { DesignObject, DesignPage } from './designDocument';
import { inPaintOrder } from './designDocument';
import { moveLayerTo } from './layers';

const ob = (id: string, z: number, parentId?: string, type: DesignObject['type'] = 'shape'): DesignObject => ({
  id, type, name: id, x: 0, y: 0, w: 0.1, h: 0.1, rotation: 0, opacity: 1, visible: true, locked: false, z,
  ...(parentId ? { parentId } : {}),
  ...(type === 'group' ? { childIds: [] } : { shape: 'rect' }),
} as unknown as DesignObject);

const page = (objects: DesignObject[]): DesignPage => ({ id: 'p', name: 'Page', width: 100, height: 100, objects });
const ids = (p: DesignPage) => inPaintOrder(p).map((o) => o.id);

describe('moveLayerTo', () => {
  const base = page([ob('a', 1), ob('b', 2), ob('c', 3), ob('d', 4)]);

  it('drops a layer above another (painted after it)', () => {
    expect(ids(moveLayerTo(base, 'a', 'c', 'above'))).toEqual(['b', 'c', 'a', 'd']);
  });

  it('drops a layer below another (painted before it)', () => {
    expect(ids(moveLayerTo(base, 'd', 'b', 'below'))).toEqual(['a', 'd', 'b', 'c']);
  });

  it('returns the same page for a drop that changes nothing', () => {
    expect(moveLayerTo(base, 'b', 'a', 'above')).toBe(base);
    expect(moveLayerTo(base, 'a', 'a', 'above')).toBe(base);
    expect(moveLayerTo(base, 'zz', 'a', 'above')).toBe(base);
  });

  it('moves a group with all its members, and lands outside a target group', () => {
    const p = page([ob('g', 1, undefined, 'group'), ob('m1', 2, 'g'), ob('m2', 3, 'g'), ob('x', 4), ob('y', 5)]);
    expect(ids(moveLayerTo(p, 'g', 'y', 'above'))).toEqual(['x', 'y', 'g', 'm1', 'm2']);
    expect(ids(moveLayerTo(p, 'y', 'g', 'below'))).toEqual(['y', 'g', 'm1', 'm2', 'x']);
    expect(ids(moveLayerTo(p, 'x', 'g', 'above'))).toEqual(['g', 'm1', 'm2', 'x', 'y']);
  });

  it('renumbers z 1..n with no ties', () => {
    const out = moveLayerTo(page([ob('a', 1), ob('b', 1), ob('c', 1)]), 'a', 'c', 'above');
    expect(out.objects.map((o) => o.z).sort()).toEqual([1, 2, 3]);
  });
});
