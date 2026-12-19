import { useEffect, useState } from 'react';

import { supabase } from '../../../lib/supabase';
import { money, pricePreview, type ImportDraft, type PricePreview } from '../../../lib/promote/acquisition';

/**
 * Edit one placement record (a URL-import draft or a staged row) and see its
 * price before anything is applied. The database validates it again; this
 * form only makes the fields easy to fix.
 */

export const ui = {
  card: 'rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900',
  btn: 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700',
  primary: 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-green-700 px-3 text-sm font-bold text-white hover:bg-green-800 disabled:opacity-50',
  field: 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white',
  label: 'block text-[12px] font-semibold text-gray-600 dark:text-gray-300',
};

export function Pill({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'gray' | 'blue'; children: React.ReactNode }) {
  const t = {
    green: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    gray: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
  }[tone];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${t}`}>{children}</span>;
}

let subcatPromise: Promise<{ code: string; name: string; family_code: string }[]> | null = null;
export function useSubcategories() {
  const [list, setList] = useState<{ code: string; name: string; family_code: string }[]>([]);
  useEffect(() => {
    subcatPromise ??= (async () => {
      const { data, error } = await supabase.from('promote_media_subcategories')
        .select('code, name, family_code').eq('active', true).order('family_code').order('sort');
      if (error) { subcatPromise = null; throw new Error(error.message); }
      return data ?? [];
    })();
    subcatPromise.then(setList).catch(() => setList([]));
  }, []);
  return list;
}

const PERIODS = ['month', 'week', 'day', 'spot', 'insertion', 'campaign'];
const TEXT: [keyof ImportDraft, string][] = [
  ['title', 'Placement name'], ['external_id', 'Reference (unique per source)'], ['country_code', 'Country code (NG, GH, KE…)'],
  ['region', 'State / region'], ['city', 'City (on its own)'], ['district', 'District / area'], ['landmark', 'Nearest landmark'],
  ['site_address', 'Street address'], ['dimensions', 'Size'], ['currency', 'Currency (NGN, GHS…)'],
];
const NUMBERS: [keyof ImportDraft, string][] = [
  ['rate_amount', 'Provider price'], ['production_cost_amount', 'Production / printing'], ['installation_cost_amount', 'Installation / flighting'],
];

export function PlacementDraftForm({ value, onChange, disabled }: {
  value: ImportDraft; onChange: (next: ImportDraft) => void; disabled?: boolean;
}) {
  const subcats = useSubcategories();
  const set = (k: keyof ImportDraft, v: unknown) => {
    const next = { ...value } as Record<string, unknown>;
    if (v === '' || v == null || (typeof v === 'number' && !Number.isFinite(v))) delete next[k as string];
    else next[k as string] = v;
    onChange(next as ImportDraft);
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {TEXT.map(([k, l]) => (
        <label key={k} className={ui.label}>{l}
          <input className={ui.field} disabled={disabled} value={String(value[k] ?? '')}
            onChange={(e) => set(k, ['country_code', 'currency'].includes(k as string) ? e.target.value.toUpperCase() : e.target.value)} />
        </label>
      ))}
      <label className={ui.label}>Type (Promote taxonomy)
        <select className={ui.field} disabled={disabled} value={value.subcategory_code ?? ''} onChange={(e) => set('subcategory_code', e.target.value)}>
          <option value="">Choose a type</option>
          {subcats.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
        </select>
      </label>
      <label className={ui.label}>Price is per
        <select className={ui.field} disabled={disabled} value={value.rate_period ?? ''} onChange={(e) => set('rate_period', e.target.value)}>
          <option value="">Not stated</option>
          {PERIODS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      {NUMBERS.map(([k, l]) => (
        <label key={k} className={ui.label}>{l}
          <input className={ui.field} disabled={disabled} inputMode="decimal" value={value[k] == null ? '' : String(value[k])}
            onChange={(e) => set(k, e.target.value.trim() === '' ? '' : Number(e.target.value.replace(/,/g, '')))} />
        </label>
      ))}
      <label className={`${ui.label} sm:col-span-2`}>Supplier's description
        <textarea className={ui.field} rows={3} disabled={disabled} value={value.description ?? ''} onChange={(e) => set('description', e.target.value)} />
      </label>
      {value.latitude != null && (
        <p className="text-[12px] text-gray-600 dark:text-gray-400 sm:col-span-2">
          Map position from the page: {value.latitude}, {value.longitude} (precision "{value.geo_precision}"). A pin is only shown on the map once someone confirms it as exact.
        </p>
      )}
    </div>
  );
}

/** Provider price → commission → customer price, from promote_price_preview. */
export function PricingPreview({ draft, ownerId }: { draft: ImportDraft; ownerId: string | null }) {
  const [p, setP] = useState<PricePreview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const amount = draft.rate_amount;
  const currency = draft.currency;
  useEffect(() => {
    setErr(null);
    if (amount == null || !currency) { setP(null); return; }
    const t = setTimeout(() => {
      pricePreview({
        amount, currency, subcategory: draft.subcategory_code, ownerId,
        production: draft.production_cost_amount ?? null, installation: draft.installation_cost_amount ?? null,
      }).then(setP).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    }, 300);
    return () => clearTimeout(t);
  }, [amount, currency, draft.subcategory_code, draft.production_cost_amount, draft.installation_cost_amount, ownerId]);

  if (amount == null || !currency) return <p className="text-[13px] text-gray-600 dark:text-gray-400">Add the provider's price and currency to see the NowOpen price.</p>;
  if (err) return <p className="text-[13px] text-red-700 dark:text-red-300">{err}</p>;
  if (!p) return <p className="text-[13px] text-gray-500">Working out the price…</p>;
  if (p.reason === 'unknown_currency') return <p className="text-[13px] text-red-700 dark:text-red-300">{currency} is not a Promote currency yet.</p>;
  const c = p.currency;
  return (
    <div className="space-y-1 text-[13px] text-gray-800 dark:text-gray-200">
      <div className="flex justify-between"><span>Provider price{draft.rate_period ? ` (per ${draft.rate_period})` : ''}</span><span>{money(p.provider_subtotal, c)}</span></div>
      <div className="flex justify-between">
        <span>NowOpen commission {p.pricing_kind === 'fixed' ? 'fixed fee' : p.pricing_kind === 'margin' ? `${p.commission_pct}% margin` : `${p.commission_pct}%`} <span className="text-gray-500">({p.commission_source === 'agreement' ? `${p.model} agreement` : 'platform default, suggested'})</span></span>
        <span>{money(p.commission_amount, c)}</span>
      </div>
      {p.extras ? <div className="flex justify-between"><span>Production and installation</span><span>{money(p.extras, c)}</span></div> : null}
      <div className="flex justify-between border-t border-gray-200 pt-1 font-semibold dark:border-gray-700"><span>Customer price</span><span>{money(p.customer_subtotal, c)}</span></div>
      {p.commission_paid_by === 'provider' && <p className="text-gray-600 dark:text-gray-400">Referral agreement: the provider pays the commission, so the customer pays the provider's price.</p>}
      {!p.priced && (
        <p className="text-amber-800 dark:text-amber-300">
          No agreement is in force with this supplier, so this is a suggestion only. Promote will not quote a customer price for it until terms are agreed (Agreements tab).
        </p>
      )}
      <p className="text-gray-500">The provider's price is kept exactly as given; commission is added when a price is shown. {p.taxes_note}</p>
    </div>
  );
}
