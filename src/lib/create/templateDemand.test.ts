import { describe, expect, it } from 'vitest';
import { BANK_DESIGNS } from './templateBankData';
import catalogue from '../../vendor/motion-templates/manifest/catalogue.json';
import { arrangeDesigns, arrangeVideos, designRequestOf, roundRobin, videoRequestOf } from './templateDemand';

describe('Create templates in order of real requests', () => {
  it('every ready-made design is on the shelf exactly once', () => {
    const shelf = arrangeDesigns(BANK_DESIGNS);
    expect(shelf.popular).toHaveLength(BANK_DESIGNS.length);
    expect(new Set(shelf.popular.map((d) => d.id)).size).toBe(BANK_DESIGNS.length);
    expect(shelf.categories.reduce((n, c) => n + c.count, 0)).toBe(BANK_DESIGNS.length);
  });

  it('opens on what a shop owner asks for most', () => {
    const shelf = arrangeDesigns(BANK_DESIGNS);
    expect(shelf.categories.slice(0, 3).map((c) => c.id)).toEqual(['social', 'flyers', 'menus']);
    /* The first row of three is a post, a flyer and a menu, not three posts. */
    expect(shelf.popular.slice(0, 3).map((d) => designRequestOf(d.atlasType))).toEqual(['social', 'flyers', 'menus']);
    expect(shelf.categories[shelf.categories.length - 1]?.id).toBe('more');
    /* And each is the everyday kind of its request. */
    expect(shelf.popular.slice(0, 3).map((d) => d.atlasType)).toEqual(['instagram-post', 'promotional-flyer', 'restaurant-menu']);
  });

  it('a request holds only its own kinds', () => {
    const shelf = arrangeDesigns(BANK_DESIGNS);
    expect(shelf.of('menus').every((d) => ['restaurant-menu', 'menu-board', 'table-tent', 'table-card'].includes(d.atlasType))).toBe(true);
    expect(shelf.of('nope')).toEqual([]);
  });

  it('every video template is on the shelf exactly once, products first', () => {
    const t = (catalogue as { templates: { id: string; group: string }[] }).templates;
    const shelf = arrangeVideos(t);
    expect(shelf.popular).toHaveLength(t.length);
    expect(new Set(shelf.popular.map((x) => x.id)).size).toBe(t.length);
    expect(shelf.categories[0].id).toBe('products');
    /* Every family in the catalogue today has a home: nothing falls to "More". */
    expect(t.filter((x) => videoRequestOf(x.group) === 'more')).toEqual([]);
  });

  it('shuffled: a fresh order each visit, still every design once, still mixed kinds', () => {
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const a = arrangeDesigns(BANK_DESIGNS, rand);
    const b = arrangeDesigns(BANK_DESIGNS, rand);
    expect(a.popular).toHaveLength(BANK_DESIGNS.length);
    expect(new Set(a.popular.map((d) => d.id)).size).toBe(BANK_DESIGNS.length);
    expect(a.popular.slice(0, 12).map((d) => d.id)).not.toEqual(b.popular.slice(0, 12).map((d) => d.id));
    /* The first row of three is three different requests, whatever the deal. */
    expect(new Set(a.popular.slice(0, 3).map((d) => designRequestOf(d.atlasType))).size).toBe(3);
    /* The chips keep demand order. */
    expect(a.categories.map((c) => c.id)).toEqual(arrangeDesigns(BANK_DESIGNS).categories.map((c) => c.id));
  });

  it('roundRobin takes one from each in turn', () => {
    expect(roundRobin([[1, 2, 3], [4], [5, 6]])).toEqual([1, 4, 5, 2, 6, 3]);
  });
});
