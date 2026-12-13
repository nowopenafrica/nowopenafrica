/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/brandPlanner.ts by scripts/sync-brand-social.mjs.
 * Edit the source and run `npm run sync:brand-social`; `npm run verify`
 * fails if this file and its source have drifted.
 *
 * The admin screen and the dispatcher must agree on what may be posted as the
 * brand. Two hand-maintained copies would eventually disagree.
 */

/**
 * Brand planner — how approved posts are given a time on each channel.
 *
 * Pure and import-free: brand-social-planner runs this exact file (generated
 * copy via `npm run sync:brand-social`). It only decides; it never approves
 * anything and never invents content: a slot with no suitable post stays empty.
 */

export type EnginePillar = 'business' | 'advertise' | 'create' | 'africa' | 'community';

/** Existing brand_social_content.pillar values → the five engine pillars. */
export const PILLAR_GROUP: Record<string, EnginePillar> = {
  spotlights: 'business', discovery: 'business', industries: 'business',
  advertise: 'advertise', promote: 'advertise',
  creative: 'create', create: 'create',
  topics: 'africa', africa: 'africa',
  community: 'community', education: 'community', conversion: 'community',
};

export function pillarGroup(pillar: string): EnginePillar {
  return PILLAR_GROUP[pillar] ?? 'community';
}

export interface Slot { channel: string; time: string /* 'HH:MM' Lagos */; weekdays: number[] /* 1=Mon..7 */; formats: string[] }
export interface OpenSlot { channel: string; at: string /* UTC iso */; lagosDay: string; formats: string[] }

const LAGOS_OFFSET_MS = 3_600_000; // WAT is UTC+1 all year, no daylight saving
const DAY_MS = 86_400_000;
const lagosDayOf = (ms: number) => new Date(ms + LAGOS_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Every slot occurrence from `fromIso` (inclusive) to the end of the `days`th
 * Lagos day (the start's own day counts as day 1), in time order.
 */
export function expandSlots(slots: Slot[], fromIso: string, days: number): OpenSlot[] {
  const from = new Date(fromIso).getTime();
  const firstDayStart = new Date(`${lagosDayOf(from)}T00:00:00+01:00`).getTime();
  const end = firstDayStart + days * DAY_MS;
  const out: OpenSlot[] = [];
  for (let d = 0; d < days; d++) {
    const dayStart = firstDayStart + d * DAY_MS;
    const lagosDay = lagosDayOf(dayStart);
    const weekday = ((new Date(dayStart + LAGOS_OFFSET_MS).getUTCDay() + 6) % 7) + 1; // 1 = Monday
    for (const s of slots) {
      if (!s.weekdays.includes(weekday)) continue;
      const m = /^(\d{2}):(\d{2})$/.exec(s.time);
      if (!m) continue;
      const at = dayStart + (Number(m[1]) * 60 + Number(m[2])) * 60_000;
      if (at < from || at >= end) continue;
      out.push({ channel: s.channel, at: new Date(at).toISOString(), lagosDay, formats: s.formats });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at) || a.channel.localeCompare(b.channel));
}

export interface StockItem {
  contentId: string; variantId: string; channel: string; format: string; pillar: string; conversion: boolean;
  datedFor: string | null /* Lagos day */; expiresAt: string | null; lastRunOnChannel: string | null; approvedAt: string;
}
export interface Taken { channel: string; at: string; contentId: string; pillar: string; conversion: boolean }
export interface PlanRules { mix: Record<EnginePillar, number>; sameChannelGapDays: number; maxConversionPerDay: number }

const MIX_WINDOW_DAYS = 7;

/**
 * Assign approved, unscheduled channel versions to open slots.
 *
 * For each open slot in time order, candidates are that channel's items whose
 * format the slot allows, that have not expired, whose date (if any) is this
 * Lagos day, that have not run or been scheduled on this channel within the
 * gap, and that would not exceed the day's conversion cap. Preference:
 *   1. a post dated for this day;
 *   2. the pillar furthest below its share over the trailing 7 days;
 *   3. a post already used on another channel today (units spread across channels);
 *   4. the oldest approval.
 * Slots already holding a post are left alone; a slot with no candidate stays empty.
 */
export function planSlots(open: OpenSlot[], stock: StockItem[], taken: Taken[], rules: PlanRules, _now: Date): { variantId: string; at: string }[] {
  const gapMs = rules.sameChannelGapDays * DAY_MS;
  const placed: Taken[] = [...taken];
  const busy = new Set(taken.map((t) => `${t.channel}|${new Date(t.at).toISOString()}`));
  const used = new Set<string>(); // variant ids placed in this run
  const out: { variantId: string; at: string }[] = [];
  const mixTotal = Object.values(rules.mix).reduce((a, b) => a + b, 0) || 1;

  for (const slot of open) {
    if (busy.has(`${slot.channel}|${slot.at}`)) continue;
    const at = new Date(slot.at).getTime();
    const sameChannel = placed.filter((t) => t.channel === slot.channel);
    const sameDay = placed.filter((t) => lagosDayOf(new Date(t.at).getTime()) === slot.lagosDay);
    const conversionsToday = sameDay.filter((t) => t.conversion).length;

    const candidates = stock.filter((s) => {
      if (used.has(s.variantId) || s.channel !== slot.channel || !slot.formats.includes(s.format)) return false;
      if (s.expiresAt && new Date(s.expiresAt).getTime() <= at) return false;
      if (s.datedFor && s.datedFor !== slot.lagosDay) return false;
      if (s.lastRunOnChannel && at - new Date(s.lastRunOnChannel).getTime() < gapMs) return false;
      if (sameChannel.some((t) => t.contentId === s.contentId && Math.abs(at - new Date(t.at).getTime()) < gapMs)) return false;
      if (s.conversion && conversionsToday >= rules.maxConversionPerDay) return false;
      return true;
    });
    if (!candidates.length) continue;

    // Pillar deficit over the trailing window on this channel.
    const windowStart = at - MIX_WINDOW_DAYS * DAY_MS;
    const recent = sameChannel.filter((t) => { const ms = new Date(t.at).getTime(); return ms >= windowStart && ms <= at; });
    const counts: Record<string, number> = {};
    for (const t of recent) counts[pillarGroup(t.pillar)] = (counts[pillarGroup(t.pillar)] ?? 0) + 1;
    const deficit = (p: EnginePillar) => (rules.mix[p] ?? 0) / mixTotal - (recent.length ? (counts[p] ?? 0) / recent.length : 0);
    const todayContent = new Set(sameDay.filter((t) => t.channel !== slot.channel).map((t) => t.contentId));

    candidates.sort((a, b) =>
      Number(Boolean(b.datedFor)) - Number(Boolean(a.datedFor))
      || deficit(pillarGroup(b.pillar)) - deficit(pillarGroup(a.pillar))
      || Number(todayContent.has(b.contentId)) - Number(todayContent.has(a.contentId))
      || a.approvedAt.localeCompare(b.approvedAt));

    const pick = candidates[0];
    used.add(pick.variantId);
    busy.add(`${slot.channel}|${slot.at}`);
    placed.push({ channel: slot.channel, at: slot.at, contentId: pick.contentId, pillar: pick.pillar, conversion: pick.conversion });
    out.push({ variantId: pick.variantId, at: slot.at });
  }
  return out;
}

/**
 * Consecutive Lagos days, from today, on which every slot of the channel is
 * filled. Today counts by its remaining slots only (the open list starts now).
 */
export function coverageDays(open: OpenSlot[], filledAt: Set<string>, channel: string): number {
  const mine = open.filter((s) => s.channel === channel);
  if (!mine.length) return 0;
  const byDay = new Map<string, OpenSlot[]>();
  for (const s of mine) byDay.set(s.lagosDay, [...(byDay.get(s.lagosDay) ?? []), s]);
  let days = 0;
  for (const day of [...byDay.keys()].sort()) {
    if (!byDay.get(day)!.every((s) => filledAt.has(`${s.channel}|${s.at}`))) break;
    days++;
  }
  return days;
}
