/**
 * Growth Engine phase 2 — experiment register helpers (brand_social_experiments).
 * Hypothesis → Test → Results → Interpretation → Decision → Next experiment.
 * Results are written nightly by brand_social_evaluate_experiments(); the decision is always an admin's.
 */

export type ExperimentStatus = 'draft' | 'running' | 'evaluating' | 'decided' | 'abandoned';
export type Metric = 'skip_rate' | 'saves_shares_per_1k' | 'follows_per_1k' | 'profile_visits_per_1k' | 'comments_per_1k' | 'non_follower_reach';
export type Decision = 'adopt_a' | 'adopt_b' | 'no_difference' | 'inconclusive' | 'stop';

export interface Arm { key: string; label: string; description?: string }
export interface ArmResult {
  posts: number; with_reach: number; reach: number | null; median_reach: number | null;
  skip_rate: number | null; with_skip: number; median_watch_ms: number | null;
  saves_shares_per_1k: number | null; follows_per_1k: number | null; profile_visits_per_1k: number | null;
  comments_per_1k: number | null; enough: boolean;
}
export interface Experiment {
  id: string; code: string; title: string; hypothesis: string; variable: string; arms: Arm[];
  platform: 'instagram' | 'facebook'; primary_metric: Metric; guard_metric: Metric | null; min_posts_per_arm: number;
  starts_on: string | null; ends_on: string | null; status: ExperimentStatus;
  results: { arms?: Record<string, ArmResult>; computed_at?: string };
  evaluated_at: string | null; interpretation: string | null; decision: Decision | null; decision_note: string | null;
  next_experiment_id: string | null; created_at: string;
}

/** Views and reach are deliberately absent: never declare a winner on views alone. */
export const METRICS: Record<Metric, { label: string; better: 'higher' | 'lower'; help: string }> = {
  skip_rate: { label: '3-second skip rate', better: 'lower', help: 'Share of plays skipped in the first 3 seconds (reels only).' },
  saves_shares_per_1k: { label: 'Saves + shares per 1,000 reached', better: 'higher', help: 'People keeping or passing the post on.' },
  follows_per_1k: { label: 'Follows per 1,000 reached', better: 'higher', help: 'Follows the post caused (feed posts; Instagram does not report this for reels).' },
  profile_visits_per_1k: { label: 'Profile visits per 1,000 reached', better: 'higher', help: 'Visits to the profile after seeing the post (feed posts).' },
  comments_per_1k: { label: 'Comments per 1,000 reached', better: 'higher', help: 'Conversation the post started.' },
  non_follower_reach: { label: 'Median reach', better: 'higher', help: 'Only as a guard metric: reach alone never decides a test.' },
};
export const PRIMARY_METRICS: Metric[] = ['skip_rate', 'saves_shares_per_1k', 'follows_per_1k', 'profile_visits_per_1k', 'comments_per_1k'];

export const DECISIONS: Record<Decision, string> = {
  adopt_a: 'Adopt arm A', adopt_b: 'Adopt arm B', no_difference: 'No real difference', inconclusive: 'Inconclusive: not enough data', stop: 'Stop: neither works',
};

export const STATUS_LABEL: Record<ExperimentStatus, string> = {
  draft: 'Draft', running: 'Running', evaluating: 'Ready to decide', decided: 'Decided', abandoned: 'Abandoned',
};

export function metricValue(r: ArmResult | undefined, m: Metric): number | null {
  if (!r) return null;
  if (m === 'non_follower_reach') return r.median_reach;
  return r[m];
}

export interface Reading { kind: 'not_enough' | 'leader' | 'too_close' | 'no_data'; text: string; leader?: string }

/**
 * A plain reading of the results, never a decision. A leader needs both arms to have enough posts
 * and a relative gap of at least `minGap` (default 20%) on the primary metric.
 */
export function readResults(e: Pick<Experiment, 'arms' | 'results' | 'primary_metric' | 'min_posts_per_arm'>, minGap = 0.2): Reading {
  const res = e.results?.arms ?? {};
  const arms = e.arms.filter((a) => res[a.key]);
  if (arms.length < 2) return { kind: 'no_data', text: 'No measured posts in both arms yet.' };
  const short = arms.filter((a) => !res[a.key].enough);
  if (short.length) {
    return { kind: 'not_enough', text: `Not enough posts yet: ${short.map((a) => `${a.label} has ${res[a.key].posts} of ${e.min_posts_per_arm}`).join('; ')}.` };
  }
  const meta = METRICS[e.primary_metric];
  const vals = arms.map((a) => ({ a, v: metricValue(res[a.key], e.primary_metric) })).filter((x) => x.v != null) as { a: Arm; v: number }[];
  if (vals.length < 2) return { kind: 'no_data', text: `${meta.label} is not reported for both arms.` };
  vals.sort((x, y) => (meta.better === 'higher' ? y.v - x.v : x.v - y.v));
  const [best, next] = vals;
  const base = Math.max(Math.abs(next.v), 1e-9);
  const gap = Math.abs(best.v - next.v) / base;
  if (gap < minGap) return { kind: 'too_close', text: `${meta.label}: ${best.a.label} ${fmt(best.v, e.primary_metric)} vs ${next.a.label} ${fmt(next.v, e.primary_metric)}. Under ${Math.round(minGap * 100)}% apart, so treat it as no real difference.` };
  return { kind: 'leader', leader: best.a.key, text: `${meta.label}: ${best.a.label} leads, ${fmt(best.v, e.primary_metric)} vs ${fmt(next.v, e.primary_metric)} (${Math.round(gap * 100)}% apart). Check the guard metric and the posts themselves before deciding.` };
}

export function fmt(v: number | null | undefined, m: Metric): string {
  if (v == null) return '–';
  if (m === 'skip_rate') return `${Math.round(v * 100)}%`;
  if (m === 'non_follower_reach') return Math.round(v).toLocaleString('en-GB');
  return v.toFixed(1);
}

/** Next code after the highest EXP-NNN. */
export function nextCode(existing: string[]): string {
  const n = existing.map((c) => Number(/^EXP-(\d+)$/.exec(c)?.[1] ?? 0)).reduce((a, b) => Math.max(a, b), 0);
  return `EXP-${String(n + 1).padStart(3, '0')}`;
}

/** Splits pasted post codes ("NOA-SOC-0800, NOA-SOC-0801\n…") into a clean unique list. */
export function parseCodes(text: string): string[] {
  return [...new Set((text.toUpperCase().match(/NOA-SOC-\d{3,5}/g) ?? []))];
}

export function canStart(e: Pick<Experiment, 'status' | 'arms' | 'starts_on' | 'ends_on'>): string | null {
  if (e.status !== 'draft') return 'Only a draft can be started.';
  if (e.arms.length < 2) return 'An experiment needs at least two arms.';
  if (!e.starts_on || !e.ends_on) return 'Set a start and end date first.';
  if (e.ends_on < e.starts_on) return 'The end date is before the start date.';
  return null;
}
