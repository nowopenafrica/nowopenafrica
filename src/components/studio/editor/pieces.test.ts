import { describe, expect, it } from 'vitest';
import { pieceFrom, pieceOn } from './pieces';
import type { DesignPage, ShapeObject, TextObject } from '../../../lib/studio/designDocument';

const base = { rotation: 0, opacity: 1, visible: true, locked: false };
const page = (w: number, h: number): DesignPage => ({
  id: 'p', name: 'Page 1', width: w, height: h, background: '#fff',
  objects: [
    { ...base, id: 'a', type: 'shape', name: 'Card', shape: 'rect', x: 0.2, y: 0.2, w: 0.4, h: 0.2, z: 1, fill: '#111827' } as ShapeObject,
    { ...base, id: 'b', type: 'text', name: 'Price', text: '₦5,000', x: 0.25, y: 0.25, w: 0.3, h: 0.1, z: 2, size: 0.05, align: 'left' } as TextObject,
  ],
});

describe('saved pieces', () => {
  it('comes back with the same proportions on a page of another shape', () => {
    const from = page(1080, 1350);
    const to = page(1920, 1080);
    const piece = pieceFrom(from, ['a', 'b'])!;
    const [card, price] = pieceOn(piece, to) as [ShapeObject, TextObject];
    const shape = (o: { w: number; h: number }, p: DesignPage) => (o.w * p.width) / (o.h * p.height);
    expect(shape(card, to)).toBeCloseTo(shape(from.objects[0], from), 3);
    /* The words keep their size against the card they sit in. */
    expect(price.size / card.w).toBeCloseTo(0.05 / 0.4, 4);
    expect((price.x - card.x) / card.w).toBeCloseTo(0.125, 4);
    expect((price.y - card.y) / card.h).toBeCloseTo(0.25, 4);
  });

  it('has nothing to save when nothing is picked', () => {
    expect(pieceFrom(page(1000, 1000), [])).toBeNull();
  });
});
