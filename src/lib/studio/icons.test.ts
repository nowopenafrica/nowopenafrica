import { describe, expect, it } from 'vitest';
import {
  elementsFromSvg, favourites, iconLabel, markUsed, RECENT_MAX, recent, sanitiseIconElements, searchIcons,
  toggleFavourite, type StorageLike,
} from './icons';

const mem = (): StorageLike => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

describe('sanitiseIconElements', () => {
  it('keeps geometry and drops everything that could carry markup', () => {
    const out = sanitiseIconElements([
      ['path', { d: 'M5 12h14', onclick: 'alert(1)', style: 'x' }],
      ['script', { src: 'evil.js' }],
      ['circle', { cx: 12, cy: '12', r: '3' }],
      ['image', { href: 'https://x' }],
      ['path', { d: 'url(javascript:alert(1))' }],
      'nonsense',
    ]);
    expect(out).toEqual([['path', { d: 'M5 12h14' }], ['circle', { cx: '12', cy: '12', r: '3' }]]);
  });
  it('refuses a non-array', () => {
    expect(sanitiseIconElements({})).toEqual([]);
  });
});

describe('elementsFromSvg', () => {
  it('reads a rendered svg', () => {
    const div = document.createElement('div');
    div.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14"/><rect x="3" y="3" width="18" height="18" rx="2"/></svg>';
    expect(elementsFromSvg(div.querySelector('svg')!)).toEqual([
      ['path', { d: 'M12 5v14' }], ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' }],
    ]);
  });
});

describe('labels and search', () => {
  it('turns names into words', () => {
    expect(iconLabel('ShoppingCart')).toBe('Shopping cart');
    expect(iconLabel('BarChart3')).toBe('Bar chart 3');
  });
  it('matches every word and ranks prefix matches first', () => {
    const all = ['ShoppingCart', 'ShoppingBag', 'Cart', 'CartPlus', 'Phone'];
    expect(searchIcons(all, 'cart')).toEqual(['Cart', 'CartPlus', 'ShoppingCart']);
    expect(searchIcons(all, 'shop cart')).toEqual(['ShoppingCart']);
    expect(searchIcons(all, '  ')).toEqual([]);
  });
});

describe('favourites and recent', () => {
  it('toggles a favourite', () => {
    const s = mem();
    expect(toggleFavourite('Phone', s)).toEqual(['Phone']);
    expect(toggleFavourite('Mail', s)).toEqual(['Mail', 'Phone']);
    expect(toggleFavourite('Phone', s)).toEqual(['Mail']);
    expect(favourites(s)).toEqual(['Mail']);
  });
  it('keeps recent unique, newest first, capped', () => {
    const s = mem();
    for (let i = 0; i < RECENT_MAX + 5; i++) markUsed(`Icon${i}`, s);
    markUsed('Icon3', s);
    const r = recent(s);
    expect(r[0]).toBe('Icon3');
    expect(r.length).toBe(RECENT_MAX);
    expect(new Set(r).size).toBe(r.length);
  });
  it('ignores junk in storage and bad names', () => {
    const s = mem();
    s.setItem('nowopen.studio.icons.favourites.v1', '["Phone", "<script>", 3]');
    expect(favourites(s)).toEqual(['Phone']);
    s.setItem('nowopen.studio.icons.recent.v1', '{broken');
    expect(recent(s)).toEqual([]);
    expect(toggleFavourite('bad name!', s)).toEqual(['Phone']);
  });
});
