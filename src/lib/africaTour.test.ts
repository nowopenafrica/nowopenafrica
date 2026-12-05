import { describe, it, expect } from 'vitest';
import {
  TOUR_GATES, TOUR_STATUSES, statusRank, gateState, gatesRequiredFor, statusBlockers,
  checkProblems, visitProblems, tourKpis, countriesByPhase, readiness,
  type TourCheck, type TourCountry, type TourVisit, type TourCity,
} from './africaTour';

const NOW = new Date('2026-12-05T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const check = (gate: TourCheck['gate'], result: TourCheck['result'], age = 1): TourCheck => ({
  country_id: 'ng', gate, result, summary: 'checked', source_name: '', source_url: 'https://gov.example', checked_at: daysAgo(age),
});
const country = (o: Partial<TourCountry>): TourCountry => ({
  id: 'x', iso2: 'XX', name: 'X', capital: 'Y', au_region: 'west', tour_phase: 'west', status: 'planned', priority: null, notes: '', ...o,
});
const visit = (o: Partial<TourVisit>): TourVisit => ({
  id: 'v', city_id: 'c', title: 'Visit', kind: 'business', business_id: null, area: '', status: 'prospect',
  scheduled_at: null, contact_name: '', filming_consent: 'unknown', listing_consent: 'unknown',
  consent_recorded_at: null, source: '', notes: '', ...o,
});

describe('africaTour — status order', () => {
  it('ranks the ten checklist statuses 1..10 and deferred 0, like the database', () => {
    expect(TOUR_STATUSES.filter((s) => s !== 'deferred').map(statusRank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(statusRank('deferred')).toBe(0);
  });

  it('has exactly the ten clearance gates from the brief', () => {
    expect(TOUR_GATES).toHaveLength(10);
  });
});

describe('africaTour — gates', () => {
  it('treats a pass older than 90 days as stale, not clear', () => {
    expect(gateState(check('health', 'passed', 89), NOW)).toBe('clear');
    expect(gateState(check('health', 'passed', 91), NOW)).toBe('stale');
    expect(gateState(undefined, NOW)).toBe('missing');
    expect(gateState(check('health', 'failed'), NOW)).toBe('failed');
  });

  it('counts not_applicable as clear (e.g. a visa gate for the home passport)', () => {
    expect(gateState(check('visa_immigration', 'not_applicable'), NOW)).toBe('clear');
  });

  it('demands the same gates as the database guard', () => {
    expect(gatesRequiredFor('invitation_requested')).toEqual([]);
    expect(gatesRequiredFor('visa_cleared')).toEqual(['visa_immigration']);
    expect(gatesRequiredFor('security_cleared')).toEqual(['visa_immigration', 'travel_advisory', 'local_security']);
    expect(gatesRequiredFor('production_approved')).toHaveLength(10);
    expect(gatesRequiredFor('visited')).toEqual([]);
    expect(gatesRequiredFor('deferred')).toEqual([]);
  });

  it('names the blocking gates for a forward move and none for a backward one', () => {
    const checks = [check('visa_immigration', 'not_applicable'), check('travel_advisory', 'passed', 120)];
    expect(statusBlockers('researching', 'visa_cleared', checks, NOW)).toEqual([]);
    expect(statusBlockers('visa_cleared', 'security_cleared', checks, NOW)).toEqual(['travel_advisory', 'local_security']);
    expect(statusBlockers('security_cleared', 'planned', [], NOW)).toEqual([]);
    expect(statusBlockers('visited', 'documentary_completed', [], NOW)).toEqual([]);
  });

  it('refuses an official-advice pass without a source link', () => {
    expect(checkProblems({ gate: 'travel_advisory', result: 'passed', summary: 'ok', source_url: '', checked_at: NOW.toISOString() }))
      .toContain('A pass on this gate needs the official source link.');
    expect(checkProblems({ gate: 'local_partner', result: 'passed', summary: 'ok', source_url: '', checked_at: NOW.toISOString() })).toEqual([]);
    expect(checkProblems({ gate: 'health', result: 'failed', summary: '', source_url: '', checked_at: null })).toHaveLength(2);
  });

  it('counts readiness without letting stale passes through', () => {
    const r = readiness([check('health', 'passed'), check('accommodation', 'passed', 200), check('go_no_go', 'failed')], NOW);
    expect(r).toEqual({ clear: 1, stale: 1, failed: 1, of: 10 });
  });
});

describe('africaTour — visits', () => {
  it('mirrors the visit constraints', () => {
    expect(visitProblems(visit({ status: 'confirmed' }))).toContain('A confirmed visit needs a date.');
    expect(visitProblems(visit({ filming_consent: 'granted' }))).toContain('Record when consent was given.');
    expect(visitProblems(visit({ status: 'published', scheduled_at: NOW.toISOString() })))
      .toContain('Nothing is published without filming consent.');
    expect(visitProblems(visit({
      status: 'published', scheduled_at: NOW.toISOString(), filming_consent: 'granted', consent_recorded_at: NOW.toISOString(),
    }))).toEqual([]);
  });
});

describe('africaTour — KPIs', () => {
  it('counts rows and invents nothing', () => {
    const zero = tourKpis([], [], []);
    expect(Object.values(zero).every((n) => n === 0)).toBe(true);

    const countries = [
      country({ id: 'a', status: 'planned' }),
      country({ id: 'b', status: 'researching' }),
      country({ id: 'c', status: 'production_approved' }),
      country({ id: 'd', status: 'visited' }),
      country({ id: 'e', status: 'deferred' }),
    ];
    const cities: TourCity[] = [{ id: 'l', country_id: 'b', name: 'Lagos', is_pilot: true, status: 'active', planned_start: '2027-01-01', planned_end: null, notes: '' }];
    const visits = [
      visit({ id: '1' }),
      visit({ id: '2', status: 'confirmed', scheduled_at: NOW.toISOString(), business_id: 'biz' }),
      visit({ id: '3', status: 'published', filming_consent: 'granted' }),
    ];
    const k = tourKpis(countries, cities, visits);
    expect(k).toMatchObject({
      countries: 5, researched: 3, cleared: 2, visited: 1, deferred: 1,
      cities: 1, citiesActive: 1, visits: 3, visitsConfirmed: 2, visitsDone: 1, published: 1,
      consentGranted: 1, linkedToDirectory: 1,
    });
  });

  it('groups countries by the brief’s six phases in order', () => {
    const g = countriesByPhase([country({ name: 'Ghana' }), country({ name: 'Benin' }), country({ name: 'Kenya', tour_phase: 'east' })]);
    expect(g.map((p) => p.phase)).toEqual(['west', 'central', 'east', 'southern', 'north', 'islands']);
    expect(g[0].countries.map((c) => c.name)).toEqual(['Benin', 'Ghana']);
    expect(g[2].countries).toHaveLength(1);
  });
});
