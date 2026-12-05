import { describe, expect, it } from 'vitest';
import { METRICS, PRIMARY_METRICS, canStart, nextCode, parseCodes, readResults, type ArmResult, type Experiment } from './experiments';

const arm = (over: Partial<ArmResult>): ArmResult => ({
  posts: 12, with_reach: 12, reach: 1000, median_reach: 50, skip_rate: 0.6, with_skip: 12, median_watch_ms: 4000,
  saves_shares_per_1k: 2, follows_per_1k: 1, profile_visits_per_1k: 3, comments_per_1k: 1, enough: true, ...over,
});
const exp = (a: Partial<ArmResult>, b: Partial<ArmResult>, metric: Experiment['primary_metric'] = 'saves_shares_per_1k') => ({
  arms: [{ key: 'a', label: 'Face-led' }, { key: 'b', label: 'Rendered' }],
  results: { arms: { a: arm(a), b: arm(b) } }, primary_metric: metric, min_posts_per_arm: 10,
});

describe('metric rules', () => {
  it('never offers views or reach as a primary metric', () => {
    expect(PRIMARY_METRICS).not.toContain('non_follower_reach');
    expect(Object.keys(METRICS)).not.toContain('views');
  });
});

describe('readResults', () => {
  it('waits until both arms have enough posts', () => {
    const r = readResults(exp({ posts: 4, enough: false }, {}));
    expect(r.kind).toBe('not_enough');
    expect(r.text).toContain('Face-led has 4 of 10');
  });
  it('names a leader only past the gap', () => {
    expect(readResults(exp({ saves_shares_per_1k: 5 }, { saves_shares_per_1k: 2 })).leader).toBe('a');
    expect(readResults(exp({ saves_shares_per_1k: 2.1 }, { saves_shares_per_1k: 2 })).kind).toBe('too_close');
  });
  it('treats a lower skip rate as better', () => {
    const r = readResults(exp({ skip_rate: 0.4 }, { skip_rate: 0.9 }, 'skip_rate'));
    expect(r.leader).toBe('a');
    expect(r.text).toContain('40%');
  });
  it('says when the metric is not reported', () => {
    expect(readResults(exp({ follows_per_1k: null }, { follows_per_1k: null }, 'follows_per_1k')).kind).toBe('no_data');
  });
  it('handles no results', () => {
    expect(readResults({ ...exp({}, {}), results: {} }).kind).toBe('no_data');
  });
});

describe('helpers', () => {
  it('nextCode', () => {
    expect(nextCode([])).toBe('EXP-001');
    expect(nextCode(['EXP-002', 'EXP-010', 'x'])).toBe('EXP-011');
  });
  it('parseCodes', () => {
    expect(parseCodes('noa-soc-0800, NOA-SOC-0801\nNOA-SOC-0800 junk')).toEqual(['NOA-SOC-0800', 'NOA-SOC-0801']);
  });
  it('canStart', () => {
    const base = { status: 'draft' as const, arms: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], starts_on: '2026-12-06', ends_on: '2026-12-19' };
    expect(canStart(base)).toBeNull();
    expect(canStart({ ...base, ends_on: null })).toMatch(/end date first/);
    expect(canStart({ ...base, ends_on: '2026-12-01' })).toMatch(/before/);
    expect(canStart({ ...base, status: 'running' })).toMatch(/draft/);
  });
});
