import { describe, it, expect } from 'vitest';
import { cardImage } from './cardImage';
import { DIRECTORY_GROUPS, groupsOf } from './directoryGroups';
import { BUSINESS_CATEGORY_GROUPS } from '../data/categories';

describe('browsing the directory by group', () => {
  it('puts the schools, nearly half of all listings, under Education', () => {
    expect([...groupsOf({ category: 'Schools & Training' })]).toEqual(['Education & Community']);
  });
  it('counts a business under each group it trades in, once', () => {
    expect([...groupsOf({ category: 'Legal', secondary_categories: ['Legal Services', 'Travel Agency'] })])
      .toEqual(['Professional Services', 'Arts & Entertainment']);
  });
  it('keeps every form category, and no category in two groups', () => {
    const all = DIRECTORY_GROUPS.flatMap((g) => g.items);
    for (const g of BUSINESS_CATEGORY_GROUPS) for (const c of g.items) expect(all).toContain(c);
    expect(new Set(all).size).toBe(all.length);
  });
  it('asks for card-sized stock photos and leaves other pictures alone', () => {
    expect(cardImage('https://images.pexels.com/photos/1/a.jpeg?dpr=2&h=650&w=940')).toBe('https://images.pexels.com/photos/1/a.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=480&h=360');
    expect(cardImage('https://owner.ng/shop.jpg?x=1')).toBe('https://owner.ng/shop.jpg?x=1');
  });
});
