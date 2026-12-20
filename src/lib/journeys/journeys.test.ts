import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { JOURNEYS, PILLARS, TOUR, journeyById } from './config';
import { EMPTY_JOURNEY, mergeJourney, parseJourney, visitorKind } from './state';
import { buildChecklist, nextJourneyStep, roleFor, stepDone } from './checklist';

const APP = readFileSync('src/App.tsx', 'utf8');
const NAV = readFileSync('src/components/layout/Navigation.tsx', 'utf8');

/** Does App.tsx declare a route that serves this path (ignoring query strings)? */
function routeExists(to: string): boolean {
  const path = to.split('?')[0];
  return APP.includes(`path="${path}"`);
}

describe('every journey destination is a real route', () => {
  const all = [
    ...PILLARS.map((p) => p.to),
    ...TOUR.map((t) => t.to),
    ...JOURNEYS.flatMap((j) => j.steps.map((s) => s.to)),
  ];
  it.each([...new Set(all)])('%s', (to) => {
    expect(routeExists(to), `${to} has no <Route> in App.tsx`).toBe(true);
  });

  it('serves /help', () => {
    expect(routeExists('/help')).toBe(true);
  });
});

describe('the tour points at elements the header actually renders', () => {
  it('tags each primary link and the account control', () => {
    for (const stop of TOUR) {
      if (stop.target === 'account') {
        expect(NAV).toMatch(/data-tour="account"/);
      } else {
        expect(NAV).toContain(`'${stop.target}'`);
      }
    }
    expect(NAV).toMatch(/data-tour="menu"/);
  });

  it('stays short', () => {
    expect(TOUR.length).toBeLessThanOrEqual(5);
  });
});

describe('journey config', () => {
  it('has unique intent ids and three pillars', () => {
    expect(new Set(JOURNEYS.map((j) => j.id)).size).toBe(JOURNEYS.length);
    expect(PILLARS.map((p) => p.id)).toEqual(['business', 'create', 'advertise']);
    expect(PILLARS.map((p) => p.number)).toEqual(['01', '02', '03']);
  });

  it('offers no Live journey while Live has no public route', () => {
    expect(JOURNEYS.some((j) => /live/i.test(j.label))).toBe(false);
  });
});

describe('parseJourney', () => {
  it('turns junk into the empty state', () => {
    for (const junk of [null, undefined, 42, 'x', [], { intent: 'hack', welcomeDone: 'yes' }]) {
      const s = parseJourney(junk);
      expect(s.intent).toBeNull();
      expect(s.welcomeDone).toBe(false);
      expect(s.milestones).toEqual({});
    }
  });

  it('keeps valid values and drops unknown milestones and bad dates', () => {
    const s = parseJourney({
      firstSeenAt: '2026-12-20T10:00:00Z',
      welcomeDone: true,
      intent: 'find_placement',
      milestones: { contacted_business: '2026-12-20T11:00:00Z', made_up: '2026-12-20T11:00:00Z', requested_creative: 'not a date' },
    });
    expect(s.intent).toBe('find_placement');
    expect(s.milestones).toEqual({ contacted_business: '2026-12-20T11:00:00Z' });
  });
});

describe('mergeJourney', () => {
  const device = { ...EMPTY_JOURNEY, firstSeenAt: '2026-12-01T00:00:00Z', tourDone: true, intent: 'discover' as const, milestones: { contacted_business: '2026-12-05T00:00:00Z' } };
  const account = { ...EMPTY_JOURNEY, firstSeenAt: '2026-12-03T00:00:00Z', welcomeDone: true, intent: 'showcase_business' as const, milestones: { contacted_business: '2026-12-02T00:00:00Z', requested_placement: '2026-12-04T00:00:00Z' } };

  it('only moves done-ness forward and keeps the earliest dates', () => {
    const m = mergeJourney(device, account);
    expect(m.tourDone).toBe(true);
    expect(m.welcomeDone).toBe(true);
    expect(m.firstSeenAt).toBe('2026-12-01T00:00:00Z');
    expect(m.milestones).toEqual({ contacted_business: '2026-12-02T00:00:00Z', requested_placement: '2026-12-04T00:00:00Z' });
  });

  it('prefers the account intent, falling back to the device', () => {
    expect(mergeJourney(device, account).intent).toBe('showcase_business');
    expect(mergeJourney(device, { ...account, intent: null }).intent).toBe('discover');
  });
});

describe('visitorKind', () => {
  it('is new until the welcome has been dealt with', () => {
    expect(visitorKind(EMPTY_JOURNEY)).toBe('new');
    expect(visitorKind({ ...EMPTY_JOURNEY, firstSeenAt: '2026-12-01T00:00:00Z' })).toBe('new');
    expect(visitorKind({ ...EMPTY_JOURNEY, firstSeenAt: '2026-12-01T00:00:00Z', welcomeDone: true })).toBe('returning');
  });
});

describe('checklist only counts what is proven', () => {
  it('never ticks a step without proof', () => {
    const guidance = { label: 'Open a business profile', to: '/businesses' };
    expect(stepDone(guidance, { signed_in: true, kept_business: true }, { contacted_business: 'x' })).toBeNull();
  });

  it('leaves guidance-only steps out of the checklist', () => {
    const list = buildChecklist({ intent: 'discover', milestones: {} }, { signed_in: true });
    expect(list.tasks.map((t) => t.label)).toEqual(['Keep the ones you like', 'Send an enquiry or call']);
    expect(list.percent).toBe(0);
  });

  it('ticks from facts and milestones, floored', () => {
    const list = buildChecklist(
      { intent: null, milestones: {} },
      { signed_in: true, owns_business: true, business_has_photos: true },
    );
    expect(list.title).toBe('Get your business ready');
    // signed_in, owns_business, photos done; catalogue, contact, payments not.
    expect(list.tasks.filter((t) => t.done)).toHaveLength(3);
    expect(list.percent).toBe(50);
    expect(list.next?.label).toBe('Add products or services');
  });

  it('a recorded enquiry ticks the customer step', () => {
    const list = buildChecklist({ intent: 'discover', milestones: { contacted_business: '2026-12-20T00:00:00Z' } }, { signed_in: true });
    expect(list.tasks.find((t) => t.label === 'Send an enquiry or call')?.done).toBe(true);
  });
});

describe('roleFor', () => {
  it('lets what someone did outrank what they said', () => {
    expect(roleFor({ intent: 'exploring' }, { owns_business: true })).toBe('owner');
    expect(roleFor({ intent: 'exploring' }, { has_media_service: true })).toBe('creative_pro');
  });

  it('falls back to the chosen intent, then the signup kind', () => {
    expect(roleFor({ intent: 'find_placement' }, {})).toBe('advertiser');
    expect(roleFor({ intent: null }, {}, 'business')).toBe('owner');
    expect(roleFor({ intent: null }, {}, 'media_service')).toBe('creative_pro');
    expect(roleFor({ intent: null }, {}, 'personal')).toBe('customer');
  });
});

describe('nextJourneyStep', () => {
  it('resumes after the furthest proven step, not at the first guidance step', () => {
    const j = journeyById('find_placement')!;
    const next = nextJourneyStep(j, {}, { requested_placement: '2026-12-20T00:00:00Z' });
    expect(next?.step.label).toBe('Track your quote');
  });

  it('starts at step one when nothing is proven', () => {
    const j = journeyById('find_placement')!;
    expect(nextJourneyStep(j, {}, {})?.index).toBe(0);
  });
});

describe('experienceStats', () => {
  it('counts events and only gives rates on a meaningful base', async () => {
    const { experienceStats } = await import('./experienceStats');
    const few = experienceStats([{ name: 'welcome_viewed' }, { name: 'welcome_skipped' }, { name: 'not_ours' }]);
    expect(few.counts.welcome_viewed).toBe(1);
    expect(few.counts).not.toHaveProperty('not_ours');
    expect(few.welcomeOutcome).toBeNull();

    const rows = [
      ...Array.from({ length: 20 }, () => ({ name: 'welcome_viewed' })),
      ...Array.from({ length: 5 }, () => ({ name: 'welcome_skipped' })),
      { name: 'welcome_pillar_selected', props: { pillar: 'advertise' } },
      { name: 'welcome_pillar_selected', props: { pillar: 'advertise' } },
      { name: 'welcome_pillar_selected', props: { pillar: 'create' } },
    ];
    const s = experienceStats(rows);
    expect(s.welcomeOutcome).toEqual({ skipped: 25, pillar: 15, guided: 0 });
    expect(s.pillars).toEqual([{ key: 'advertise', n: 2 }, { key: 'create', n: 1 }]);
  });

  it('asks only for event names the database allows', async () => {
    const { EXPERIENCE_EVENTS } = await import('./experienceStats');
    const telemetry = readFileSync('src/lib/telemetry.ts', 'utf8');
    for (const e of EXPERIENCE_EVENTS) expect(telemetry).toContain(`'${e}'`);
  });
});
