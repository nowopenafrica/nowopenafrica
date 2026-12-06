import { describe, it, expect } from 'vitest';
import {
  actionNeedsApproval, opportunityProblems, stageBlocker, daysUntil, isStale, growthKpis, nextBest,
  factsForDocument, formatAmount, type Opportunity, type GrowthAction, type GrowthFact,
} from './growthEngine';

const opp = (over: Partial<Opportunity> = {}): Opportunity => ({
  id: 'o1', kind: 'funding', instrument: 'grant', title: 'Grant', organisation: 'Org', summary: '',
  official_url: '', apply_url: '', source_url: '', source_checked_at: null, source_note: '', benefit: '',
  amount_min: null, amount_max: null, currency: null, estimated_value: null, estimate_basis: '',
  geography: [], sectors: [], stage_fit: '', eligibility: '', eligibility_verdict: 'unknown', required_docs: [],
  fit_score: null, fit_reasoning: '', opens_on: null, deadline: null, rolling: false, availability: 'unverified',
  stage: 'discovered', priority: 2, contact_name: '', contact_channel: '', introduction_path: '', next_action: '',
  next_action_due: null, outcome_note: '', outcome_value: null, outcome_currency: null, discovered_by: 'founder',
  notes: '', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...over,
});

const action = (over: Partial<GrowthAction> = {}): GrowthAction => ({
  id: 'a1', opportunity_id: 'o1', kind: 'research', title: 'Do', description: '', reason: '', expected_benefit: '',
  risks: '', evidence: [], cost_estimate: null, cost_currency: null, payload: {}, autonomy_level: 2,
  requires_approval: false, proposed_by: 'founder', status: 'proposed', due_on: null, deferred_until: null,
  decided_at: null, decision_note: '', created_at: '2026-12-01T00:00:00Z', ...over,
});

describe('approval rules', () => {
  it('outward and costly actions need approval, research does not', () => {
    expect(actionNeedsApproval('outreach', null)).toBe(true);
    expect(actionNeedsApproval('submit_application', null)).toBe(true);
    expect(actionNeedsApproval('contract', 0)).toBe(true);
    expect(actionNeedsApproval('research', null)).toBe(false);
    expect(actionNeedsApproval('research', 5)).toBe(true);
  });

  it('submitted/contacted need an approved, decided outward action', () => {
    expect(stageBlocker('qualified', [])).toBeNull();
    expect(stageBlocker('submitted', [])).toMatch(/Approve/);
    expect(stageBlocker('contacted', [action({ kind: 'research', status: 'done', decided_at: 'x' })])).toMatch(/Approve/);
    expect(stageBlocker('contacted', [action({ kind: 'outreach', status: 'proposed' })])).toMatch(/Approve/);
    expect(stageBlocker('submitted', [action({ kind: 'submit_application', status: 'approved', decided_at: 'x' })])).toBeNull();
  });
});

describe('opportunity checks mirror the database', () => {
  it('open needs a source and a check date', () => {
    expect(opportunityProblems(opp({ availability: 'open' })).join()).toMatch(/claim about the world/);
    expect(opportunityProblems(opp({ availability: 'open', source_url: 'https://x.org', source_checked_at: '2026-12-06' }))).toEqual([]);
    expect(opportunityProblems(opp({ availability: 'unverified' }))).toEqual([]);
  });
  it('fit, estimates, amounts and wins must be explained', () => {
    expect(opportunityProblems(opp({ fit_score: 70 })).join()).toMatch(/reasoning/);
    expect(opportunityProblems(opp({ estimated_value: 1000 })).join()).toMatch(/estimated value/);
    expect(opportunityProblems(opp({ amount_min: 10 })).join()).toMatch(/currency/);
    expect(opportunityProblems(opp({ amount_min: 10, amount_max: 5, currency: 'USD' })).join()).toMatch(/below/);
    expect(opportunityProblems(opp({ stage: 'won' })).join()).toMatch(/actually secured/);
    expect(opportunityProblems(opp({ source_url: 'example.org' })).join()).toMatch(/http/);
  });
});

describe('dates', () => {
  it('counts days from the Lagos day', () => {
    expect(daysUntil('2026-12-20', '2026-12-06')).toBe(14);
    expect(daysUntil('2026-12-01', '2026-12-06')).toBe(-5);
  });
  it('flags live claims older than 30 days', () => {
    const now = new Date('2026-12-06T00:00:00Z');
    expect(isStale({ availability: 'open', source_checked_at: '2026-10-01T00:00:00Z' }, now)).toBe(true);
    expect(isStale({ availability: 'open', source_checked_at: '2026-11-20T00:00:00Z' }, now)).toBe(false);
    expect(isStale({ availability: 'closed', source_checked_at: '2026-01-01T00:00:00Z' }, now)).toBe(false);
  });
});

describe('kpis keep actuals and estimates apart', () => {
  it('sums won outcomes and estimates separately', () => {
    const k = growthKpis([
      opp({ id: '1', stage: 'won', outcome_note: 'credits', outcome_value: 5000, outcome_currency: 'USD', estimated_value: 9000, estimate_basis: 'x', currency: 'USD' }),
      opp({ id: '2', estimated_value: 20000, estimate_basis: 'guess', currency: 'USD', deadline: '2026-12-10', availability: 'open', source_url: 'https://a', source_checked_at: 'x' }),
    ], [action({ status: 'proposed', requires_approval: true })], [
      { id: 'f', key: 'a', label: 'a', category: 'company', value: '', status: 'needs_founder', source: '', sensitive: false, verified_at: null, sort: 1 },
    ], '2026-12-06');
    expect(k.securedByCurrency).toEqual({ USD: 5000 });
    expect(k.estimatedByCurrency).toEqual({ USD: 20000 });
    expect(k.awaitingApproval).toBe(1);
    expect(k.deadlinesIn14).toBe(1);
    expect(k.factsNeeded).toBe(1);
    expect(k.liveVerified).toBe(1);
  });
});

describe('next best', () => {
  it('drops closed, ineligible and past-deadline opportunities and ranks verified fit first', () => {
    const list = nextBest([
      opp({ id: 'closed', availability: 'closed' }),
      opp({ id: 'inelig', eligibility_verdict: 'ineligible' }),
      opp({ id: 'past', deadline: '2026-11-01' }),
      opp({ id: 'weak', fit_score: 40 }),
      opp({ id: 'strong', fit_score: 80, fit_reasoning: 'x', availability: 'open', eligibility_verdict: 'eligible' }),
    ], '2026-12-06');
    expect(list.map((o) => o.id)).toEqual(['strong', 'weak']);
  });
});

describe('documents only use verified facts', () => {
  const f = (key: string, status: GrowthFact['status'], value: string): GrowthFact =>
    ({ id: key, key, label: key, category: 'company', value, status, source: 's', sensitive: false, verified_at: null, sort: 1 });
  it('returns missing keys instead of inventing them', () => {
    const r = factsForDocument([f('a', 'verified', 'NowOpen'), f('b', 'needs_founder', 'draft'), f('c', 'verified', ' ')], ['a', 'b', 'c', 'd']);
    expect(r.values).toEqual({ a: 'NowOpen' });
    expect(r.missing).toEqual(['b', 'c', 'd']);
  });
});

describe('formatAmount', () => {
  it('formats ranges and single values', () => {
    expect(formatAmount({ amount_min: 1000, amount_max: 5000, currency: 'USD' })).toBe('USD 1,000–5,000');
    expect(formatAmount({ amount_min: null, amount_max: 25000, currency: 'USD' })).toBe('USD 25,000');
    expect(formatAmount({ amount_min: null, amount_max: null, currency: null })).toBe('');
  });
});
