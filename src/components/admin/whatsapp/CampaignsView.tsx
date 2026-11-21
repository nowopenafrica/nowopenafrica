import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { card, hint } from '../spotlight/ui';
import { describeError, fetchTemplates } from './api';

interface Gate { label: string; ok: boolean | null; detail: string }

/**
 * Campaigns are deliberately not sendable yet. This screen checks each
 * precondition against live data and says which ones stand in the way, so
 * the sender gets built on top of a met checklist rather than ahead of it.
 */
export default function CampaignsView() {
  const [gates, setGates] = useState<Gate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [optIn, lastSend, templates] = await Promise.all([
        supabase.from('whatsapp_threads').select('phone', { count: 'exact', head: true }).eq('marketing_consent', 'opted_in'),
        supabase.from('onboarding_manual_sends').select('delivery_status, failure_code, created_at')
          .eq('channel', 'whatsapp').not('delivery_status', 'is', null).order('created_at', { ascending: false }).limit(1),
        fetchTemplates(),
      ]);
      if (!alive) return;
      const e = optIn.error ?? lastSend.error;
      if (e) { setError(describeError(e)); return; }
      const last = (lastSend.data ?? [])[0];
      const marketing = (templates.data?.templates ?? []).filter((t) => t.status === 'APPROVED' && t.category === 'MARKETING' && /^nowopen_/.test(t.name));
      setGates([
        {
          label: 'Business-initiated messages are delivered',
          ok: last ? last.delivery_status !== 'failed' : null,
          detail: last
            ? last.delivery_status === 'failed'
              ? `The latest template send (${new Date(last.created_at).toLocaleDateString()}) failed${last.failure_code ? ` with Meta code ${last.failure_code}` : ''}. 131042 means the WhatsApp Business Account has no working payment method: add one in Meta Business Settings, Billing and payments.`
              : `The latest template send was ${last.delivery_status}.`
            : 'No template send has a delivery result yet.',
        },
        {
          label: 'An approved NowOpen marketing template exists',
          ok: templates.error ? null : marketing.length > 0,
          detail: templates.error ? `Could not ask Meta: ${templates.error}` : marketing.length
            ? `Approved: ${marketing.map((t) => t.name).join(', ')}.`
            : 'None yet. A campaign needs a MARKETING template submitted to and approved by Meta.',
        },
        {
          label: 'People have opted in to marketing',
          ok: (optIn.count ?? 0) > 0,
          detail: `${optIn.count ?? 0} contacts have a recorded opt-in. Everyone else is unknown and must not receive a campaign.`,
        },
        {
          label: 'Campaign sender built',
          ok: false,
          detail: 'Not built yet, on purpose: it would have no one to send to and no delivered channel. Next step once the three checks above pass: audience from opted-in contacts, test send, throttled queue, opt-out suppression, final confirmation.',
        },
      ]);
    })();
    return () => { alive = false; };
  }, []);

  return (
    <section className={card}>
      <h3 className="font-bold text-gray-900 dark:text-white">Campaigns</h3>
      <p className={`${hint} mt-1 max-w-3xl`}>
        A WhatsApp campaign is a business-initiated message to many people. Meta allows it only with an approved template, to people
        who opted in, from an account that can be billed. Each check below is read live.
      </p>
      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
      {!gates && !error && <p className={`${hint} mt-3`}>Checking…</p>}
      {gates && (
        <ul className="mt-4 space-y-3">
          {gates.map((g) => (
            <li key={g.label} className="flex gap-3 text-sm">
              {g.ok ? <CheckCircle2 className="w-5 h-5 text-green-600 flex-none" /> : <XCircle className={`w-5 h-5 flex-none ${g.ok === null ? 'text-gray-400' : 'text-amber-600'}`} />}
              <div>
                <div className="font-semibold text-gray-900 dark:text-white">{g.label}</div>
                <div className={hint}>{g.detail}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
