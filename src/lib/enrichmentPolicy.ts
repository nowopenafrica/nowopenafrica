/**
 * The platform's enrichment policy for unclaimed listings, as the admin card
 * edits it. Mirrors public.business_enrichment_settings
 * (20261207040000_enrichment_engine_v2.sql); the CHECK constraints there are
 * the authority, these limits only keep the form inside them.
 */

export interface EnrichmentPolicy {
  paused: boolean;
  auto_publish_enabled: boolean;
  auto_publish_fields: string[];
  auto_publish_sources: string[];
  auto_publish_min_confidence: number;
  stub_length: number;
  max_auto_publish_per_day: number;
  ai_daily_call_cap: number;
  refresh_days: number;
  updated_at?: string;
  updated_by?: string | null;
}

export interface EnrichmentOverview {
  listable: number;
  unclaimed: number;
  thin_description: number;
  no_about: number;
  with_website: number;
  website_thin: number;
  pending_text: number;
  pending_total: number;
  auto_published_today: number;
  auto_published_7d: number;
  reviewed_text_7d: number;
  grounded_evidence_7d: number;
  jobs_24h: Record<string, number>;
  queued: number;
  ai_calls_today: number;
  tokens_7d: { input: number; output: number; measured_jobs: number; unmeasured_jobs: number };
  top_failures_7d: { error: string; n: number }[];
  settings: EnrichmentPolicy;
}

/** [min, max] per numeric setting — the same bounds as the table's CHECKs. */
export const POLICY_LIMITS = {
  auto_publish_min_confidence: [50, 100],
  stub_length: [0, 400],
  max_auto_publish_per_day: [0, 5000],
  ai_daily_call_cap: [0, 20000],
  refresh_days: [7, 365],
} as const;

/** Fields the database allows to be auto-published at all. */
export const AUTO_PUBLISHABLE = ['description', 'tagline', 'about', 'business_type', 'service_area'] as const;

const clamp = (n: number, [min, max]: readonly [number, number]) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)));

/** The columns an update may send: clamped, de-duplicated, nothing else. */
export function policyPatch(p: EnrichmentPolicy) {
  const fields = [...new Set(p.auto_publish_fields)]
    .filter((f): f is (typeof AUTO_PUBLISHABLE)[number] => (AUTO_PUBLISHABLE as readonly string[]).includes(f))
    .sort();
  return {
    paused: Boolean(p.paused),
    auto_publish_enabled: Boolean(p.auto_publish_enabled),
    auto_publish_fields: fields,
    auto_publish_min_confidence: clamp(p.auto_publish_min_confidence, POLICY_LIMITS.auto_publish_min_confidence),
    stub_length: clamp(p.stub_length, POLICY_LIMITS.stub_length),
    max_auto_publish_per_day: clamp(p.max_auto_publish_per_day, POLICY_LIMITS.max_auto_publish_per_day),
    ai_daily_call_cap: clamp(p.ai_daily_call_cap, POLICY_LIMITS.ai_daily_call_cap),
    refresh_days: clamp(p.refresh_days, POLICY_LIMITS.refresh_days),
  };
}

/** One plain sentence saying what the policy will do right now. */
export function describePolicy(p: EnrichmentPolicy): string {
  if (p.paused) return 'Paused: no new research runs and nothing is queued until you resume.';
  if (!p.auto_publish_enabled || p.auto_publish_fields.length === 0) {
    return 'Researching unclaimed listings from their own websites. Every fact found waits in Change proposals for a person to approve.';
  }
  return `Researching unclaimed listings from their own websites. Verified ${p.auto_publish_fields.join(', ')} `
    + `(confidence ${p.auto_publish_min_confidence}+) fill empty or stub fields automatically, up to `
    + `${p.max_auto_publish_per_day} a day; everything else waits for review.`;
}
