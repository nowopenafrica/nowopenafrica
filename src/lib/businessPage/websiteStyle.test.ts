import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastWithWhite, pageColour } from './theme';
import {
  canStyle, COLOUR_CHOICES, isDeepened, moveSection, SECTION_IDS, sectionOrder, standardOrder,
} from './websiteStyle';

describe('section order', () => {
  it('follows the trade until the owner chooses', () => {
    expect(sectionOrder(null, true)[0]).toBe('products');
    expect(sectionOrder(undefined, false)[0]).toBe('work');
  });

  it('never loses a section, repeats one, or accepts an unknown name', () => {
    const order = sectionOrder(['reviews', 'reviews', '<script>', 'about', 7], false);
    expect(order.slice(0, 2)).toEqual(['reviews', 'about']);
    expect([...order].sort()).toEqual([...SECTION_IDS].sort());
  });

  it('moves past the next section on the page, not past a hidden empty one', () => {
    const order = standardOrder(false);
    const moved = moveSection(order, ['work', 'about'], 'about', -1);
    expect(moved.filter((s) => s === 'work' || s === 'about')).toEqual(['about', 'work']);
    expect(moveSection(moved, ['work', 'about'], 'about', 1).indexOf('work')).toBeLessThan(
      moveSection(moved, ['work', 'about'], 'about', 1).indexOf('about'));
    expect(moveSection(order, ['work', 'about'], 'work', -1)).toEqual(order);
    expect(moved).toHaveLength(SECTION_IDS.length);
  });
});

describe('colour', () => {
  it('offers only colours white text can be read on, so none is changed after choosing', () => {
    for (const c of COLOUR_CHOICES) {
      expect(contrastWithWhite(c.hex), c.name).toBeGreaterThanOrEqual(4.6);
      expect(pageColour({ brand_color: c.hex })).toBe(c.hex);
    }
  });

  it('says when a pale colour will be deepened', () => {
    expect(isDeepened('#ffe066')).toBe(true);
    expect(isDeepened('#1d4fd8')).toBe(false);
  });
});

describe('the database agrees with the page', () => {
  const sql = readFileSync('supabase/migrations/20261226080000_website_style.sql', 'utf8');

  it('allows exactly the sections the page knows', () => {
    const listed = /<@ array\[([^\]]+)\]/.exec(sql)![1].match(/'(\w+)'/g)!.map((s) => s.slice(1, -1));
    expect(listed.sort()).toEqual([...SECTION_IDS].sort());
  });

  it('is asked for before the panel is offered', () => {
    expect(canStyle({ id: '1' })).toBe(false);
    expect(canStyle({ brand_color: null, website_sections: null })).toBe(true);
  });
});
