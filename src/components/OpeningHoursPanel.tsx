import { Clock, AlertCircle } from 'lucide-react';
import {
  parseOpeningHours, isOpenAt, nextChange, formatClock, WEEKDAY_FULL,
  isOpenAtInZone, nextChangeInZone, dayAndMinutesInZone, type OpenState,
} from '../lib/openingHours';

// The week's opening hours, with today highlighted and the next open/close time.
//
// Reads the business's OWN stored hours. When the text can't be parsed we say so
// rather than showing a guess — a confident "Open Now" that's wrong sends
// someone to a closed shop, which costs more trust than an honest blank.
//
// When `timeZone` (IANA, e.g. "Africa/Lagos") is supplied, "Open now", today
// and the next change are all evaluated against the business's local clock
// instead of the viewer's.

export default function OpeningHoursPanel({
  hours,
  timeZone,
  className = '',
  showLiveState = true,
  state,
}: {
  hours?: string | null;
  /**
   * false for a saved copy of the profile (src/lib/snapshot): the week's
   * hours are still worth showing, "Open now" computed from them is not.
   */
  showLiveState?: boolean;
  /**
   * The page's own answer from `publicOpenState`. The timetable alone does not
   * know about holidays or an owner's "closed today", so without this the panel
   * could say "Open now" under a header saying "Closed".
   */
  state?: OpenState;
  /** IANA timezone of the business — makes "Open now" mean their local clock. */
  timeZone?: string | null;
  className?: string;
}) {
  const parsed = parseOpeningHours(hours);
  const now = new Date();
  const today = timeZone ? dayAndMinutesInZone(now, timeZone).day : now.getDay();

  if (!parsed) {
    return (
      <div className={`rounded-xl border border-gray-200 dark:border-gray-700 p-3 ${className}`}>
        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-gray-200">
          <Clock size={13} className="text-gray-400" /> Opening hours
        </p>
        {hours?.trim() ? (
          <>
            <p className="mt-1.5 text-sm text-gray-800 dark:text-gray-100">{hours}</p>
            <p className="mt-1 inline-flex items-start gap-1 text-[10px] text-gray-400">
              <AlertCircle size={11} className="mt-0.5 flex-shrink-0" />
              As written by the business — we can’t confirm whether they’re open right now.
            </p>
          </>
        ) : (
          /*
           * REMOVED 2026-09-15: a branch that rendered "Open 24/7 — assumed"
           * for rows with availability_mode = 'default_24_7'.
           *
           * 3,115 of 3,118 businesses carried that flag and none had confirmed
           * it, so this panel was stating 24-hour opening for 1,669 hospitals,
           * 536 schools and 11 tailors — while the status badge beside it,
           * reading the same row through publicOpenState, said "Hours not
           * confirmed". One screen, two answers, and the confident one was the
           * invented one.
           *
           * There is one answer now, and it is the true one.
           */
          <p className="mt-1.5 text-[11px] text-gray-400">
            This business hasn’t published its hours yet.
          </p>
        )}
      </div>
    );
  }

  const timetableOpen = timeZone ? isOpenAtInZone(parsed, now, timeZone) : isOpenAt(parsed, now);
  const change = timeZone ? nextChangeInZone(parsed, now, timeZone) : nextChange(parsed, now);

  const open = state ? state.kind === 'open' || state.kind === 'closing-soon' : timetableOpen;

  const changeLabel = (() => {
    if (state) return state.detail || null;
    if (parsed.alwaysOpen) return 'Open 24 hours';
    if (!change) return null;
    const when = formatClock(change.minutes);
    if (change.dayOffset === 0) return `${change.kind === 'closes' ? 'Closes' : 'Opens'} ${when}`;
    const dayName = WEEKDAY_FULL[(today + change.dayOffset) % 7];
    const prefix = change.dayOffset === 1 ? 'tomorrow' : dayName;
    return `${change.kind === 'closes' ? 'Closes' : 'Opens'} ${prefix} ${when}`;
  })();

  return (
    <div className={`rounded-xl border border-gray-200 dark:border-gray-700 p-3 ${className}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-gray-200">
          <Clock size={13} className="text-gray-400" /> Opening hours
        </p>
        {showLiveState && <span className="inline-flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${open ? 'bg-green-500' : 'bg-gray-400'}`} aria-hidden="true" />
          <span className={`text-[11px] font-bold ${open ? 'text-green-700 dark:text-green-400' : 'text-gray-500 dark:text-gray-400'}`}>
            {state?.label ?? (open ? 'Open now' : 'Closed')}
          </span>
          {changeLabel && <span className="text-[11px] text-gray-400">· {changeLabel}</span>}
        </span>}
      </div>

      <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-700">
        {/* Monday-first, which is how most of Africa reads a week. */}
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const day = parsed.days[d];
          const isToday = d === today;
          return (
            <li
              key={d}
              className={`flex items-center justify-between gap-3 py-1.5 text-[12px] ${
                isToday ? 'font-bold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              <span>
                {WEEKDAY_FULL[d]}
                {isToday && <span className="ml-1.5 text-[10px] font-semibold text-purple-600 dark:text-purple-400">Today</span>}
              </span>
              <span className={day.open === null ? 'text-gray-400' : 'tabular-nums'}>
                {parsed.alwaysOpen
                  ? '24 hours'
                  : day.open === null || day.close === null
                    ? 'Closed'
                    : `${formatClock(day.open)} – ${formatClock(day.close)}`}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
