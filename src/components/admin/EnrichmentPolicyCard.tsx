import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, Pause, Play, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { isUnprovisionedError } from '../../lib/enrichmentOps';
import {
  POLICY_LIMITS, policyPatch, describePolicy,
  type EnrichmentOverview, type EnrichmentPolicy,
} from '../../lib/enrichmentPolicy';

/**
 * Admin → Enrichment Engine Ops → Profile enrichment policy.
 *
 * Every number here comes from enrichment_overview(), which counts real rows;
 * nothing is estimated. The policy governs UNCLAIMED listings only: a claimed
 * listing follows its owner's own sync preferences, and this card cannot reach
 * it. Auto-publish ships OFF; until an admin switches it on, grounded facts go
 * to the change-proposal queue for a person to review.
 */
export default function EnrichmentPolicyCard() {
  const [overview, setOverview] = useState<EnrichmentOverview | null>(null);
  const [draft, setDraft] = useState<EnrichmentPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [unprovisioned, setUnprovisioned] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase.rpc('enrichment_overview');
    setLoading(false);
    if (err) {
      if (isUnprovisionedError(err.message)) { setUnprovisioned(true); return; }
      setError(err.message);
      return;
    }
    const o = data as EnrichmentOverview;
    setOverview(o);
    setDraft(o.settings);
    setError(null);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async (next: EnrichmentPolicy) => {
    setSaving(true);
    const { error: err } = await supabase
      .from('business_enrichment_settings')
      .update(policyPatch(next))
      .eq('id', true);
    setSaving(false);
    if (err) { toast.error(err.message); return; }
    toast.success('Enrichment policy saved');
    void load();
  };

  if (unprovisioned) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-300 dark:border-gray-600 p-4 text-sm text-gray-500 dark:text-gray-400">
        The enrichment policy needs migration 20261207040000_enrichment_engine_v2 on this database.
      </div>
    );
  }
  if (loading && !overview) {
    return <div className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading enrichment overview…</div>;
  }
  if (error || !overview || !draft) {
    return <div className="rounded-xl bg-red-50 dark:bg-red-900/30 p-3 text-sm text-red-700 dark:text-red-300">{error ?? 'Overview unavailable.'}</div>;
  }

  const o = overview;
  const tiles: [string, number | string, string?][] = [
    ['Public listings', o.listable],
    ['Thin description (<80 chars)', o.thin_description, `${Math.round((o.thin_description / Math.max(1, o.listable)) * 100)}%`],
    ['Have a website', o.with_website],
    ['Website + thin profile', o.website_thin, 'first in the queue'],
    ['Text facts awaiting review', o.pending_text],
    ['Auto-published today', o.auto_published_today, `${o.auto_published_7d} in 7 days`],
    ['Grounded facts (7 days)', o.grounded_evidence_7d, 'quote checked on the page'],
    ['AI calls today', o.ai_calls_today, `cap ${o.settings.ai_daily_call_cap}`],
  ];
  const dirty = JSON.stringify(policyPatch(draft)) !== JSON.stringify(policyPatch(o.settings));
  const num = (k: keyof typeof POLICY_LIMITS, label: string, hint: string) => {
    const [min, max] = POLICY_LIMITS[k];
    return (
      <label className="block text-xs text-gray-600 dark:text-gray-300">
        <span className="font-medium">{label}</span>
        <input
          type="number"
          min={min}
          max={max}
          value={draft[k] as number}
          onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
          className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm"
        />
        <span className="text-[11px] text-gray-400">{hint}</span>
      </label>
    );
  };

  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" /> Profile enrichment policy
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">{describePolicy(draft)}</p>
        </div>
        <button
          onClick={() => void save({ ...draft, paused: !draft.paused })}
          disabled={saving}
          className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
            draft.paused
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
          }`}
        >
          {draft.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          {draft.paused ? 'Resume enrichment' : 'Pause enrichment'}
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="rounded-xl bg-gray-50 dark:bg-gray-900 p-3">
            <div className="text-[11px] text-gray-500 dark:text-gray-400">{label}</div>
            <div className="text-xl font-bold text-gray-900 dark:text-white tabular-nums">{typeof value === 'number' ? value.toLocaleString('en-GB') : value}</div>
            {sub && <div className="text-[11px] text-gray-400">{sub}</div>}
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={draft.auto_publish_enabled}
            onChange={(e) => setDraft({ ...draft, auto_publish_enabled: e.target.checked })}
          />
          <span className="text-sm text-gray-800 dark:text-gray-100">
            <span className="font-medium">Auto-publish grounded facts on unclaimed listings</span>
            <span className="block text-xs text-gray-500 dark:text-gray-400">
              Only fills a field that is empty or shorter than the stub length, only from the business&apos;s own website,
              only when the quote was found on the page and the page names the business. Never replaces real text,
              never touches a claimed listing. Off: everything waits in Change proposals.
            </span>
          </span>
        </label>
        <div className="flex flex-wrap gap-3 text-xs">
          {(['description', 'tagline', 'about'] as const).map((f) => (
            <label key={f} className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={draft.auto_publish_fields.includes(f)}
                onChange={(e) => setDraft({
                  ...draft,
                  auto_publish_fields: e.target.checked
                    ? [...draft.auto_publish_fields, f]
                    : draft.auto_publish_fields.filter((x) => x !== f),
                })}
              />
              {f}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {num('auto_publish_min_confidence', 'Minimum confidence', '75 = verified on own site')}
          {num('stub_length', 'Stub length', 'shorter counts as empty')}
          {num('max_auto_publish_per_day', 'Max auto-publish / day', 'across all listings')}
          {num('ai_daily_call_cap', 'AI calls / day', 'extraction stops at the cap')}
          {num('refresh_days', 'Refresh every (days)', 'per business')}
        </div>
        <div className="flex justify-end gap-2">
          <button
            disabled={!dirty || saving}
            onClick={() => setDraft(o.settings)}
            className="rounded-lg px-3 py-2 text-sm text-gray-600 dark:text-gray-300 disabled:opacity-40"
          >
            Discard
          </button>
          <button
            disabled={!dirty || saving}
            onClick={() => void save(draft)}
            className="inline-flex items-center gap-2 rounded-lg bg-gray-900 dark:bg-white px-3 py-2 text-sm font-medium text-white dark:text-gray-900 disabled:opacity-40"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save policy
          </button>
        </div>
      </div>

      {o.top_failures_7d.length > 0 && (
        <div className="text-xs text-gray-500 dark:text-gray-400">
          <span className="font-medium">Most common failures (7 days): </span>
          {o.top_failures_7d.map((f) => `${f.error} (${f.n})`).join(' · ')}
        </div>
      )}
    </section>
  );
}
