/**
 * Contact details the WhatsApp contact finder already recorded for a
 * business (business_contact_findings: its listing, Instagram, own website
 * and Contact page), turned into spotlight facts.
 *
 * Used to fill ONLY empty phone / WhatsApp / email facts, through
 * fillMissingFacts, so anything typed or confirmed is never overwritten.
 * A finding is published by the business itself and carries its source, so
 * it is the same kind of evidence the spotlight already uses.
 */
import { fillMissingFacts } from './facts';
import type { Fact, FactSource, SpotlightFacts } from './types';

export interface ContactFindingRow {
  kind: 'phone' | 'whatsapp' | 'email';
  value: string;
  waId?: string | null;
  source: 'listing' | 'instagram' | 'website';
  sourceUrl?: string | null;
}

const SOURCE: Record<ContactFindingRow['source'], FactSource> = { listing: 'listing', instagram: 'instagram', website: 'website' };

function fact(f: ContactFindingRow): Fact<string> {
  return { value: f.value, source: SOURCE[f.source], sourceUrl: f.sourceUrl ?? null, confirmed: false };
}

/** Best finding per kind: an international number before a local one, the listing before other sources. */
export function factsFromFindings(rows: ContactFindingRow[] | null | undefined): SpotlightFacts {
  const out: SpotlightFacts = {};
  const order = { listing: 0, website: 1, instagram: 2 } as const;
  for (const kind of ['phone', 'whatsapp', 'email'] as const) {
    const best = (rows ?? [])
      .filter((r) => r.kind === kind && typeof r.value === 'string' && r.value.trim())
      .sort((a, b) => (kind === 'email' ? 0 : Number(!a.waId) - Number(!b.waId)) || order[a.source] - order[b.source])[0];
    if (best) out[kind] = fact(best);
  }
  return out;
}

export function withFindings(facts: SpotlightFacts, rows: ContactFindingRow[] | null | undefined): { facts: SpotlightFacts; filled: string[] } {
  return fillMissingFacts(facts, factsFromFindings(rows));
}
