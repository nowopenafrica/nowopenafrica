import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { policyPatch, describePolicy, POLICY_LIMITS, AUTO_PUBLISHABLE, type EnrichmentPolicy } from './enrichmentPolicy';

const base: EnrichmentPolicy = {
  paused: false,
  auto_publish_enabled: false,
  auto_publish_fields: ['description', 'tagline', 'about'],
  auto_publish_sources: ['official_website'],
  auto_publish_min_confidence: 70,
  stub_length: 80,
  max_auto_publish_per_day: 300,
  ai_daily_call_cap: 400,
  refresh_days: 30,
};

describe('policyPatch', () => {
  it('clamps numbers into the database CHECK bounds', () => {
    const p = policyPatch({ ...base, auto_publish_min_confidence: 10, refresh_days: 1, ai_daily_call_cap: 1e9, stub_length: NaN });
    expect(p.auto_publish_min_confidence).toBe(50);
    expect(p.refresh_days).toBe(7);
    expect(p.ai_daily_call_cap).toBe(20000);
    expect(p.stub_length).toBe(0);
  });

  it('drops fields that may never be auto-published (contact, identity)', () => {
    const p = policyPatch({ ...base, auto_publish_fields: ['description', 'phone', 'email', 'description'] });
    expect(p.auto_publish_fields).toEqual(['description']);
  });

  it('never sends sources, id or audit columns', () => {
    const p = policyPatch({ ...base, updated_by: 'x' });
    expect(Object.keys(p)).not.toContain('auto_publish_sources');
    expect(Object.keys(p)).not.toContain('updated_by');
  });
});

describe('describePolicy', () => {
  it('says plainly when nothing is published automatically', () => {
    expect(describePolicy(base)).toMatch(/waits in Change proposals/);
    expect(describePolicy({ ...base, paused: true })).toMatch(/^Paused/);
    expect(describePolicy({ ...base, auto_publish_enabled: true })).toMatch(/fill empty or stub fields automatically, up to 300/);
  });
});

describe('the form agrees with the migration', () => {
  const sql = readFileSync('supabase/migrations/20261207040000_enrichment_engine_v2.sql', 'utf8');

  it('uses the same numeric bounds as the CHECK constraints', () => {
    for (const [col, [min, max]] of Object.entries(POLICY_LIMITS)) {
      expect(sql, col).toMatch(new RegExp(`${col}[^]*?between ${min} and ${max}`));
    }
  });

  it('allows the same auto-publishable fields as the CHECK constraint', () => {
    const m = sql.match(/auto_publish_fields <@ array\[([^\]]+)\]/);
    expect(m).not.toBeNull();
    const fields = m![1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(fields.sort()).toEqual([...AUTO_PUBLISHABLE].sort());
  });

  it('ships with auto-publish OFF', () => {
    expect(sql).toMatch(/auto_publish_enabled boolean not null default false/);
  });
});
