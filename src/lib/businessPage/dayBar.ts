import {
  parseOpeningHours, isOpenAtInZone, dayAndMinutesInZone, publicOpenState, type OpenStateInput,
} from '../openingHours';

/** Matches the default `publicOpenState` uses. */
const DEFAULT_ZONE = 'Africa/Lagos';
const STEP = 15;
const DAY = 24 * 60;

export interface DayBarData {
  /** Open stretches of today, as percentages of the day. */
  segments: { start: number; end: number }[];
  nowPct: number;
  /** The business's own clock, e.g. "14:05". */
  clock: string;
}

/**
 * Today, midnight to midnight, on the business's own clock.
 *
 * Null when the hours are not known: an empty bar would read as "closed all
 * day". Sampled every quarter hour, so trading past midnight and split days
 * come out right without a second copy of the timetable rules.
 */
export function dayBar(b: OpenStateInput, now: Date): DayBarData | null {
  const hours = parseOpeningHours(b.opening_hours || b.hours || '');
  if (!hours) return null;
  const zone = b.timezone || DEFAULT_ZONE;
  const { minutes } = dayAndMinutesInZone(now, zone);
  const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const nowPct = (minutes / DAY) * 100;

  // A holiday or an owner's "closed today" overrules the timetable for the day.
  const state = publicOpenState(b, now);
  const overruled = state.kind === 'closed'
    && (state.detail.startsWith('Closed for') || isOpenAtInZone(hours, now, zone));
  if (overruled) return { segments: [], nowPct, clock };

  const midnight = now.getTime() - minutes * 60_000;
  const segments: DayBarData['segments'] = [];
  for (let m = 0; m < DAY; m += STEP) {
    if (!hours.alwaysOpen && !isOpenAtInZone(hours, new Date(midnight + m * 60_000), zone)) continue;
    const start = (m / DAY) * 100;
    const end = ((m + STEP) / DAY) * 100;
    const last = segments[segments.length - 1];
    if (last && Math.abs(last.end - start) < 0.001) last.end = end;
    else segments.push({ start, end });
  }
  return { segments, nowPct, clock };
}
