import { describe, expect, it } from 'vitest';
import { growthFlags, median, postsPerDay, retentionSummary, windowTotals, type AccountDay, type RetentionPost } from './growthMetrics';

const day = (d: string, over: Partial<AccountDay> = {}): AccountDay => ({
  platform: 'instagram', day: d, followers: null, following: null, new_followers: null, reach: null,
  reach_followers: null, reach_non_followers: null, views: null, interactions: null, accounts_engaged: null,
  profile_link_taps: null, errors: null, fetched_at: '2026-12-05T05:00:00Z', ...over,
});
const reel = (skip: number | null, over: Partial<RetentionPost> = {}): RetentionPost => ({
  platform: 'instagram', posted_at: '2026-12-01T10:00:00Z', media_type: 'REEL', reach: 10, skip_rate: skip,
  avg_watch_ms: 1000, saves: 0, shares: 0, follows: null, ...over,
});

describe('median', () => {
  it('handles empty, odd and even', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('windowTotals', () => {
  it('keeps unknown as null, not zero', () => {
    const t = windowTotals([day('2026-12-01'), day('2026-12-02')]);
    expect(t.reach).toBeNull();
    expect(t.linkTaps).toBeNull();
    expect(t.followers).toBeNull();
  });
  it('sums known values and takes the latest follower snapshot', () => {
    const t = windowTotals([
      day('2026-12-01', { reach: 10, reach_followers: 2, profile_link_taps: 0 }),
      day('2026-12-02', { reach: 5, reach_followers: 1, profile_link_taps: 0 }),
      day('2026-12-03', { followers: 95 }),
      day('2026-11-30', { followers: 90 }),
    ]);
    expect(t.reach).toBe(15);
    expect(t.followers).toBe(95);
    expect(t.linkTaps).toBe(0);
    expect(t.followerReachShare).toBeCloseTo(1.5 / 95);
  });
});

describe('retentionSummary', () => {
  it('only counts reels and measured skip rates', () => {
    const r = retentionSummary([reel(0.99), reel(0.5), reel(null), reel(0.9, { media_type: 'IMAGE' })]);
    expect(r.reels).toBe(3);
    expect(r.measured).toBe(2);
    expect(r.medianSkip).toBeCloseTo(0.745);
    expect(r.overGate).toBe(1);
  });
});

describe('postsPerDay', () => {
  it('buckets by Lagos day (UTC+1)', () => {
    const m = postsPerDay([{ posted_at: '2026-12-01T23:30:00Z' }, { posted_at: '2026-12-01T22:00:00Z' }]);
    expect(m.get('2026-12-02')).toBe(1);
    expect(m.get('2026-12-01')).toBe(1);
  });
});

describe('growthFlags', () => {
  it('says what the November data showed', () => {
    const days = Array.from({ length: 7 }, (_, i) => day(`2026-11-2${i}`, { reach: 30, reach_followers: 2, profile_link_taps: 0, followers: i === 6 ? 95 : null }));
    const posts = Array.from({ length: 20 }, () => reel(0.95));
    const f = growthFlags(days, posts);
    expect(f).toContain('No one tapped the profile link in the last 7 days.');
    expect(f.some((x) => x.includes('first 3 seconds'))).toBe(true);
    expect(f).toContain('20 posts and not one save.');
    expect(f.some((x) => x.includes('of followers see anything'))).toBe(true);
  });
  it('stays quiet when nothing is known', () => {
    expect(growthFlags([day('2026-12-01')], [reel(null)])).toEqual([]);
  });
});
