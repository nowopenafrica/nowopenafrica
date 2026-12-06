import { describe, it, vi, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as unknown as MediaQueryList;
}

const state = vi.hoisted(() => ({ fail: false }));

vi.mock('../lib/supabase', () => {
  const opps = [{
    id: 'o1', kind: 'funding', instrument: 'grant', title: 'TEF Entrepreneurship Programme 2027', organisation: 'Tony Elumelu Foundation',
    summary: '', official_url: 'https://www.tonyelumelufoundation.org', apply_url: '', source_url: '', source_checked_at: null, source_note: '',
    benefit: 'Seed capital', amount_min: null, amount_max: null, currency: null, estimated_value: null, estimate_basis: '',
    geography: [], sectors: [], stage_fit: '', eligibility: '', eligibility_verdict: 'unknown', required_docs: [], fit_score: null,
    fit_reasoning: '', opens_on: '2027-01-01', deadline: '2027-03-01', rolling: false, availability: 'unverified', stage: 'discovered',
    priority: 2, contact_name: '', contact_channel: '', introduction_path: '', next_action: 'Check the 2027 dates', next_action_due: null,
    outcome_note: '', outcome_value: null, outcome_currency: null, discovered_by: 'research', notes: '',
    created_at: '2026-12-06T00:00:00Z', updated_at: '2026-12-06T00:00:00Z',
  }];
  const actions = [{
    id: 'a1', opportunity_id: 'o1', kind: 'submit_application', title: 'Submit the TEF application', description: '', reason: 'Deadline',
    expected_benefit: '', risks: '', evidence: [], cost_estimate: null, cost_currency: null, payload: {}, autonomy_level: 3,
    requires_approval: true, proposed_by: 'funding_scout', status: 'proposed', due_on: null, deferred_until: null, decided_at: null,
    decision_note: '', created_at: '2026-12-06T00:00:00Z',
  }];
  const facts = [{ id: 'f1', key: 'company.legal_name', label: 'Registered company name', category: 'company', value: '', status: 'needs_founder', source: '', sensitive: false, verified_at: null, sort: 1 }];
  const q = (data: unknown) => {
    const result = () => (state.fail ? { data: null, error: { message: 'relation "growth_opportunities" does not exist' } } : { data, error: null });
    const chain: Record<string, unknown> = {
      select: vi.fn(() => chain), eq: vi.fn(() => chain), order: vi.fn(() => chain),
      insert: vi.fn(async () => ({ data: null, error: null })), update: vi.fn(() => chain),
      then: (onF?: any, onR?: any) => Promise.resolve(result()).then(onF, onR),
    };
    return chain;
  };
  const tables: Record<string, unknown> = { growth_opportunities: opps, growth_actions: actions, growth_facts: facts };
  return {
    supabase: {
      from: vi.fn((t: string) => q(tables[t] ?? [])),
      rpc: vi.fn(async (fn: string) => state.fail ? { data: null, error: { message: 'missing' } } : ({
        data: fn === 'growth_live_facts'
          ? { as_of: '2026-12-06T00:00:00Z', facts: [{ key: 'live.claimed_listings', label: 'Listings claimed by their owner', value: 9 }] }
          : { date: '2026-12-06', progressed: [], discovered: [], top: null, awaiting_approval: [], overdue_actions: 0, facts_needed: 1,
              relationship_work: [], deadlines: [], last_sweep: null },
        error: null,
      })),
    },
  };
});

import GrowthEngineCommand from '../components/admin/GrowthEngineCommand';

describe('GrowthEngineCommand smoke', () => {
  it('renders the briefing with live facts and honest empty answers', async () => {
    state.fail = false;
    render(<GrowthEngineCommand />);
    expect(await screen.findByText(/Listings claimed by their owner: 9/)).toBeInTheDocument();
    expect(screen.getByText(/No verified open opportunity yet/)).toBeInTheDocument();
    expect(screen.getByText('our estimate, not a result')).toBeInTheDocument();
  });

  it('shows the pipeline row and the approval queue', async () => {
    state.fail = false;
    render(<GrowthEngineCommand />);
    fireEvent.click(await screen.findByRole('tab', { name: /Pipeline/ }));
    expect(await screen.findByText('TEF Entrepreneurship Programme 2027')).toBeInTheDocument();
    expect(screen.getByText('unverified')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Approvals/ }));
    expect(await screen.findByText('Submit the TEF application')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Approve/ })).toBeInTheDocument();
  });

  it('says plainly when the migration is not applied', async () => {
    state.fail = true;
    render(<GrowthEngineCommand />);
    expect(await screen.findByText(/has not been applied yet/)).toBeInTheDocument();
  });
});
