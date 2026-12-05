// The Africa Tour: command-centre logic (milestone 1).
//
// Pure functions over rows from tour_countries / tour_country_checks / tour_cities / tour_visits
// (migration 20261205030000_africa_tour.sql). The database is the authority on every rule here:
// these mirror its CHECKs and status guard so the UI can explain a refusal before it happens,
// never to replace it. Every KPI is a count of rows; nothing is estimated.

export const TOUR_STATUSES = [
  'planned', 'researching', 'partner_identified', 'invitation_requested',
  'visa_cleared', 'security_cleared', 'production_approved',
  'visited', 'documentary_completed', 'network_activated', 'deferred',
] as const;
export type TourStatus = (typeof TOUR_STATUSES)[number];

export const TOUR_STATUS_LABEL: Record<TourStatus, string> = {
  planned: 'Planned',
  researching: 'Researching',
  partner_identified: 'Local partner identified',
  invitation_requested: 'Invitation requested',
  visa_cleared: 'Visa cleared',
  security_cleared: 'Security cleared',
  production_approved: 'Production approved',
  visited: 'Visited',
  documentary_completed: 'Documentary completed',
  network_activated: 'Business network activated',
  deferred: 'Deferred',
};

/** Same ranks as public.tour_status_rank(); deferred sits outside the checklist. */
export function statusRank(s: TourStatus): number {
  return s === 'deferred' ? 0 : TOUR_STATUSES.indexOf(s) + 1;
}

export const TOUR_GATES = [
  'travel_advisory', 'local_security', 'visa_immigration', 'health', 'local_transport',
  'accommodation', 'production_permission', 'payment_readiness', 'local_partner', 'go_no_go',
] as const;
export type TourGate = (typeof TOUR_GATES)[number];

export const TOUR_GATE_LABEL: Record<TourGate, string> = {
  travel_advisory: 'Foreign ministry travel advisory',
  local_security: 'Local security assessment',
  visa_immigration: 'Visa and immigration (actual passport)',
  health: 'Health and vaccination',
  local_transport: 'Local transport',
  accommodation: 'Accommodation',
  production_permission: 'Production permission',
  payment_readiness: 'Financial and payment readiness',
  local_partner: 'Local partner confirmed',
  go_no_go: 'Final go / no-go',
};

/** Gates that rest on official advice: a pass must cite an http(s) source. */
export const OFFICIAL_SOURCE_GATES: readonly TourGate[] = ['travel_advisory', 'visa_immigration', 'health'];

/** A gate's evidence goes stale after this many days (matches the database). */
export const GATE_FRESH_DAYS = 90;

export const TOUR_PHASES = ['west', 'central', 'east', 'southern', 'north', 'islands'] as const;
export type TourPhase = (typeof TOUR_PHASES)[number];
export const TOUR_PHASE_LABEL: Record<TourPhase, string> = {
  west: '01 West Africa',
  central: '02 Central Africa',
  east: '03 East Africa',
  southern: '04 Southern Africa',
  north: '05 North Africa',
  islands: '06 Island nations',
};

/**
 * The route as the public page may describe it: the brief's proposed cities per phase. A plan,
 * not a booking — the page says so next to it. Confirmed stops come from the command centre.
 */
export const PUBLIC_ROUTE: { phase: TourPhase; label: string; cities: string }[] = [
  { phase: 'west', label: 'West Africa', cities: 'Lagos (pilot), Abuja, Accra, Lomé, Cotonou, Abidjan, Dakar, Freetown, Monrovia' },
  { phase: 'central', label: 'Central Africa', cities: 'Douala, Yaoundé, Libreville, Brazzaville, Kinshasa' },
  { phase: 'east', label: 'East Africa', cities: 'Nairobi, Kampala, Kigali, Dar es Salaam, Arusha, Addis Ababa' },
  { phase: 'southern', label: 'Southern Africa', cities: 'Johannesburg, Cape Town, Gaborone, Windhoek, Lusaka, Harare, Maputo' },
  { phase: 'north', label: 'North Africa', cities: 'Cairo, Tunis, Casablanca, Rabat, Marrakech' },
  { phase: 'islands', label: 'Island nations', cities: 'Mauritius, Seychelles, Madagascar, Cabo Verde, Comoros, São Tomé and Príncipe' },
];

export const VISIT_STATUSES = [
  'prospect', 'researching', 'contacted', 'confirmed', 'visited', 'published', 'declined', 'cancelled',
] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
export const VISIT_KINDS = ['business', 'landmark', 'institution', 'creative', 'advertising', 'community', 'event'] as const;
export type VisitKind = (typeof VISIT_KINDS)[number];
export const CONSENTS = ['unknown', 'requested', 'granted', 'refused'] as const;
export type Consent = (typeof CONSENTS)[number];

export interface TourCountry {
  id: string;
  iso2: string;
  name: string;
  capital: string;
  au_region: string;
  tour_phase: TourPhase;
  status: TourStatus;
  priority: number | null;
  notes: string;
}

export interface TourCheck {
  id?: string;
  country_id: string;
  gate: TourGate;
  result: 'pending' | 'passed' | 'failed' | 'not_applicable';
  summary: string;
  source_name: string;
  source_url: string;
  checked_at: string | null;
}

export interface TourCity {
  id: string;
  country_id: string;
  name: string;
  is_pilot: boolean;
  status: string;
  planned_start: string | null;
  planned_end: string | null;
  notes: string;
}

export interface TourVisit {
  id: string;
  city_id: string;
  title: string;
  kind: VisitKind;
  business_id: string | null;
  area: string;
  status: VisitStatus;
  scheduled_at: string | null;
  contact_name: string;
  filming_consent: Consent;
  listing_consent: Consent;
  consent_recorded_at: string | null;
  source: string;
  notes: string;
}

export type GateState = 'clear' | 'stale' | 'pending' | 'failed' | 'missing';

/** Where one gate stands today. A pass older than GATE_FRESH_DAYS is stale, not clear. */
export function gateState(check: TourCheck | undefined, now: Date = new Date()): GateState {
  if (!check) return 'missing';
  if (check.result === 'pending') return 'pending';
  if (check.result === 'failed') return 'failed';
  if (!check.checked_at) return 'pending';
  const ageDays = (now.getTime() - new Date(check.checked_at).getTime()) / 86_400_000;
  return ageDays <= GATE_FRESH_DAYS ? 'clear' : 'stale';
}

/** Gates the database will demand before a country may move to `target`. */
export function gatesRequiredFor(target: TourStatus): TourGate[] {
  const r = statusRank(target);
  if (r >= 8 || r === 0) return [];      // after travel, or deferred: no new evidence needed
  if (r >= 7) return [...TOUR_GATES];
  if (r >= 6) return ['visa_immigration', 'travel_advisory', 'local_security'];
  if (r >= 5) return ['visa_immigration'];
  return [];
}

/**
 * Why the database would refuse moving from `from` to `to`, or [] when it would accept.
 * Mirrors public.tour_country_status_guard().
 */
export function statusBlockers(
  from: TourStatus, to: TourStatus, checks: TourCheck[], now: Date = new Date(),
): TourGate[] {
  if (to === from || statusRank(to) <= statusRank(from)) return [];
  if (statusRank(from) >= 8) return [];
  const byGate = new Map(checks.map((c) => [c.gate, c]));
  return gatesRequiredFor(to).filter((g) => gateState(byGate.get(g), now) !== 'clear');
}

/** Problems with a check before it is saved, mirroring the table's CHECK constraints. */
export function checkProblems(c: Pick<TourCheck, 'gate' | 'result' | 'summary' | 'source_url' | 'checked_at'>): string[] {
  const out: string[] = [];
  if (c.result !== 'pending') {
    if (!c.checked_at) out.push('Add the date it was checked.');
    if (!c.summary.trim()) out.push('Say what was checked and what it found.');
  }
  if (c.result === 'passed' && OFFICIAL_SOURCE_GATES.includes(c.gate) && !/^https?:\/\//i.test(c.source_url.trim())) {
    out.push('A pass on this gate needs the official source link.');
  }
  return out;
}

/** Problems with a visit before it is saved, mirroring tour_visits' CHECK constraints. */
export function visitProblems(v: Pick<TourVisit, 'title' | 'status' | 'scheduled_at' | 'filming_consent' | 'listing_consent' | 'consent_recorded_at'>): string[] {
  const out: string[] = [];
  if (!v.title.trim()) out.push('Give the visit a name.');
  if (['confirmed', 'visited', 'published'].includes(v.status) && !v.scheduled_at) {
    out.push('A confirmed visit needs a date.');
  }
  if ((v.filming_consent === 'granted' || v.listing_consent === 'granted') && !v.consent_recorded_at) {
    out.push('Record when consent was given.');
  }
  if (v.status === 'published' && v.filming_consent !== 'granted') {
    out.push('Nothing is published without filming consent.');
  }
  return out;
}

export interface TourKpis {
  countries: number;
  researched: number;      // past "planned"
  cleared: number;         // production approved or later
  visited: number;
  deferred: number;
  cities: number;
  citiesActive: number;
  visits: number;
  visitsConfirmed: number; // confirmed, visited or published
  visitsDone: number;      // visited or published
  published: number;
  consentGranted: number;
  linkedToDirectory: number;
}

/** Headline numbers, each a plain count of rows. */
export function tourKpis(countries: TourCountry[], cities: TourCity[], visits: TourVisit[]): TourKpis {
  const rank = (c: TourCountry) => statusRank(c.status);
  return {
    countries: countries.length,
    researched: countries.filter((c) => rank(c) >= 2).length,
    cleared: countries.filter((c) => rank(c) >= 7).length,
    visited: countries.filter((c) => rank(c) >= 8).length,
    deferred: countries.filter((c) => c.status === 'deferred').length,
    cities: cities.length,
    citiesActive: cities.filter((c) => c.status === 'active').length,
    visits: visits.length,
    visitsConfirmed: visits.filter((v) => ['confirmed', 'visited', 'published'].includes(v.status)).length,
    visitsDone: visits.filter((v) => ['visited', 'published'].includes(v.status)).length,
    published: visits.filter((v) => v.status === 'published').length,
    consentGranted: visits.filter((v) => v.filming_consent === 'granted').length,
    linkedToDirectory: visits.filter((v) => !!v.business_id).length,
  };
}

/** Countries grouped by tour phase, in the brief's order, each sorted by name. */
export function countriesByPhase(countries: TourCountry[]): { phase: TourPhase; countries: TourCountry[] }[] {
  return TOUR_PHASES.map((phase) => ({
    phase,
    countries: countries.filter((c) => c.tour_phase === phase).sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** Clear-gate count for one country, e.g. "3 / 10". Stale passes do not count. */
export function readiness(checks: TourCheck[], now: Date = new Date()): { clear: number; stale: number; failed: number; of: number } {
  const byGate = new Map(checks.map((c) => [c.gate, c]));
  let clear = 0, stale = 0, failed = 0;
  for (const g of TOUR_GATES) {
    const s = gateState(byGate.get(g), now);
    if (s === 'clear') clear++;
    else if (s === 'stale') stale++;
    else if (s === 'failed') failed++;
  }
  return { clear, stale, failed, of: TOUR_GATES.length };
}
