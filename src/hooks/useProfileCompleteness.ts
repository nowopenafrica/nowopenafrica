import { useEffect, useMemo, useState } from 'react';

import { supabase } from '../lib/supabase';
import { profileCompleteness, type Completeness } from '../lib/businessProfile';
import type { Business } from '../types';

/**
 * How complete a business page is, by the ONE rule the dashboard uses
 * (lib/businessProfile.profileCompleteness), with the product, service and
 * gallery counts that rule needs.
 *
 * Premium refinement 10.2, 2026-12-07: the overview used to say "Your page:
 * 93% complete" in one card and "Profile completeness 100%" in the health
 * panel below it, because the two came from different checklists. Both now
 * read this hook, so the owner gets one answer.
 */
export function useProfileCompleteness(business: Business | null | undefined): Completeness | null {
  const [counts, setCounts] = useState({ products: 0, services: 0, gallery: 0 });
  const id = business ? String(business.id) : null;

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const [p, s, g] = await Promise.all([
        supabase.from('business_products').select('id', { count: 'exact', head: true }).eq('business_id', id),
        supabase.from('business_services').select('id', { count: 'exact', head: true }).eq('business_id', id),
        supabase.from('business_gallery').select('id', { count: 'exact', head: true }).eq('business_id', id),
      ]);
      if (cancelled) return;
      setCounts({ products: p.count ?? 0, services: s.count ?? 0, gallery: g.count ?? 0 });
    })().catch(() => { /* a count we cannot read just reads as zero */ });
    return () => { cancelled = true; };
  }, [id]);

  return useMemo(() => (business ? profileCompleteness({
    ...(business as unknown as Record<string, unknown>),
    productCount: counts.products,
    serviceCount: counts.services,
    galleryCount: counts.gallery,
  }, new Date()) : null), [business, counts]);
}
