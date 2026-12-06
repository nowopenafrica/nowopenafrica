import { describe, it, expect } from 'vitest';
import { classifyFinds, searchNote } from './instagramLeads';

describe('classifyFinds', () => {
  it('marks listed, filed and new accounts', () => {
    const s = classifyFinds(
      ['meatclub', '@MeatClubNG', 'newspot'],
      [{ instagram: 'https://www.instagram.com/meatclub/' }],
      ['https://www.instagram.com/meatclubng/'],
    );
    expect(s).toEqual({ meatclub: 'listed', meatclubng: 'filed', newspot: 'queued' });
  });

  it('needs an exact handle: @meatclub on a listing does not cover @meatclubng', () => {
    expect(classifyFinds(['meatclubng'], [{ instagram: 'meatclub' }], [])).toEqual({ meatclubng: 'queued' });
  });

  it('drops anything that is not a handle', () => {
    expect(classifyFinds(['not a handle!'], [], [])).toEqual({});
  });
});

describe('searchNote', () => {
  it('names the page and keeps the query short', () => {
    expect(searchNote('  Mega   Chicken ', 'instagram')).toBe('search on /instagram: "Mega Chicken"');
    expect(searchNote('x'.repeat(200), 'spotlight').length).toBeLessThan(110);
  });
});
