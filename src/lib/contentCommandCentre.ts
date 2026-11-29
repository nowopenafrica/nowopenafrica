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
