import { describe, expect, it } from 'vitest';
import { hasRealPhoto, photoFirst, visitOrder } from './photoFirst';

const ad = (id: string, image_url: string | null) => ({ id, image_url });

describe('hasRealPhoto', () => {
  it('counts the site\'s own photo, not a stock stand-in or nothing', () => {
    expect(hasRealPhoto(ad('a', 'https://res.example/board.jpg'))).toBe(true);
    expect(hasRealPhoto(ad('b', 'https://images.pexels.com/photos/1/x.jpg'))).toBe(false);
    expect(hasRealPhoto(ad('c', null))).toBe(false);
    expect(hasRealPhoto(ad('d', '  '))).toBe(false);
  });
});

describe('photoFirst', () => {
  const list = [ad('1', null), ad('2', 'https://r.example/2.jpg'), ad('3', 'https://images.unsplash.com/x'), ad('4', 'https://r.example/4.jpg')];

  it('puts placements with a real photo first, keeping the incoming order when asked', () => {
    expect(photoFirst(list, null).map((a) => a.id)).toEqual(['2', '4', '1', '3']);
    expect(list.map((a) => a.id)).toEqual(['1', '2', '3', '4']); // not mutated
  });

  it('shuffles only within each group', () => {
    const reverse = (id: string) => -Number(id);
    expect(photoFirst(list, reverse).map((a) => a.id)).toEqual(['4', '2', '3', '1']);
  });

  it('keeps one order for the whole visit', () => {
    const many = Array.from({ length: 20 }, (_, i) => ad(String(i), i % 2 ? 'https://r.example/p.jpg' : null));
    const first = photoFirst(many).map((a) => a.id);
    expect(photoFirst(many).map((a) => a.id)).toEqual(first);
    expect(first.slice(0, 10).every((id) => Number(id) % 2 === 1)).toBe(true);
    expect(visitOrder('x')).toBe(visitOrder('x'));
  });
});
