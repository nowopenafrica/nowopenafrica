import { holidayOn, localDateInZone, type Holiday } from './holidays.js';
// Parse the free-text opening hours stored on a business row, so a visitor's
// "open now" is based on the business's ACTUAL hours.
//
// Why this exists — a real defect it fixes:
//
// The public profile derived open/closed via loadClockConfig(business), which
// reads the *viewer's* localStorage. A visitor has no clock config for someone
// else's business, so it fell through to defaultAutoHours(category) and the
// badge showed a status invented from the category — a restaurant read "Open"
// because restaurants are usually open at that hour, regardless of whether that
// restaurant was. Meanwhile the real hours sat in business.opening_hours,
// displayed as text further down the page.
//
// A confidently wrong "Open Now" is worse than no badge: someone can travel to a
// closed shop. So when the text can't be parsed this returns null and callers
// must say "hours not confirmed" rather than guess.
//
// Formats seen in real rows, all handled:
//   "Mon–Sat: 9AM–7PM"      en-dash day and time ranges
//   "Mon-Fri: 9AM-6PM"      plain hyphen
//   "Mon–Sun: 8AM–10PM"     full week
//   "Tue–Sun: 4PM–2AM"      OVERNIGHT — spans midnight
//   "Reception open 24/7"   always open, with surrounding words
//   "Daily: 7AM–9PM"        "daily" as a day range
//   "Services: Sun 8AM & 10AM · Midweek Wed 6PM"  NOT opening hours -> null

/** Minutes from midnight, or null when the business is closed that day. */
export interface DayHours {
  open: number | null;
  close: number | null;
}

export interface OpeningHours {
  /** Index 0 = Sunday … 6 = Saturday, matching Date#getDay. */
  days: DayHours[];
  alwaysOpen: boolean;
  /** The original text, so the UI can show what was parsed. */
  source: string;
}

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const closedWeek = (): DayHours[] => DAY_NAMES.map(() => ({ open: null, close: null }));

function dayIndex(token: string): number | null {
  const t = token.trim().toLowerCase().slice(0, 3);
  const i = DAY_NAMES.indexOf(t);
  return i >= 0 ? i : null;
}

/** "9AM" | "10:30PM" | "17:00" -> minutes from midnight. */
function parseTime(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(/\s+/g, '');
  const m = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/.exec(t);
  if (!m) return null;
  let hour = Number(m[1]);
  const mins = m[2] ? Number(m[2]) : 0;
  const suffix = m[3];
  if (hour > 23 || mins > 59) return null;
  if (suffix === 'pm' && hour < 12) hour += 12;
  if (suffix === 'am' && hour === 12) hour = 0;
  // Without am/pm we take the number as 24-hour, which is what "17:00" means.
  return hour * 60 + mins;
}

/** Inclusive day span, wrapping across the week ("Fri–Mon"). */
function daySpan(from: number, to: number): number[] {
  const out: number[] = [];
  let i = from;
  for (let guard = 0; guard < 7; guard++) {
    out.push(i);
    if (i === to) break;
    i = (i + 1) % 7;
  }
  return out;
}

/**
 * Parse the stored text. Returns null when nothing time-like can be found —
 * callers must then present the hours as unknown, never as open or closed.
 */
export function parseOpeningHours(text: string | null | undefined): OpeningHours | null {
  const src = (text ?? '').trim();
  if (!src) return null;

  const lower = src.toLowerCase();

  // 24/7 — often wrapped in words ("Reception open 24/7").
  if (/24\s*\/\s*7|24hrs|24 hours|always open/.test(lower)) {
    return { days: DAY_NAMES.map(() => ({ open: 0, close: 24 * 60 })), alwaysOpen: true, source: src };
  }

  const days = closedWeek();
  let matched = 0;

  // Each clause looks like "<days>: <start>-<end>", separated by , ; or ·
  for (const clause of src.split(/[,;·|]/)) {
    const c = clause.trim();
    if (!c) continue;

    // Times first — a clause without a time range isn't opening hours.
    const timeMatch = /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*[–—-]\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i.exec(c);
    if (!timeMatch) continue;
    const open = parseTime(timeMatch[1]);
    const close = parseTime(timeMatch[2]);
    if (open === null || close === null) continue;

    // Days: the part before the times. "Daily"/"Everyday" means the whole week.
    const dayPart = c.slice(0, timeMatch.index);
    let targets: number[];
    if (/daily|every\s*day|all week/i.test(dayPart)) {
      targets = [0, 1, 2, 3, 4, 5, 6];
    } else {
      const range = /([a-z]{3,9})\s*[–—-]\s*([a-z]{3,9})/i.exec(dayPart);
      if (range) {
        const a = dayIndex(range[1]);
        const b = dayIndex(range[2]);
        targets = a !== null && b !== null ? daySpan(a, b) : [];
      } else {
        // One or more single days ("Sat 10AM-4PM", "Mon & Wed ...")
        targets = (dayPart.match(/[a-z]{3,9}/gi) ?? [])
          .map(dayIndex)
          .filter((d): d is number => d !== null);
      }
      // A bare time range with no day names applies to every day.
      if (!targets.length && !dayPart.replace(/[^a-z]/gi, '')) targets = [0, 1, 2, 3, 4, 5, 6];
    }
    if (!targets.length) continue;

    for (const d of targets) days[d] = { open, close };
    matched++;
  }

  if (!matched) return null;
  return { days, alwaysOpen: false, source: src };
}

// --- Writing hours back out --------------------------------------------------
//
// The inverse of parseOpeningHours, for the owner-facing editor. Everything the
// editor saves goes through here, so a business can no longer end up with hours
// this module can't read back — which is what left profiles showing "hours not
// confirmed" and the directory unable to filter them.

/** Week in reading order, paired with the Date#getDay index each label means. */
const WEEK_ORDER: readonly { index: number; label: string }[] = [
  { index: 1, label: 'Mon' }, { index: 2, label: 'Tue' }, { index: 3, label: 'Wed' },
  { index: 4, label: 'Thu' }, { index: 5, label: 'Fri' }, { index: 6, label: 'Sat' },
  { index: 0, label: 'Sun' },
];

/** Minutes from midnight -> "9AM" / "9:30AM" / "12PM", the style already stored. */
export function minutesToLabel(mins: number): string {
  const total = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, '0')}${suffix}`;
}

/**
 * Render a week back to the stored text, collapsing consecutive days that share
 * hours ("Mon–Fri: 9AM–6PM · Sat: 10AM–4PM"). Closed days are simply left out.
 * Returns '' when nothing is open, which callers store as "not set" rather than
 * as "closed all week".
 */
export function formatOpeningHours(days: DayHours[], alwaysOpen = false): string {
  if (alwaysOpen) return 'Open 24/7';

  type Run = { from: string; to: string; open: number; close: number; endPos: number };
  const runs: Run[] = [];
  WEEK_ORDER.forEach(({ index, label }, pos) => {
    const d = days[index];
    if (!d || d.open === null || d.close === null) return;
    const last = runs[runs.length - 1];
    // Merge only into an unbroken run — a closed day in between must split it.
    if (last && last.open === d.open && last.close === d.close && last.endPos === pos - 1) {
      last.to = label;
      last.endPos = pos;
      return;
    }
    runs.push({ from: label, to: label, open: d.open, close: d.close, endPos: pos });
  });

  return runs
    .map((r) => {
      const dayPart = r.from === r.to ? r.from : `${r.from}–${r.to}`;
      return `${dayPart}: ${minutesToLabel(r.open)}–${minutesToLabel(r.close)}`;
    })
    .join(' · ');
}

/** "HH:MM" (what <input type="time"> gives) -> minutes from midnight. */
export function timeInputToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Minutes from midnight -> "HH:MM" for <input type="time">. */
export function minutesToTimeInput(mins: number): string {
  const total = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** A blank week, for an owner who hasn't set hours yet. */
export const emptyWeek = (): DayHours[] => closedWeek();

/** True when `close` is at or before `open`, i.e. the shift crosses midnight. */
const isOvernight = (d: DayHours): boolean =>
  d.open !== null && d.close !== null && d.close <= d.open;

/**
 * Is the business open at `now`?
 *
 * Handles overnight shifts in both directions: at 1AM a "4PM–2AM" entry for
 * YESTERDAY still counts as open, which a same-day-only check gets wrong.
 */
export function isOpenAt(h: OpeningHours, now: Date): boolean {
  if (h.alwaysOpen) return true;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const today = h.days[now.getDay()];
  if (today.open !== null && today.close !== null) {
    if (isOvernight(today)) {
      if (minutes >= today.open) return true;
    } else if (minutes >= today.open && minutes < today.close) {
      return true;
    }
  }
  // Yesterday's overnight shift may still be running.
  const yesterday = h.days[(now.getDay() + 6) % 7];
  if (isOvernight(yesterday) && yesterday.close !== null && minutes < yesterday.close) return true;
  return false;
}

export interface NextChange {
  kind: 'opens' | 'closes';
  /** Minutes from midnight of the day it happens. */
  minutes: number;
  /** 0 = today, 1 = tomorrow, … */
  dayOffset: number;
}

/**
 * When does the state next flip? Powers "Closes 8:00 PM" / "Opens Mon 9:00 AM".
 * Returns null for always-open, or when no day has hours.
 */
export function nextChange(h: OpeningHours, now: Date): NextChange | null {
  if (h.alwaysOpen) return null;
  const minutes = now.getHours() * 60 + now.getMinutes();

  if (isOpenAt(h, now)) {
    const today = h.days[now.getDay()];
    if (today.close !== null && today.open !== null) {
      if (isOvernight(today) && minutes >= today.open) {
        return { kind: 'closes', minutes: today.close, dayOffset: 1 };
      }
      if (!isOvernight(today) && minutes < today.close) {
        return { kind: 'closes', minutes: today.close, dayOffset: 0 };
      }
    }
    // Being open on yesterday's overnight shift.
    const yesterday = h.days[(now.getDay() + 6) % 7];
    if (isOvernight(yesterday) && yesterday.close !== null) {
      return { kind: 'closes', minutes: yesterday.close, dayOffset: 0 };
    }
    return null;
  }

  // Closed: find the next opening within a week.
  for (let offset = 0; offset < 8; offset++) {
    const d = h.days[(now.getDay() + offset) % 7];
    if (d.open === null) continue;
    if (offset === 0 && d.open <= minutes) continue;
    return { kind: 'opens', minutes: d.open, dayOffset: offset };
  }
  return null;
}

// --- Timezone-aware evaluation ---------------------------------------------------
//
// A business in Lagos and one in Nairobi share the same instant but not the same
// local clock. `isOpenAt`/`nextChange` above read the *viewer's* wall clock,
// which is right for an owner's own dashboard but wrong on the public profile
// and directory. These functions resolve the business's IANA timezone (e.g.
// "Africa/Lagos") so "open now" means the local time where the business stands.
//
// The platform is Africa-first, so when a business hasn't recorded a timezone we
// fall back to Lagos — the stated home — rather than the viewer's location.
export const DEFAULT_BUSINESS_TIMEZONE = 'Africa/Lagos';

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = zoneFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    zoneFormatters.set(timeZone, fmt);
  }
  return fmt;
}

export interface ZoneTime {
  /** 0 = Sunday … 6 = Saturday, in the business's own timezone. */
  day: number;
  /** Minutes from midnight, in the business's own timezone. */
  minutes: number;
}

/** Local day + minutes for `now`, evaluated in `timeZone` (IANA name). */
export function dayAndMinutesInZone(now: Date, timeZone: string): ZoneTime {
  let day = 0;
  let hour = 0;
  let minute = 0;
  for (const part of zoneFormatter(timeZone).formatToParts(now)) {
    if (part.type === 'weekday') day = dayIndex(part.value) ?? 0;
    else if (part.type === 'hour') hour = Number(part.value);
    else if (part.type === 'minute') minute = Number(part.value);
  }
  return { day, minutes: hour * 60 + minute };
}

/** Same contract as `isOpenAt`, but the day/minute come from the business's timezone. */
export function isOpenAtInZone(h: OpeningHours, now: Date, timeZone: string): boolean {
  if (h.alwaysOpen) return true;
  const { day, minutes } = dayAndMinutesInZone(now, timeZone);
  const today = h.days[day];
  if (today.open !== null && today.close !== null) {
    if (isOvernight(today)) {
      if (minutes >= today.open) return true;
    } else if (minutes >= today.open && minutes < today.close) {
      return true;
    }
  }
  // Yesterday's overnight shift may still be running in the business's zone.
  const yesterday = h.days[(day + 6) % 7];
  if (isOvernight(yesterday) && yesterday.close !== null && minutes < yesterday.close) return true;
  return false;
}

/** Same contract as `nextChange`, but for the business's timezone. */
export function nextChangeInZone(h: OpeningHours, now: Date, timeZone: string): NextChange | null {
  if (h.alwaysOpen) return null;
  const { day, minutes } = dayAndMinutesInZone(now, timeZone);

  if (isOpenAtInZone(h, now, timeZone)) {
    const today = h.days[day];
    if (today.close !== null && today.open !== null) {
      if (isOvernight(today) && minutes >= today.open) {
        return { kind: 'closes', minutes: today.close, dayOffset: 1 };
      }
      if (!isOvernight(today) && minutes < today.close) {
        return { kind: 'closes', minutes: today.close, dayOffset: 0 };
      }
    }
    // Being open on yesterday's overnight shift, in the business's zone.
    const yesterday = h.days[(day + 6) % 7];
    if (isOvernight(yesterday) && yesterday.close !== null) {
      return { kind: 'closes', minutes: yesterday.close, dayOffset: 0 };
    }
    return null;
  }

  // Closed: find the next opening within a week, in the business's zone.
  for (let offset = 0; offset < 8; offset++) {
    const d = h.days[(day + offset) % 7];
    if (d.open === null) continue;
    if (offset === 0 && d.open <= minutes) continue;
    return { kind: 'opens', minutes: d.open, dayOffset: offset };
  }
  return null;
}

/** "9:00 AM" from minutes-from-midnight. */
export function formatClock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${suffix}`;
}

export const WEEKDAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// --- Public open / closed ------------------------------------------------------
//
// One implementation, shared by the app and by the server-rendered profile.
// It deliberately takes a minimal shape rather than the Business type: this
// module has no dependencies, and a Vercel function must be able to import it
// without dragging in the app.

/** The only fields the state depends on. */
export interface OpenStateInput {
  opening_hours?: string | null;
  hours?: string | null;
  timezone?: string | null;
  open_status?: 'open' | 'closed' | null;
  /**
   * When the manual override was set. An override with no timestamp is treated
   * as stale — see `overrideStillApplies`.
   */
  open_status_set_at?: string | null;
  /** ISO-3166 alpha-2, for the holiday calendar. Defaults to Nigeria. */
  country?: string | null;
  /** The business trades on public holidays and has said so. */
  opens_on_holidays?: boolean | null;
  /** Announced lunar / one-off holidays, supplied rather than guessed. */
  extra_holidays?: Holiday[] | null;
  /**
   * Business Intelligence (20260911000000): how the shown hours were produced.
   * 'default_24_7' means NowOpen's safe default — unclaimed and no hours. A
   * listing that is never closed is "open", so the public state is open, with
   * the detail line signalling the platform default rather than an owner.
   * 'confirmed' together with is_24_hours implies an owner/source confirmed
   * 24/7, which may also render as open.
   */
  availability_mode?: 'derived' | 'confirmed' | 'default_24_7' | 'not_set' | null;
  /** Whether a default "24/7" has been confirmed by the owner/verified source. */
  is_24_hours?: boolean | null;
  is_24_hours_confirmed?: boolean | null;
}

/**
 * Does an owner's manual override still count?
 *
 * THE BUG THIS FIXES. `open_status === 'closed'` short-circuited the schedule
 * with no expiry of any kind, so an owner who marked themselves closed once —
 * for one afternoon, a year ago — appeared closed forever. Neither they nor a
 * customer got any signal, and it is the single most damaging state a listing
 * can be stuck in: permanently telling customers not to come.
 *
 * The rule is "closed today", not "closed until further notice": an override
 * applies only on the local day it was set. That is what an owner tapping the
 * button actually means, it needs no scheduler to clean up, and it heals
 * itself overnight.
 *
 * An override with NO timestamp still applies, and that default was chosen
 * against the tidier alternative for a measured reason: production has exactly
 * one business carrying `open_status = 'closed'` and no `open_status_set_at`
 * column yet. Treating a missing timestamp as expired would have silently
 * reopened a listing whose owner had deliberately marked it closed — trading a
 * latent bug for an active one. Nothing in the app writes `open_status` today,
 * so the permanent-closure risk is not yet live; the migration adds the column
 * so that every override written from now on expires on its own.
 */
export function overrideStillApplies(
  setAt: string | null | undefined,
  now: Date,
  timeZone: string,
): boolean {
  if (setAt === undefined || setAt === null) return true;
  if (!setAt) return true;
  const when = new Date(setAt);
  if (Number.isNaN(when.getTime())) return false;
  return localDateInZone(when, timeZone) === localDateInZone(now, timeZone);
}

export interface OpenState {
  /** 'open' | 'closing-soon' | 'closed' | 'unknown' */
  kind: 'open' | 'closing-soon' | 'closed' | 'unknown';
  label: string;
  /** The second line: "Open until 8:00 PM", "Opens Monday 9:00 AM". */
  detail: string;
}

/** Under this many minutes to closing counts as closing soon. */
export const CLOSING_SOON_MINUTES = 60;

/**
 * The state to print, in the business's OWN timezone.
 *
 * "Closing soon" is a distinct state rather than a shade of open because it is
 * the one that changes a customer's behaviour — it is the difference between
 * setting off now and going tomorrow.
 *
 * An owner's manual override wins over the schedule, since a business that has
 * shut early knows something the timetable does not. But it cannot invent a
 * time, so the detail line falls back to the schedule's wording.
 */
export function publicOpenState(b: OpenStateInput, now: Date = new Date()): OpenState {
  const text = b.opening_hours || b.hours || '';
  const hours: OpeningHours | null = parseOpeningHours(text);
  const zone = b.timezone || DEFAULT_BUSINESS_TIMEZONE;

  // An override only speaks for the day it was set. See overrideStillApplies.
  const override = overrideStillApplies(b.open_status_set_at, now, zone) ? b.open_status : null;

  if (override === 'closed') {
    return { kind: 'closed', label: 'Closed', detail: nextOpenDetail(hours, zone, now) };
  }

  /*
   * A public holiday closes a business that has not said it trades through it.
   * Checked after the override — an owner who says "we are open today" knows
   * more than the calendar — and before the schedule, which has no concept of
   * Christmas.
   *
   * Only a business with a timetable can be closed by one. On Boxing Day 2026
   * 14,859 of 14,871 listings had no hours, and this rule told visitors every
   * one of them was closed. "Open 24/7" is a claim about every day, so it
   * stands too. The Nigerian calendar is assumed only in Nigeria's timezone.
   */
  const country = b.country || (zone === DEFAULT_BUSINESS_TIMEZONE ? 'NG' : '');
  if (override !== 'open' && !b.opens_on_holidays && hours && !hours.alwaysOpen) {
    const holiday = holidayOn(now, zone, country, b.extra_holidays ?? []);
    if (holiday) {
      return {
        kind: 'closed',
        label: 'Closed',
        detail: `Closed for ${holiday.name}`,
      };
    }
  }

  if (!hours) {
    if (override === 'open') return { kind: 'open', label: 'Open now', detail: '' };
    /*
     * The 24/7 DEFAULT: an unclaimed business with no recorded hours never has
     * a closed state, so the one answer the platform exists to give is "open".
* Honesty lives in the detail line — "default" calls out that it is
      * NowOpen's safe default, not something the owner ever said. That is the
      * whole difference between this label and the confirmed one below.
      */
    /*
     * THE 24/7 DEFAULT NO LONGER ANSWERS "OPEN". REMOVED 2026-09-15.
     *
     * It used to return { kind: 'open', label: 'Open now',
     * detail: 'Open 24 hours · default' } for any business carrying
     * availability_mode = 'default_24_7' without confirmation, on the reasoning
     * that a directory named NowOpen should give the answer it exists to give.
     *
     * MEASURED IN PRODUCTION 2026-09-15:
     *   availability_mode = 'default_24_7'      3,115 of 3,118 businesses
     *   is_24_hours_confirmed = true                0
     *   any opening-hours text at all                3
     *
     * So the platform told every visitor that 1,669 hospitals, 536 schools and
     * 11 tailors were open, at every hour of every day, on the strength of a
     * column default. /open-now — the page the product is named after —
     * returned all 3,115 at three in the morning, which made it not a feature
     * but a list of everything.
     *
     * Two further consequences made it untenable rather than merely generous:
     *
     *   1. The server-rendered profile said "Hours not confirmed" because its
     *      SELECT does not carry availability_mode, while the app said "Open
     *      now" for the same business. A crawler and a person were being told
     *      different things about the same fact.
     *   2. It is an availability claim with no evidence behind it, on a real
     *      named business, which the founder's own rule forbids in the same
     *      words used here: opening hours are "verified or explicitly 'hours
     *      not confirmed'".
     *
     * "Hours not confirmed" is a worse headline and a true one. Someone can no
     * longer travel to a closed hospital because a default said it was open,
     * and the gap is now visible where it can be fixed: /open-now asks for the
     * hours instead of inventing them, which is also the only thing that makes
     * that page mean anything.
     *
     * A CONFIRMED 24/7 still renders open — see immediately below. The
     * difference between the two branches is the whole point: one is something
     * a business said, the other is something nobody said.
     */
    // An owner/source CONFIRMED 24/7 but no hour text exists: safe to render open.
    if (b.is_24_hours && b.is_24_hours_confirmed) {
      return { kind: 'open', label: 'Open now', detail: 'Open 24 hours' };
    }
    return { kind: 'unknown', label: 'Hours not confirmed', detail: '' };
  }

  if (hours.alwaysOpen) return { kind: 'open', label: 'Open now', detail: 'Open 24 hours' };

  const open = override === 'open' || isOpenAtInZone(hours, now, zone);
  if (!open) return { kind: 'closed', label: 'Closed', detail: nextOpenDetail(hours, zone, now) };

  const change = nextChangeInZone(hours, now, zone);
  if (change?.kind === 'closes' && change.dayOffset === 0) {
    const mins = minutesUntil(change.minutes, now, zone);
    if (mins !== null && mins <= CLOSING_SOON_MINUTES) {
      return {
        kind: 'closing-soon',
        label: 'Closing soon',
        detail: `Closes in ${mins} minute${mins === 1 ? '' : 's'}`,
      };
    }
    return { kind: 'open', label: 'Open now', detail: `Open until ${formatClock(change.minutes)}` };
  }
  return { kind: 'open', label: 'Open now', detail: '' };
}

function nextOpenDetail(hours: OpeningHours | null, zone: string, now: Date): string {
  if (!hours) return '';
  const change = nextChangeInZone(hours, now, zone);
  if (!change || change.kind !== 'opens') return '';
  if (change.dayOffset === 0) return `Opens at ${formatClock(change.minutes)}`;
  if (change.dayOffset === 1) return `Opens tomorrow at ${formatClock(change.minutes)}`;
  const day = WEEKDAY_FULL[(nowDayInZone(now, zone) + change.dayOffset) % 7];
  return `Opens ${day} at ${formatClock(change.minutes)}`;
}

function nowDayInZone(now: Date, zone: string): number {
  try {
    const label = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: zone }).format(now);
    const i = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(label);
    return i >= 0 ? i : now.getDay();
  } catch {
    return now.getDay();
  }
}

/** Minutes from now until a time-of-day, in the business's zone. */
function minutesUntil(targetMinutes: number, now: Date, zone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zone,
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value);
    const m = Number(parts.find((p) => p.type === 'minute')?.value);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    const diff = targetMinutes - (h * 60 + m);
    return diff >= 0 ? diff : null;
  } catch {
    return null;
  }
}

