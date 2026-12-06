// NowOpen Global Growth Engine: opportunity, approval and facts logic (phase 1).
//
// Pure functions over rows from growth_opportunities / growth_actions / growth_facts
// (migration 20261206040000_growth_opportunity_engine.sql). The database is the authority on
// every rule: these mirror its CHECKs and guard triggers so the screen can explain a refusal
// before a save, never to replace them. Every number shown is a count or sum of rows. Estimates
// are never added to actuals.

import { localDateISO } from './dates';

export const OPP_KINDS = ['funding', 'investor', 'sponsor', 'partner', 'media', 'event', 'community'] as const;
export type OppKind = (typeof OPP_KINDS)[number];
export const OPP_KIND_LABEL: Record<OppKind, string> = {
  funding: 'Funding & programmes',
  investor: 'Investors',
  sponsor: 'Sponsors',
  partner: 'Partners',
  media: 'Media & PR',
  event: 'Events, awards & speaking',
  community: 'Community',
};

export const INSTRUMENTS = [
  'grant', 'equity', 'debt', 'prize', 'sponsorship', 'in_kind', 'credits', 'programme', 'mixed', 'unknown',
] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

export const AVAILABILITIES = ['unverified', 'upcoming', 'open', 'rolling', 'closed', 'discontinued'] as const;
export type Availability = (typeof AVAILABILITIES)[number];
/** Statuses that claim something about the world and so need a dated http(s) source. */
export const SOURCED_AVAILABILITY: readonly Availability[] = ['open', 'upcoming', 'rolling'];

export const STAGES = [
  'discovered', 'qualified', 'researched', 'intro_needed', 'preparing', 'awaiting_approval', 'approved',
  'submitted', 'contacted', 'meeting', 'due_diligence', 'negotiation',
  'won', 'lost', 'declined', 'not_eligible', 'withdrawn',
] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  discovered: 'Discovered',
  qualified: 'Qualified',
  researched: 'Researched',
  intro_needed: 'Introduction needed',
  preparing: 'Preparing',
  awaiting_approval: 'Awaiting approval',
  approved: 'Approved',
  submitted: 'Submitted',
  contacted: 'Contacted',
  meeting: 'Meeting',
  due_diligence: 'Due diligence',
  negotiation: 'Negotiation',
  won: 'Won',
  lost: 'Lost',
  declined: 'Declined',
  not_eligible: 'Not eligible',
  withdrawn: 'Withdrawn',
};
export const CLOSED_STAGES: readonly Stage[] = ['won', 'lost', 'declined', 'not_eligible', 'withdrawn'];
/** Stages that say we reached out: the database refuses them without an approved outward action. */
export const OUTWARD_STAGES: readonly Stage[] = ['submitted', 'contacted'];

export const VERDICTS = ['unknown', 'eligible', 'likely', 'unlikely', 'ineligible'] as const;
export type Verdict = (typeof VERDICTS)[number];

export const ACTION_KINDS = [
  'research', 'verify', 'prepare_document', 'outreach', 'submit_application',
  'follow_up', 'meeting', 'publish', 'spend', 'contract', 'other',
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
export const ACTION_KIND_LABEL: Record<ActionKind, string> = {
  research: 'Research',
  verify: 'Verify a source',
  prepare_document: 'Prepare a document',
  outreach: 'Outreach',
  submit_application: 'Submit an application',
  follow_up: 'Follow up',
  meeting: 'Meeting',
  publish: 'Publish',
  spend: 'Spend money',
  contract: 'Contract or agreement',
  other: 'Other',
};
/** Same list as public.growth_action_needs_approval(). */
export const APPROVAL_KINDS: readonly ActionKind[] = ['outreach', 'submit_application', 'publish', 'spend', 'contract'];
export const OUTWARD_ACTION_KINDS: readonly ActionKind[] = ['outreach', 'submit_application', 'follow_up', 'meeting'];

export const ACTION_STATUSES = ['proposed', 'approved', 'rejected', 'deferred', 'done', 'cancelled'] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

export const AUTONOMY_LABEL: Record<1 | 2 | 3 | 4, string> = {
  1: 'Observe',
  2: 'Prepare',
  3: 'Execute approved',
  4: 'Limited autonomous',
};

export const FACT_CATEGORIES = [
  'company', 'founder', 'product', 'traction', 'financial', 'impact', 'market', 'legal', 'team',
] as const;
export type FactCategory = (typeof FACT_CATEGORIES)[number];
export type FactStatus = 'needs_founder' | 'verified' | 'retired';

export interface Opportunity {
  id: string;
  kind: OppKind;
  instrument: Instrument;
  title: string;
  organisation: string;
  summary: string;
  official_url: string;
  apply_url: string;
  source_url: string;
  source_checked_at: string | null;
  source_note: string;
  benefit: string;
  amount_min: number | null;
  amount_max: number | null;
  currency: string | null;
  estimated_value: number | null;
  estimate_basis: string;
  geography: string[];
  sectors: string[];
  stage_fit: string;
  eligibility: string;
  eligibility_verdict: Verdict;
  required_docs: string[];
  fit_score: number | null;
  fit_reasoning: string;
  opens_on: string | null;
  deadline: string | null;
  rolling: boolean;
  availability: Availability;
  stage: Stage;
  priority: number;
  contact_name: string;
  contact_channel: string;
  introduction_path: string;
  next_action: string;
  next_action_due: string | null;
  outcome_note: string;
  outcome_value: number | null;
  outcome_currency: string | null;
  discovered_by: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface GrowthAction {
  id: string;
  opportunity_id: string | null;
  kind: ActionKind;
  title: string;
  description: string;
  reason: string;
  expected_benefit: string;
  risks: string;
  evidence: string[];
  cost_estimate: number | null;
  cost_currency: string | null;
  payload: Record<string, unknown>;
  autonomy_level: 1 | 2 | 3 | 4;
  requires_approval: boolean;
  proposed_by: string;
  status: ActionStatus;
  due_on: string | null;
  deferred_until: string | null;
  decided_at: string | null;
  decision_note: string;
  created_at: string;
}

export interface GrowthFact {
  id: string;
  key: string;
  label: string;
  category: FactCategory;
  value: string;
  status: FactStatus;
  source: string;
  sensitive: boolean;
  verified_at: string | null;
  sort: number;
}

const HTTP = /^https?:\/\//i;

export function actionNeedsApproval(kind: ActionKind, cost: number | null | undefined): boolean {
  return APPROVAL_KINDS.includes(kind) || (cost ?? 0) > 0;
}

/** Problems the database would refuse on save, in plain words. Empty means the row is acceptable. */
export function opportunityProblems(o: Partial<Opportunity>): string[] {
  const p: string[] = [];
  if (!o.title?.trim()) p.push('Give it a title.');
  if (!o.organisation?.trim()) p.push('Name the organisation behind it.');
  for (const [field, label] of [['official_url', 'Official link'], ['apply_url', 'Application link'], ['source_url', 'Source link']] as const) {
    const v = (o[field] ?? '') as string;
    if (v && !HTTP.test(v)) p.push(`${label} must start with http:// or https://.`);
  }
  if (o.availability && SOURCED_AVAILABILITY.includes(o.availability)
      && (!HTTP.test(o.source_url ?? '') || !o.source_checked_at)) {
    p.push(`"${o.availability}" is a claim about the world: add the official source link and the date you checked it.`);
  }
  if (o.fit_score != null && !o.fit_reasoning?.trim()) p.push('A fit score needs its reasoning.');
  if (o.estimated_value != null && !o.estimate_basis?.trim()) p.push('Say how the estimated value was worked out.');
  if ((o.amount_min != null || o.amount_max != null) && !o.currency) p.push('Amounts need a currency.');
  if (o.amount_min != null && o.amount_max != null && o.amount_max < o.amount_min) p.push('The maximum is below the minimum.');
  if (o.opens_on && o.deadline && o.deadline < o.opens_on) p.push('The deadline is before the opening date.');
  if (o.stage === 'won' && !o.outcome_note?.trim()) p.push('Record what was actually secured before marking it won.');
  return p;
}

/** Why a stage change would be refused. Mirrors growth_opportunity_stage_guard(). */
export function stageBlocker(to: Stage, actions: Pick<GrowthAction, 'kind' | 'status' | 'decided_at'>[]): string | null {
  if (!OUTWARD_STAGES.includes(to)) return null;
  const ok = actions.some((a) => OUTWARD_ACTION_KINDS.includes(a.kind)
    && (a.status === 'approved' || a.status === 'done') && a.decided_at);
  return ok ? null : 'Approve an outreach or submission action for this opportunity first.';
}

/** Whole days from Lagos today to an ISO date (negative when past). */
export function daysUntil(isoDate: string, today: string = localDateISO()): number {
  const a = Date.parse(`${today}T00:00:00Z`);
  const b = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** A live claim (open/upcoming/rolling) last checked more than 30 days ago. */
export function isStale(o: Pick<Opportunity, 'availability' | 'source_checked_at'>, now: Date = new Date()): boolean {
  if (!SOURCED_AVAILABILITY.includes(o.availability) || !o.source_checked_at) return false;
  return now.getTime() - Date.parse(o.source_checked_at) > 30 * 86_400_000;
}

export interface GrowthKpis {
  total: number;
  active: number;
  liveVerified: number;
  unverified: number;
  awaitingApproval: number;
  deadlinesIn14: number;
  won: number;
  /** Actual value secured, by currency. Never mixed with estimates. */
  securedByCurrency: Record<string, number>;
  /** Our own estimates for active opportunities, by currency. Labelled as estimates everywhere. */
  estimatedByCurrency: Record<string, number>;
  factsVerified: number;
  factsNeeded: number;
}

export function growthKpis(opps: Opportunity[], actions: GrowthAction[], facts: GrowthFact[],
                           today: string = localDateISO()): GrowthKpis {
  const active = opps.filter((o) => !CLOSED_STAGES.includes(o.stage));
  const secured: Record<string, number> = {};
  const estimated: Record<string, number> = {};
  for (const o of opps) {
    if (o.stage === 'won' && o.outcome_value != null && o.outcome_currency) {
      secured[o.outcome_currency] = (secured[o.outcome_currency] ?? 0) + Number(o.outcome_value);
    }
  }
  for (const o of active) {
    if (o.estimated_value != null && o.currency) {
      estimated[o.currency] = (estimated[o.currency] ?? 0) + Number(o.estimated_value);
    }
  }
  return {
    total: opps.length,
    active: active.length,
    liveVerified: opps.filter((o) => SOURCED_AVAILABILITY.includes(o.availability)).length,
    unverified: opps.filter((o) => o.availability === 'unverified').length,
    awaitingApproval: actions.filter((a) => a.status === 'proposed' && a.requires_approval).length,
    deadlinesIn14: active.filter((o) => o.deadline && o.availability !== 'closed'
      && daysUntil(o.deadline, today) >= 0 && daysUntil(o.deadline, today) <= 14).length,
    won: opps.filter((o) => o.stage === 'won').length,
    securedByCurrency: secured,
    estimatedByCurrency: estimated,
    factsVerified: facts.filter((f) => f.status === 'verified').length,
    factsNeeded: facts.filter((f) => f.status === 'needs_founder').length,
  };
}

/** Rank for "what to work on next": verified-live, eligible, best fit, soonest deadline. */
export function nextBest(opps: Opportunity[], today: string = localDateISO()): Opportunity[] {
  const score = (o: Opportunity): number => {
    let s = o.fit_score ?? 30;
    if (o.availability === 'open' || o.availability === 'rolling') s += 20;
    if (o.eligibility_verdict === 'eligible') s += 15;
    if (o.eligibility_verdict === 'likely') s += 8;
    if (o.deadline) {
      const d = daysUntil(o.deadline, today);
      if (d >= 0 && d <= 30) s += 10;
    }
    s -= (o.priority - 1) * 5;
    return s;
  };
  return opps
    .filter((o) => !CLOSED_STAGES.includes(o.stage)
      && o.availability !== 'closed' && o.availability !== 'discontinued'
      && o.eligibility_verdict !== 'ineligible' && o.eligibility_verdict !== 'unlikely'
      && !(o.deadline && daysUntil(o.deadline, today) < 0))
    .sort((a, b) => score(b) - score(a));
}

/**
 * Facts a document may use. Only verified facts, never a placeholder. Anything a template
 * asks for that is missing comes back in `missing` so it is flagged to the founder, not invented.
 */
export function factsForDocument(facts: GrowthFact[], wanted: string[]): { values: Record<string, string>; missing: string[] } {
  const byKey = new Map(facts.map((f) => [f.key, f]));
  const values: Record<string, string> = {};
  const missing: string[] = [];
  for (const k of wanted) {
    const f = byKey.get(k);
    if (f && f.status === 'verified' && f.value.trim()) values[k] = f.value;
    else missing.push(k);
  }
  return { values, missing };
}

export function formatAmount(o: Pick<Opportunity, 'amount_min' | 'amount_max' | 'currency'>): string {
  if (o.amount_min == null && o.amount_max == null) return '';
  const f = (n: number) => new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(n);
  const c = o.currency ?? '';
  if (o.amount_min != null && o.amount_max != null && o.amount_min !== o.amount_max) {
    return `${c} ${f(o.amount_min)}–${f(o.amount_max)}`;
  }
  return `${c} ${f((o.amount_max ?? o.amount_min) as number)}`;
}
