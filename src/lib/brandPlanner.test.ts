import { describe, expect, it } from 'vitest';
import { coverageDays, expandSlots, PILLAR_GROUP, pillarGroup, planSlots, type PlanRules, type Slot, type StockItem } from './brandPlanner';

const rules: PlanRules = { mix: { business: 35, advertise: 20, create: 20, africa: 15, community: 10 }, sameChannelGapDays: 30, maxConversionPerDay: 2 };
const now = new Date('2026-12-13T12:00:00Z');
const fb = (time: string, formats = ['post', 'reel']): Slot => ({ channel: 'facebook', time, weekdays: [1, 2, 3, 4, 5, 6, 7], formats });

let n = 0;
const item = (over: Partial<StockItem> = {}): StockItem => {
  n++;
  return {
    contentId: `c${n}`, variantId: `v${n}`, channel: 'facebook', format: 'post', pillar: 'community', conversion: false,
    datedFor: null, expiresAt: null, lastRunOnChannel: null, approvedAt: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}Z`, ...over,
  };
};

describe('pillarGroup', () => {
  it('maps existing pillars and falls back to community', () => {
    expect(PILLAR_GROUP.spotlights).toBe('business');
    expect(pillarGroup('creative')).toBe('create');
    expect(pillarGroup('topics')).toBe('africa');
    expect(pillarGroup('something-new')).toBe('community');
  });
});

describe('expandSlots', () => {
  it('slot at 00:30 Lagos belongs to that Lagos day', () => {
    const out = expandSlots([fb('00:30')], '2026-12-14T00:00:00+01:00', 1);
    expect(out).toEqual([{ channel: 'facebook', at: '2026-12-13T23:30:00.000Z', lagosDay: '2026-12-14', formats: ['post', 'reel'] }]);
  });
  it('respects weekdays (1 = Monday)', () => {
    const out = expandSlots([{ ...fb('09:00'), weekdays: [1] }], '2026-12-13T00:00:00+01:00', 7); // Sun 13 .. Sat 19
    expect(out.map((s) => s.lagosDay)).toEqual(['2026-12-14']);
  });
  it('only returns slots at or after the start', () => {
    const out = expandSlots([fb('08:00'), fb('20:00')], '2026-12-13T12:00:00Z', 1); // 13:00 Lagos
    expect(out.map((s) => s.at)).toEqual(['2026-12-13T19:00:00.000Z']);
  });
});

describe('planSlots', () => {
  const open = (days: number, times = ['09:00']) => expandSlots(times.map((t) => fb(t)), '2026-12-14T00:00:00+01:00', days);

  it('places a dated item only on its day', () => {
    const dated = item({ datedFor: '2026-12-15' });
    const out = planSlots(open(3), [dated], [], rules, now);
    expect(out).toEqual([{ variantId: dated.variantId, at: '2026-12-15T08:00:00.000Z' }]);
  });
  it('never places an expired item', () => {
    expect(planSlots(open(3), [item({ expiresAt: '2026-12-14T00:00:00Z' })], [], rules, now)).toEqual([]);
  });
  it('does not repeat content on a channel within the gap, counting manual schedules', () => {
    const it1 = item({ contentId: 'same' });
    const taken = [{ channel: 'facebook', at: '2026-12-04T08:00:00Z', contentId: 'same', pillar: 'community', conversion: false }];
    expect(planSlots(open(2), [it1], taken, rules, now)).toEqual([]);
  });
  it('does not repeat content that last ran on the channel within the gap', () => {
    expect(planSlots(open(2), [item({ lastRunOnChannel: '2026-12-01T00:00:00Z' })], [], rules, now)).toEqual([]);
    expect(planSlots(open(2), [item({ lastRunOnChannel: '2026-10-01T00:00:00Z' })], [], rules, now)).toHaveLength(1);
  });
  it('places one content unit only once per channel per run', () => {
    const it1 = item();
    expect(planSlots(open(3), [it1], [], rules, now)).toHaveLength(1);
  });
  it('skips a 3rd conversion post on the same Lagos day', () => {
    const conv = [item({ conversion: true }), item({ conversion: true }), item({ conversion: true })];
    const out = planSlots(open(1, ['08:00', '12:00', '18:00']), conv, [], rules, now);
    expect(out).toHaveLength(2);
  });
  it('only uses a format the slot allows', () => {
    const story = item({ format: 'story' });
    expect(planSlots(open(1), [story], [], rules, now)).toEqual([]);
  });
  it('keeps each pillar within 10 points of the mix over a week', () => {
    const stock: StockItem[] = [];
    for (const p of ['spotlights', 'advertise', 'creative', 'topics', 'community']) for (let i = 0; i < 40; i++) stock.push(item({ pillar: p }));
    const slots = open(7, ['07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00']);
    const out = planSlots(slots, stock, [], rules, now);
    expect(out).toHaveLength(70);
    const byId = new Map(stock.map((s) => [s.variantId, pillarGroup(s.pillar)]));
    const share = (g: string) => (out.filter((a) => byId.get(a.variantId) === g).length / out.length) * 100;
    for (const [g, target] of Object.entries(rules.mix)) expect(Math.abs(share(g) - target)).toBeLessThanOrEqual(10);
  });
  it('leaves slots empty when there is no stock', () => {
    expect(planSlots(open(3), [], [], rules, now)).toEqual([]);
  });
  it('fills a slot already taken by nothing else (does not double-book a slot)', () => {
    const slots = open(1);
    const taken = [{ channel: 'facebook', at: slots[0].at, contentId: 'other', pillar: 'community', conversion: false }];
    expect(planSlots(slots, [item()], taken, rules, now)).toEqual([]);
  });
});

describe('coverageDays', () => {
  const slots = expandSlots([fb('09:00'), fb('18:00')], '2026-12-13T12:00:00Z', 30); // starts 13:00 Lagos today
  const fill = (days: number, skip?: string) => new Set(slots.filter((s) => s.lagosDay <= addDays('2026-12-13', days - 1) && s.at !== skip).map((s) => `${s.channel}|${s.at}`));
  function addDays(d: string, k: number) { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); }

  it('counts consecutive filled Lagos days, today by its remaining slots only', () => {
    expect(coverageDays(slots, fill(20), 'facebook')).toBe(20);
  });
  it('stops at the first day with a gap', () => {
    const gap = slots.find((s) => s.lagosDay === '2026-12-16')!.at;
    expect(coverageDays(slots, fill(20, gap), 'facebook')).toBe(3);
  });
  it('is 0 for a channel with no slots', () => {
    expect(coverageDays(slots, fill(20), 'instagram')).toBe(0);
  });
});
