/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/brandMonitor.ts by scripts/sync-brand-social.mjs.
 * Edit the source and run `npm run sync:brand-social`; `npm run verify`
 * fails if this file and its source have drifted.
 *
 * The admin screen and the dispatcher must agree on what may be posted as the
 * brand. Two hand-maintained copies would eventually disagree.
 */

/**
 * Brand monitor — what the media engine emails the founder about.
 *
 * Pure and import-free: brand-social-monitor runs this exact file (generated
 * copy via `npm run sync:brand-social`). It only decides; the function reads
 * the state and sends.
 */

export interface MonitorSnapshot {
  now: Date;
  channels: {
    id: string;
    label: string;
    active: boolean;
    /** The last RECONNECT error on the channel, if it still stands. */
    reconnect: string | null;
    failuresLastHour: number;
    /** Days ahead fully filled; null until the planner reports it. */
    coverageDays: number | null;
    tokenExpiresAt: string | null;
  }[];
  lastTickAt: string | null;
  stopped: boolean;
  reserveAlertDays: number;
}

export interface Alert { key: string; severity: 'urgent' | 'warn'; text: string }

const FAILURE_BURST = 3;
const TOKEN_WARN_DAYS = 7;
const TICK_LATE_MINUTES = 20;
const REPEAT_HOURS = 24;

export function alertsFor(s: MonitorSnapshot): Alert[] {
  const out: Alert[] = [];
  const now = s.now.getTime();
  for (const c of s.channels) {
    if (!c.active) continue;
    if (c.reconnect) {
      out.push({ key: `reconnect:${c.id}`, severity: 'urgent', text: `${c.label} needs reconnecting: ${c.reconnect.replace(/^RECONNECT:\s*/, '')}` });
    }
    if (c.failuresLastHour >= FAILURE_BURST) {
      out.push({ key: `failures:${c.id}`, severity: 'urgent', text: `${c.label} failed ${c.failuresLastHour} times in the last hour.` });
    }
    if (c.coverageDays !== null && c.coverageDays < s.reserveAlertDays) {
      out.push({ key: `coverage:${c.id}`, severity: 'warn', text: `${c.label} has posts for ${c.coverageDays} day${c.coverageDays === 1 ? '' : 's'} ahead (reserve is ${s.reserveAlertDays}). Approve more posts.` });
    }
    if (c.tokenExpiresAt && new Date(c.tokenExpiresAt).getTime() - now < TOKEN_WARN_DAYS * 86_400_000) {
      out.push({ key: `token:${c.id}`, severity: 'warn', text: `${c.label} access expires on ${c.tokenExpiresAt.slice(0, 10)}. Reconnect it before then.` });
    }
  }
  if (!s.stopped && (!s.lastTickAt || now - new Date(s.lastTickAt).getTime() > TICK_LATE_MINUTES * 60_000)) {
    out.push({ key: 'tick-late', severity: 'urgent', text: `The publisher has not run since ${s.lastTickAt ?? 'it was set up'}. Scheduled posts are not going out.` });
  }
  return out;
}

/** The same alert is emailed at most once a day. */
export function shouldSend(_key: string, lastSentAt: string | null, now: Date): boolean {
  if (!lastSentAt) return true;
  return now.getTime() - new Date(lastSentAt).getTime() >= REPEAT_HOURS * 3_600_000;
}

const LAGOS_OFFSET_MS = 3_600_000; // WAT is UTC+1 all year
const lagosDayOf = (d: Date) => new Date(d.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);

/** The daily summary goes once per Lagos day, at or after 07:00 Lagos. */
export function isSummaryTime(now: Date, lastSummaryAt: string | null): boolean {
  const lagosHour = new Date(now.getTime() + LAGOS_OFFSET_MS).getUTCHours();
  if (lagosHour < 7) return false;
  if (!lastSummaryAt) return true;
  return lagosDayOf(new Date(lastSummaryAt)) !== lagosDayOf(now);
}
