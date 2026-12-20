import { useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { profileFields } from '../lib/businessProfile';
import type { Facts } from '../lib/journeys/checklist';

/**
 * What the signed-in person has verifiably done, read from rows RLS lets them
 * see: their own users row, keeps, businesses, claims and media services.
 *
 * Every read is best-effort. A query that fails reads as "not done", which can
 * only under-state progress, never claim something that did not happen.
 */
export function useJourneyFacts(userId: string | null | undefined, refreshKey = 0): {
  facts: Facts;
  signupRole: string | null;
  loaded: boolean;
} {
  const [state, setState] = useState<{ facts: Facts; signupRole: string | null; loaded: boolean }>(
    { facts: {}, signupRole: null, loaded: false },
  );

  useEffect(() => {
    if (!userId) { setState({ facts: {}, signupRole: null, loaded: true }); return; }
    let cancelled = false;
    (async () => {
      const [me, keeps, owned, claims, media] = await Promise.all([
        supabase.from('users').select('name, role').eq('id', userId).maybeSingle(),
        supabase.from('business_keeps').select('business_id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('businesses').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1),
        supabase.from('business_claims').select('id', { count: 'exact', head: true }).eq('user_id', userId),
        supabase.from('media_services').select('id, portfolio_url').eq('user_id', userId).limit(20),
      ]);
      const meRow = (me.data ?? null) as { name?: string | null; role?: string | null } | null;
      const business = ((owned.data ?? []) as Record<string, unknown>[])[0] ?? null;
      const mediaRows = (media.data ?? []) as { portfolio_url?: string | null }[];

      const facts: Facts = {
        signed_in: true,
        has_name: Boolean(meRow?.name && String(meRow.name).trim()),
        kept_business: (keeps.count ?? 0) > 0,
        owns_business: Boolean(business),
        claim_submitted: (claims.count ?? 0) > 0,
        has_media_service: mediaRows.length > 0,
        media_has_portfolio: mediaRows.some((m) => Boolean(m.portfolio_url && m.portfolio_url.trim())),
      };

      if (business) {
        const id = String(business.id);
        const [p, s, g] = await Promise.all([
          supabase.from('business_products').select('id', { count: 'exact', head: true }).eq('business_id', id),
          supabase.from('business_services').select('id', { count: 'exact', head: true }).eq('business_id', id),
          supabase.from('business_gallery').select('id', { count: 'exact', head: true }).eq('business_id', id),
        ]);
        // The same field rules the dashboard's completeness uses, so the
        // checklist and the "% complete" card can never disagree.
        const fields = profileFields({
          ...business,
          productCount: p.count ?? 0,
          serviceCount: s.count ?? 0,
          galleryCount: g.count ?? 0,
        });
        const done = (key: string) => fields.find((f) => f.key === key)?.done === true;
        facts.business_has_photos = done('cover') || done('gallery');
        facts.business_has_catalogue = done('catalogue');
        facts.business_has_contact = done('phone');
        facts.business_has_payments = done('payments');
        facts.business_complete = fields.every((f) => f.done);
      }

      if (!cancelled) setState({ facts, signupRole: meRow?.role ?? null, loaded: true });
    })().catch(() => {
      if (!cancelled) setState({ facts: { signed_in: true }, signupRole: null, loaded: true });
    });
    return () => { cancelled = true; };
  }, [userId, refreshKey]);

  return state;
}
