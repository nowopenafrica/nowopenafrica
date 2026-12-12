import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';

/**
 * The structured details of one owner placement (Promote 2.0, Phase 4):
 * placement type from the taxonomy, a map position with how exact it is,
 * area fields, and printing and installation costs.
 *
 * Saved through owner_set_placement_details, which accepts only these
 * fields, checks membership, and refuses coordinates without a precision.
 * Nothing is filled in for the owner: an empty field stays empty.
 */
interface Subcategory { code: string; name: string; family_code: string }
interface Details {
  subcategory_code: string | null;
  latitude: number | null;
  longitude: number | null;
  geo_precision: string | null;
  region: string | null;
  district: string | null;
  landmark: string | null;
  production_cost_amount: number | null;
  installation_cost_amount: number | null;
  currency: string | null;
}

const PRECISION: { value: string; label: string }[] = [
  { value: 'exact', label: 'Exact spot (pin on the structure)' },
  { value: 'street', label: 'The right street' },
  { value: 'district', label: 'The right area' },
  { value: 'city', label: 'The right city only' },
];

const field = 'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-white rounded-lg';
const s = (v: unknown) => (v == null ? '' : String(v));

export default function PlacementDetailsForm({ advertId, title, onSaved }: { advertId: string; title: string; onSaved: () => void }) {
  const [subs, setSubs] = useState<Subcategory[]>([]);
  const [d, setD] = useState<Record<string, string> | null>(null);
  const [currency, setCurrency] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [subRes, rowRes] = await Promise.all([
        supabase.from('promote_media_subcategories').select('code,name,family_code').eq('active', true).order('family_code').order('sort'),
        supabase.from('advertisements')
          .select('subcategory_code,latitude,longitude,geo_precision,region,district,landmark,production_cost_amount,installation_cost_amount,currency')
          .eq('id', advertId).maybeSingle(),
      ]);
      if (cancelled) return;
      if (subRes.error || rowRes.error) { setError((subRes.error ?? rowRes.error)!.message); return; }
      setSubs((subRes.data ?? []) as Subcategory[]);
      const r = (rowRes.data ?? {}) as Partial<Details>;
      setCurrency(r.currency ?? '');
      setD({
        subcategory_code: s(r.subcategory_code), latitude: s(r.latitude), longitude: s(r.longitude),
        geo_precision: s(r.geo_precision), region: s(r.region), district: s(r.district), landmark: s(r.landmark),
        production_cost_amount: s(r.production_cost_amount), installation_cost_amount: s(r.installation_cost_amount),
      });
    })();
    return () => { cancelled = true; };
  }, [advertId]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD((prev) => ({ ...(prev ?? {}), [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d || busy) return;
    setError(null);
    const numOrNull = (v: string, label: string): number | null | undefined => {
      const t = v.replace(/,/g, '').trim();
      if (!t) return null;
      const n = Number(t);
      if (!Number.isFinite(n)) { setError(`${label} must be a number.`); return undefined; }
      return n;
    };
    const lat = numOrNull(d.latitude, 'Latitude');
    const lng = numOrNull(d.longitude, 'Longitude');
    const prod = numOrNull(d.production_cost_amount, 'Printing cost');
    const inst = numOrNull(d.installation_cost_amount, 'Installation cost');
    if (lat === undefined || lng === undefined || prod === undefined || inst === undefined) return;
    if ((lat == null) !== (lng == null)) { setError('Enter both latitude and longitude, or neither.'); return; }
    if (lat != null && !d.geo_precision) { setError('Say how exact the map position is.'); return; }
    setBusy(true);
    const { error: err } = await supabase.rpc('owner_set_placement_details', {
      p_advert_id: advertId,
      p: {
        subcategory_code: d.subcategory_code || null,
        latitude: lat, longitude: lng, geo_precision: lat == null ? null : d.geo_precision,
        region: d.region, district: d.district, landmark: d.landmark,
        production_cost_amount: prod, installation_cost_amount: inst,
      },
    });
    setBusy(false);
    if (err) { setError(err.message); return; }
    onSaved();
  };

  if (!d) {
    return error
      ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
      : <Loader2 className="animate-spin text-gray-400" aria-label="Loading details" />;
  }

  return (
    <form aria-label={`Details for ${title}`} onSubmit={(e) => void save(e)} className="rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3 space-y-3" noValidate>
      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
        Placement type
        <select value={d.subcategory_code} onChange={set('subcategory_code')} className={`${field} mt-1`}>
          <option value="">Not set</option>
          {subs.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
          Latitude
          <input inputMode="decimal" value={d.latitude} onChange={set('latitude')} placeholder="6.6018" className={`${field} mt-1`} />
        </label>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
          Longitude
          <input inputMode="decimal" value={d.longitude} onChange={set('longitude')} placeholder="3.3515" className={`${field} mt-1`} />
        </label>
      </div>
      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
        How exact is that position?
        <select value={d.geo_precision} onChange={set('geo_precision')} className={`${field} mt-1`}>
          <option value="">Choose</option>
          {PRECISION.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-3 gap-3">
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">State or region<input value={d.region} onChange={set('region')} className={`${field} mt-1`} /></label>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Area<input value={d.district} onChange={set('district')} className={`${field} mt-1`} /></label>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">Landmark<input value={d.landmark} onChange={set('landmark')} className={`${field} mt-1`} /></label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
          Printing cost{currency ? ` (${currency})` : ''}
          <input inputMode="decimal" value={d.production_cost_amount} onChange={set('production_cost_amount')} className={`${field} mt-1`} />
        </label>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
          Installation cost{currency ? ` (${currency})` : ''}
          <input inputMode="decimal" value={d.installation_cost_amount} onChange={set('installation_cost_amount')} className={`${field} mt-1`} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
      <button type="submit" disabled={busy} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg disabled:opacity-60 inline-flex items-center gap-2">
        {busy && <Loader2 size={15} className="animate-spin" />} Save details
      </button>
    </form>
  );
}
