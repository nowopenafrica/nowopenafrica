// The welcome & journey funnel, from analytics_events rows. Pure.
//
// Counts events, not people: telemetry has no durable visitor id by design
// (see telemetry.ts sessionId), so "viewed 120, skipped 30" means 120 welcome
// impressions. Rates are only shown when the base is large enough to mean
// anything.

export const EXPERIENCE_EVENTS = [
  'welcome_viewed', 'welcome_skipped', 'welcome_pillar_selected',
  'journey_selector_opened', 'journey_selected', 'journey_step_opened',
  'tour_started', 'tour_completed', 'tour_skipped',
  'checklist_task_opened', 'checklist_dismissed', 'help_opened',
  'enquiry_sent', 'placement_quote_requested', 'create_order_requested', 'signup',
] as const;

export interface ExperienceRow { name: string; props?: unknown }

export interface ExperienceStats {
  counts: Record<string, number>;
  pillars: Array<{ key: string; n: number }>;
  journeys: Array<{ key: string; n: number }>;
  /** Share of welcome views that ended in a skip, a pillar or Get started. Null below 20 views. */
  welcomeOutcome: { skipped: number; pillar: number; guided: number } | null;
  /** Tours finished out of tours started. Null below 10 starts. */
  tourCompletion: number | null;
}

function tally(rows: ExperienceRow[], name: string, key: string): Array<{ key: string; n: number }> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.name !== name || !r.props || typeof r.props !== 'object') continue;
    const v = (r.props as Record<string, unknown>)[key];
    if (typeof v !== 'string') continue;
    out[v] = (out[v] ?? 0) + 1;
  }
  return Object.entries(out).map(([k, n]) => ({ key: k, n })).sort((a, b) => b.n - a.n);
}

const pct = (n: number, d: number) => Math.round((n / d) * 100);

export function experienceStats(rows: ExperienceRow[]): ExperienceStats {
  const counts: Record<string, number> = {};
  for (const e of EXPERIENCE_EVENTS) counts[e] = 0;
  for (const r of rows) if (r.name in counts) counts[r.name] += 1;

  const views = counts.welcome_viewed;
  const starts = counts.tour_started;
  return {
    counts,
    pillars: tally(rows, 'welcome_pillar_selected', 'pillar'),
    journeys: tally(rows, 'journey_selected', 'journey'),
    welcomeOutcome: views >= 20
      ? {
        skipped: pct(counts.welcome_skipped, views),
        pillar: pct(counts.welcome_pillar_selected, views),
        guided: pct(counts.journey_selector_opened, views),
      }
      : null,
    tourCompletion: starts >= 10 ? pct(counts.tour_completed, starts) : null,
  };
}
