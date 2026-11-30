/**
 * Content Command Centre: the production layer on top of Brand Social.
 *
 * A production record (brand_social_production) follows one piece of content from idea to analysis.
 * Its stage is for the team; it never approves or publishes anything. Publishing still needs
 * brand_social_content.status = 'approved', set through the existing guard.
 *
 * Every date here is a Lagos calendar day (the brand's timezone), never the viewer's device day.
 */

export const BRAND_TZ = 'Africa/Lagos';

export const STAGES = [
  'idea', 'research', 'concept_approved', 'script_writing', 'script_approved', 'production_ready',
  'recording', 'editing', 'internal_review', 'business_approval', 'final_approval',
  'scheduled', 'published', 'analysis_complete',
] as const;
export type Stage = typeof STAGES[number];

export const STAGE_LABEL: Record<Stage, string> = {
  idea: 'Idea', research: 'Research', concept_approved: 'Concept approved', script_writing: 'Script writing',
  script_approved: 'Script approved', production_ready: 'Production ready', recording: 'Recording', editing: 'Editing',
  internal_review: 'Internal review', business_approval: 'Business approval', final_approval: 'Final approval',
  scheduled: 'Scheduled', published: 'Published', analysis_complete: 'Analysis complete',
};

/** Board columns. Each stage belongs to exactly one. */
export const COLUMNS = [
  { id: 'plan', label: 'Plan', stages: ['idea', 'research', 'concept_approved'] },
  { id: 'script', label: 'Script', stages: ['script_writing', 'script_approved'] },
  { id: 'shoot', label: 'Shoot', stages: ['production_ready', 'recording'] },
  { id: 'edit', label: 'Edit and approve', stages: ['editing', 'internal_review', 'business_approval', 'final_approval'] },
  { id: 'out', label: 'Out', stages: ['scheduled', 'published', 'analysis_complete'] },
] as const satisfies readonly { id: string; label: string; stages: readonly Stage[] }[];
export type ColumnId = typeof COLUMNS[number]['id'];

export function columnOf(stage: Stage): ColumnId {
  const col = COLUMNS.find((c) => (c.stages as readonly Stage[]).includes(stage));
  if (!col) throw new Error(`Unknown stage ${stage}`);
  return col.id;
}

export function isStage(v: unknown): v is Stage {
  return typeof v === 'string' && (STAGES as readonly string[]).includes(v);
}

/** Lagos calendar day (YYYY-MM-DD) for an instant. */
export function lagosDay(at: Date | string): string {
  const d = typeof at === 'string' ? new Date(at) : at;
  return new Intl.DateTimeFormat('en-CA', { timeZone: BRAND_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/**
 * Overdue = the deadline day has passed in Lagos and the work is not yet out of the door
 * (scheduled or later). No deadline is never overdue.
 */
export function isOverdue(stage: Stage, deadline: string | null | undefined, now: Date = new Date()): boolean {
  if (!deadline) return false;
  if (STAGES.indexOf(stage) >= STAGES.indexOf('scheduled')) return false;
  return deadline < lagosDay(now);
}

/** The concept title is the first part of the draft's review note: "CC-W01-MON: Meet the NowOpen Guy. Needs filming…" */
export function conceptTitle(reviewNote: string | null | undefined, fallback = 'Untitled'): string {
  const m = /^CC-W\d{2}-[A-Z]{3}:\s*(.+?)\.\s+(?:Needs|Moved|Screen|Not)\b/.exec(reviewNote ?? '');
  if (m) return m[1];
  const n = /^CC-W\d{2}-[A-Z]{3}:\s*([^.]+)/.exec(reviewNote ?? '');
  return n ? n[1].trim() : fallback;
}

/** Concept code from the draft's evidence ("Content Command Centre concept CC-W01-MON (…)"). */
export function conceptCode(evidence: string | null | undefined): string | null {
  const m = /\bCC-W\d{2}-[A-Z]{3}\b/.exec(evidence ?? '');
  return m ? m[0] : null;
}

export interface CalendarItem { id: string; plannedAt: string | null; weekNo: number | null }

/** Group items by campaign week, then by Lagos day, both sorted. Items with no week go under 0. */
export function calendarWeeks<T extends CalendarItem>(items: T[]): { week: number; days: { day: string; items: T[] }[] }[] {
  const weeks = new Map<number, Map<string, T[]>>();
  for (const it of items) {
    const w = it.weekNo ?? 0;
    const day = it.plannedAt ? lagosDay(it.plannedAt) : 'unscheduled';
    if (!weeks.has(w)) weeks.set(w, new Map());
    const days = weeks.get(w)!;
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(it);
  }
  return [...weeks.entries()].sort((a, b) => a[0] - b[0]).map(([week, days]) => ({
    week,
    days: [...days.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, list]) => ({
      day, items: list.sort((a, b) => (a.plannedAt ?? '').localeCompare(b.plannedAt ?? '')),
    })),
  }));
}

/** "Tue 1 Dec" for a Lagos day string. */
export function dayLabel(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 'Not scheduled';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
    .format(new Date(`${day}T12:00:00Z`));
}

export interface StageCount { column: ColumnId; label: string; count: number }
export function columnCounts(stages: Stage[]): StageCount[] {
  return COLUMNS.map((c) => ({ column: c.id, label: c.label, count: stages.filter((s) => columnOf(s) === c.id).length }));
}

// ── Performance (phase 6) ─────────────────────────────────────────────────────

export interface PostMetric {
  platform: 'facebook' | 'instagram';
  reach: number | null; views: number | null; likes: number | null; comments: number | null;
  shares: number | null; saves: number | null; clicks: number | null;
}

/** Likes + comments + shares + saves per person reached. Null when reach is unknown or zero. */
export function engagementRate(m: PostMetric): number | null {
  if (!m.reach || m.reach <= 0) return null;
  const acts = (m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) + (m.saves ?? 0);
  return acts / m.reach;
}

export interface GroupSummary {
  key: string; posts: number; withReach: number; avgReach: number | null; bestReach: number | null;
  views: number; likes: number; comments: number; shares: number; saves: number; engagement: number | null;
}

/**
 * Group posts and summarise them. Averages only count posts that have a reach figure, so a
 * platform that reports nothing never drags a series down to a fake zero. Sorted by average reach.
 */
export function summarise<T extends PostMetric>(rows: T[], keyOf: (r: T) => string): GroupSummary[] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const k = keyOf(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const out: GroupSummary[] = [];
  for (const [key, list] of groups) {
    const reached = list.filter((r) => typeof r.reach === 'number' && r.reach > 0);
    const sum = (f: (r: T) => number | null) => list.reduce((a, r) => a + (f(r) ?? 0), 0);
    const reachTotal = reached.reduce((a, r) => a + (r.reach as number), 0);
    const actsOnReached = reached.reduce((a, r) => a + (r.likes ?? 0) + (r.comments ?? 0) + (r.shares ?? 0) + (r.saves ?? 0), 0);
    out.push({
      key, posts: list.length, withReach: reached.length,
      avgReach: reached.length ? reachTotal / reached.length : null,
      bestReach: reached.length ? Math.max(...reached.map((r) => r.reach as number)) : null,
      views: sum((r) => r.views), likes: sum((r) => r.likes), comments: sum((r) => r.comments), shares: sum((r) => r.shares), saves: sum((r) => r.saves),
      engagement: reachTotal > 0 ? actsOnReached / reachTotal : null,
    });
  }
  return out.sort((a, b) => (b.avgReach ?? -1) - (a.avgReach ?? -1) || b.posts - a.posts);
}

/** True when a platform returned posts but every reach figure is zero or missing. */
export function platformReportsNothing<T extends PostMetric>(rows: T[], platform: PostMetric['platform']): boolean {
  const list = rows.filter((r) => r.platform === platform);
  return list.length > 0 && list.every((r) => !r.reach && !r.views && !r.likes && !r.comments);
}

/** Best first: by reach where a platform reports it, otherwise by views. Posts with neither are left out. */
export function topPosts<T extends PostMetric>(rows: T[], n = 10): T[] {
  return rows.filter((r) => (r.reach ?? 0) > 0 || (r.views ?? 0) > 0)
    .sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0) || (b.views ?? 0) - (a.views ?? 0))
    .slice(0, n);
}
