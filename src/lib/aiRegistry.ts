// Client-side rules for the admin AI model registry (ai_models rows).

export interface RegistryModel {
  id: string;
  provider_id: string;
  label: string;
  developer: string | null;
  modality: 'image' | 'video' | 'audio';
  access_tier: 'free' | 'standard' | 'premium';
  classification: string;
  commercial_use: 'allowed' | 'restricted' | 'unknown';
  licence: string | null;
  price_unit: 'per_megapixel' | 'per_image' | 'per_second' | 'neurons' | null;
  price_usd: number | string | null;
  daily_limit_per_user: number;
  lifecycle: 'discovered' | 'under_review' | 'testing' | 'approved' | 'active' | 'deprecated';
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_detail: string | null;
  last_verified_at: string | null;
  sort: number;
  notes: string | null;
}

/**
 * Whether Switch on is allowed, and why not.
 *
 * The database refuses 'active' without a passing test; this adds the two
 * rules only a person can settle: the licence was reviewed, and a paid model
 * has a known price (an unpriced paid model cannot be budgeted).
 */
export function canSwitchOn(m: RegistryModel): { ok: true } | { ok: false; why: string } {
  if (m.lifecycle === 'deprecated') return { ok: false, why: 'The provider retired this model.' };
  if (!m.last_test_ok || !m.last_verified_at) return { ok: false, why: 'Needs a passing test first.' };
  if (m.commercial_use !== 'allowed') return { ok: false, why: 'Review the licence and mark commercial use allowed.' };
  const paid = m.classification === 'PAID_HOSTED' || m.access_tier !== 'free';
  if (paid && (m.price_usd === null || m.price_usd === undefined)) {
    return { ok: false, why: 'Needs a confirmed price before it can go live.' };
  }
  return { ok: true };
}

/** What one test run costs, in words. A 512×512 test is under one megapixel. */
export function testCostLabel(m: Pick<RegistryModel, 'price_unit' | 'price_usd' | 'access_tier'>): string {
  if (m.price_unit === 'neurons' || m.access_tier === 'free') return 'Free allowance';
  if (m.price_usd === null || m.price_usd === undefined) return 'Price not confirmed';
  const p = Number(m.price_usd);
  if (m.price_unit === 'per_megapixel') return `$${p.toFixed(3)} per megapixel`;
  if (m.price_unit === 'per_image') return `$${p.toFixed(3)} per image`;
  if (m.price_unit === 'per_second') return `$${p.toFixed(3)} per second`;
  return 'Price not confirmed';
}
