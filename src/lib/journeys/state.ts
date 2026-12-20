// Where someone is in their NowOpen journey, remembered without a new table.
//
// Signed out: localStorage key `nowopen_journey` on this device only.
// Signed in: the same object in the person's own auth user_metadata under
// `nowopen_journey`, which only they (and the service role) can read or write.
// No migration, no new RLS surface, and it follows them to another device.
//
// The pure functions (parse, merge, apply) are what the tests cover; the two
// I/O helpers at the bottom never throw.

import type { IntentId, Milestone } from './config';
import { JOURNEYS } from './config';

export const JOURNEY_STORAGE_KEY = 'nowopen_journey';
export const JOURNEY_META_KEY = 'nowopen_journey';
export const JOURNEY_CHANGED_EVENT = 'nowopen:journey-changed';

export interface JourneyState {
  /** First time this device (or account) saw the site, ISO. */
  firstSeenAt: string | null;
  /** The welcome band was closed with "Skip introduction" or after picking. */
  welcomeDone: boolean;
  intent: IntentId | null;
  tourDone: boolean;
  checklistDismissed: boolean;
  /** Actions that succeeded, with when. Never a page view. */
  milestones: Partial<Record<Milestone, string>>;
}

export const EMPTY_JOURNEY: JourneyState = {
  firstSeenAt: null,
  welcomeDone: false,
  intent: null,
  tourDone: false,
  checklistDismissed: false,
  milestones: {},
};

const MILESTONES: readonly Milestone[] = ['contacted_business', 'requested_placement', 'requested_creative'];
const INTENTS = new Set<string>(JOURNEYS.map((j) => j.id));

function isoOrNull(v: unknown): string | null {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null;
}

/** Anything at all in, a valid state out. Unknown keys and bad values are dropped. */
export function parseJourney(raw: unknown): JourneyState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_JOURNEY, milestones: {} };
  const r = raw as Record<string, unknown>;
  const milestones: JourneyState['milestones'] = {};
  if (r.milestones && typeof r.milestones === 'object') {
    for (const m of MILESTONES) {
      const at = isoOrNull((r.milestones as Record<string, unknown>)[m]);
      if (at) milestones[m] = at;
    }
  }
  return {
    firstSeenAt: isoOrNull(r.firstSeenAt),
    welcomeDone: r.welcomeDone === true,
    intent: typeof r.intent === 'string' && INTENTS.has(r.intent) ? (r.intent as IntentId) : null,
    tourDone: r.tourDone === true,
    checklistDismissed: r.checklistDismissed === true,
    milestones,
  };
}

function earlier(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) <= Date.parse(b) ? a : b;
}

/**
 * Combine the device copy with the account copy on sign-in.
 *
 * Done-ness only ever moves forward (a tour finished on the phone stays
 * finished on the laptop). The account's chosen intent wins over the device's,
 * since it is the more deliberate record; the device's fills it if empty.
 */
export function mergeJourney(device: JourneyState, account: JourneyState): JourneyState {
  const milestones: JourneyState['milestones'] = { ...account.milestones };
  for (const m of MILESTONES) {
    const at = earlier(device.milestones[m] ?? null, account.milestones[m] ?? null);
    if (at) milestones[m] = at;
  }
  return {
    firstSeenAt: earlier(device.firstSeenAt, account.firstSeenAt),
    welcomeDone: device.welcomeDone || account.welcomeDone,
    intent: account.intent ?? device.intent,
    tourDone: device.tourDone || account.tourDone,
    checklistDismissed: device.checklistDismissed || account.checklistDismissed,
    milestones,
  };
}

export function sameJourney(a: JourneyState, b: JourneyState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Who is this, for the purpose of what we show first. */
export type VisitorKind = 'new' | 'returning';

export function visitorKind(s: JourneyState): VisitorKind {
  return s.firstSeenAt && s.welcomeDone ? 'returning' : 'new';
}

// ---- I/O (never throws) ---------------------------------------------------

export function readDeviceJourney(): JourneyState {
  try {
    const raw = localStorage.getItem(JOURNEY_STORAGE_KEY);
    return parseJourney(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...EMPTY_JOURNEY, milestones: {} };
  }
}

export function writeDeviceJourney(s: JourneyState): void {
  try {
    localStorage.setItem(JOURNEY_STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* Private mode or full storage: the journey simply is not remembered. */
  }
  try {
    window.dispatchEvent(new CustomEvent(JOURNEY_CHANGED_EVENT));
  } catch {
    /* No window (tests, SSR). */
  }
}
