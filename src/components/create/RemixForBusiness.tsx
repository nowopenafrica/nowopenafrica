import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Wand2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { loadCardSettings } from '../../lib/cardSettings';
import {
  remixTemplate, toRemixBrand, type RemixBrand, type RemixBusinessRow, type RemixField, type RemixResult, type RemixSlot,
} from '../../lib/create/brandRemix';

const COLUMNS = 'id, name, phone, whatsapp, website, address, location, tagline, logo_url, logo_source';

/**
 * "Remix for my business": fills a motion template from the signed-in
 * visitor's own business (name, contact, address, tagline, saved accent
 * colour, and a logo the business supplied). Says what it filled and what it
 * could not, so nothing is changed silently. Used in the Create preview and
 * in Video Studio's template panel.
 */
export default function RemixForBusiness({ fields, slots, onApply, compact }: {
  fields: readonly RemixField[];
  slots: readonly RemixSlot[];
  onApply: (r: RemixResult) => void;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const [brands, setBrands] = useState<RemixBrand[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pickId, setPickId] = useState('');
  const [done, setDone] = useState<RemixResult | null>(null);

  useEffect(() => {
    if (!user) { setBrands(null); return; }
    let live = true;
    setFailed(false);
    void supabase.from('businesses').select(COLUMNS).eq('user_id', user.id).order('created_at', { ascending: false }).limit(50)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) { setFailed(true); setBrands([]); return; }
        const list = ((data ?? []) as RemixBusinessRow[]).map((b) => toRemixBrand(b, loadCardSettings(b.id).accentColor));
        setBrands(list);
        setPickId((p) => p || list[0]?.id || '');
      });
    return () => { live = false; };
  }, [user]);

  const box = `rounded-xl border border-green-200 bg-green-50/60 ${compact ? 'p-2' : 'p-3'} text-xs dark:border-green-900 dark:bg-green-950/30`;

  if (!user) {
    return (
      <div className={box}>
        <p className="text-gray-700 dark:text-gray-300">
          <Link to="/login" className="font-semibold text-green-700 hover:underline dark:text-green-300">Sign in</Link> to remix this for your business: your name, contact details, colour and logo, in one click.
        </p>
      </div>
    );
  }
  if (brands === null) {
    return <div className={box}><Loader2 size={14} className="animate-spin text-gray-400" aria-label="Loading your businesses" /></div>;
  }
  if (brands.length === 0) {
    return (
      <div className={box}>
        <p className="text-gray-700 dark:text-gray-300">
          {failed ? 'Your businesses could not be loaded just now. ' : 'No business is linked to your account yet. '}
          <Link to="/send-business" className="font-semibold text-green-700 hover:underline dark:text-green-300">Add your business</Link> to remix templates with it.
        </p>
      </div>
    );
  }

  const brand = brands.find((b) => b.id === pickId) ?? brands[0];
  const apply = () => {
    const r = remixTemplate(fields, slots, brand);
    onApply(r);
    setDone(r);
  };

  return (
    <div className={`${box} space-y-2`} data-testid="remix-for-business">
      <div className="flex flex-wrap items-center gap-2">
        {brands.length > 1 && (
          <label className="min-w-0 flex-1">
            <span className="sr-only">Business to remix with</span>
            <select className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
              value={brand.id} onChange={(e) => { setPickId(e.target.value); setDone(null); }}>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
        <button type="button" onClick={apply}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-green-600 px-3 text-xs font-semibold text-white hover:bg-green-700">
          <Wand2 size={14} aria-hidden /> {brands.length > 1 ? 'Remix' : `Remix for ${brand.name}`}
        </button>
      </div>
      {done && (
        <div role="status" className="space-y-1 text-gray-700 dark:text-gray-300">
          {done.filled.length > 0
            ? <p><span className="font-semibold">Filled:</span> {done.filled.join(', ')}.</p>
            : <p>Nothing on your business profile fits this template's fields.</p>}
          {done.skipped.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-gray-600 dark:text-gray-400">
              {done.skipped.map((s) => <li key={s.label}>{s.label}: {s.why}.</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
