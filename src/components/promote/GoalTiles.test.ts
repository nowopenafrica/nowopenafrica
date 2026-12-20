import { describe, expect, it } from 'vitest';
import { tileSpan } from './GoalTiles';

describe('tileSpan', () => {
  it('eight goals: full rows of 2 and 4; at 3 across the last two share their row', () => {
    expect(tileSpan(0, 8)).toBe('col-span-1 sm:col-span-2 lg:col-span-3');
    expect(tileSpan(7, 8)).toBe('col-span-1 sm:col-span-3 lg:col-span-3');
  });
  it('fills a short last row at every width', () => {
    // six goals: full rows of 2 and 3; at 4 across, the last two take half a row each
    expect([0, 1, 2, 3, 4, 5].map((i) => tileSpan(i, 6))).toEqual([
      ...Array(4).fill('col-span-1 sm:col-span-2 lg:col-span-3'),
      'col-span-1 sm:col-span-2 lg:col-span-6', 'col-span-1 sm:col-span-2 lg:col-span-6',
    ]);
    // seven: the last tile is a whole row on a phone and from sm; at 4 across the last three share it
    expect(tileSpan(6, 7)).toBe('col-span-2 sm:col-span-6 lg:col-span-4');
    expect(tileSpan(3, 7)).toBe('col-span-1 sm:col-span-2 lg:col-span-3');
  });
});
