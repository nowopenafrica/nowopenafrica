import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../../../lib/supabase';

/**
 * Integration Centre: Discovered sites (admin only).
 *
 * Advertising structures mapped in OpenStreetMap for the launch areas,
 * recorded weekly by promote-discover. Hidden from everyone but admins:
 * nothing here is a placement or an offer. Listing one creates an ownerless
 * placement (enquiries and claims only, never quotes), credited to
 * OpenStreetMap. The weekly prospect sweep adds outdoor-advertising
 * businesses from the NowOpen directory to Sources as prospects; the
 * "Find prospects now" button runs it on demand.
 */
const btn = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700';

interface Site {
  id: string; external_id: string; area: string; country_code: string; latitude: number; longitude: number;
  site_kind: string | null; name: string | null; operator: string | null; status: 'new' | 'dismissed' | 'listed';
  advert_id: string | null; first_seen_at: string; last_seen_at: string; gone_at: string | null;
}

const CURRENCY: Record<string, string> = { NG: 'NGN', GH: 'GHS', KE: 'KES', ZA: 'ZAR' };

export default function DiscoveredSitesTab({ onProspects }: { onProspects: () => void }) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [show, setShow] = useState<'new' | 'all'>('new');

  const load = useCallback(async () => {
    setErr(null);
    const { data, error } = await supabase.from('promote_discovered_sites')
      .select('id,external_id,area,country_code,latitude,longitude,site_kind,name,operator,status,advert_id,first_seen_at,last_seen_at,gone_at')
      .order('area').order('first_seen_at', { ascending: false }).limit(1000);
    if (error) { setErr(error.message); return; }
    setSites((data ?? []) as Site[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const fetchNow = async () => {
    setBusy('fetch');
    const { data, error } = await supabase.functions.invoke('promote-discover', { body: { mode: 'osm' } });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    const top = data as { ok?: boolean; status?: string; reason?: string } | null;
    if (top?.ok === false) { toast.error(top.reason ?? 'The fetch did not run.'); return; }
    const results = ((data as { results?: { area: string; fetched?: number; new?: number; gone?: number; error?: string }[] })?.results ?? []);
    toast.success(results.map((r) => r.error ? `${r.area}: failed (${r.error})` : `${r.area}: ${r.fetched} on the map, ${r.new} new, ${r.gone} gone`).join(' · ') || 'Done');
    void load();
  };

  const prospectsNow = async () => {
    setBusy('prospects');
    const { data, error } = await supabase.rpc('promote_discover_prospects');
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    const n = (data as { added?: number })?.added ?? 0;
    toast.success(n === 0 ? 'No new prospects in the directory.' : `${n} prospect${n === 1 ? '' : 's'} added to Sources.`);
    onProspects();
  };

  const list = async (s: Site) => {
    const title = window.prompt('Placement title (what an advertiser will see):', s.name ?? `${s.site_kind === 'screen' ? 'Digital screen' : 'Billboard'}, ${s.area}`);
    if (!title?.trim()) return;
    const location = window.prompt('Location (area, city):', `${s.area}, Nigeria`);
    if (!location?.trim()) return;
    setBusy(s.id);
    const { error } = await supabase.rpc('promote_list_discovered', {
      p_site_id: s.id, p_title: title, p_location: location, p_currency: CURRENCY[s.country_code] ?? 'USD',
    });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success('Listed as an ownerless placement (enquiries and claims only).');
    void load();
  };

  const dismiss = async (s: Site) => {
    const note = window.prompt('Why dismiss this site? (optional)') ?? '';
    setBusy(s.id);
    const { error } = await supabase.rpc('promote_dismiss_discovered', { p_site_id: s.id, p_note: note });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    void load();
  };

  const shown = (sites ?? []).filter((s) => show === 'all' || (s.status === 'new' && !s.gone_at));

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-gray-400">
        Advertising structures mapped in OpenStreetMap in Lagos and Abuja, refreshed every Monday. Only admins see these. A site is not a placement and says nothing about who may sell it: list one only after checking it on the map. Map data © OpenStreetMap contributors (ODbL).
      </p>
      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
        Awaiting an Overpass endpoint: the public OpenStreetMap query server (overpass-api.de) bans automated calls from our cloud servers, so fetching needs our own Overpass instance or a commercial Overpass service, set as the OVERPASS_URL secret. Until then fetches record nothing. Find prospects works now.
      </p>
      <div className="flex flex-wrap gap-2">
        <button className={btn} disabled={busy !== null} onClick={() => void fetchNow()}>{busy === 'fetch' ? 'Fetching…' : 'Fetch from OpenStreetMap now'}</button>
        <button className={btn} disabled={busy !== null} onClick={() => void prospectsNow()}>{busy === 'prospects' ? 'Searching…' : 'Find prospects now'}</button>
        <select value={show} onChange={(e) => setShow(e.target.value as 'new' | 'all')} className="min-h-[40px] rounded-lg border border-gray-300 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white">
          <option value="new">New sites</option>
          <option value="all">All, including listed, dismissed and gone</option>
        </select>
      </div>

      {err ? <p className="text-sm text-red-700 dark:text-red-300">{err}</p>
        : !sites ? <p className="text-sm text-gray-500">Loading…</p>
        : shown.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-400">{sites.length === 0 ? 'Nothing fetched yet.' : 'No new sites.'}</p>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-gray-500"><th className="py-2 pr-3">Area</th><th className="pr-3">Kind</th><th className="pr-3">Name / operator</th><th className="pr-3">Map</th><th className="pr-3">Status</th><th /></tr></thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-200">
                    <td className="py-2 pr-3">{s.area}</td>
                    <td className="pr-3">{s.site_kind ?? '—'}</td>
                    <td className="pr-3">{[s.name, s.operator].filter(Boolean).join(' · ') || 'Not named on the map'}</td>
                    <td className="pr-3">
                      <a className="text-blue-600 dark:text-blue-400 underline" target="_blank" rel="noopener noreferrer"
                        href={`https://www.openstreetmap.org/${s.external_id.replace('osm:', '')}`}>{Number(s.latitude).toFixed(5)}, {Number(s.longitude).toFixed(5)}</a>
                    </td>
                    <td className="pr-3">{s.gone_at ? 'no longer on the map' : s.status}{s.advert_id ? <> · <a className="underline" href={`/adverts/${s.advert_id}`}>placement</a></> : null}</td>
                    <td className="whitespace-nowrap">
                      {s.status === 'new' && !s.gone_at && (
                        <span className="flex gap-2">
                          <button className={btn} disabled={busy !== null} onClick={() => void list(s)}>List</button>
                          <button className={btn} disabled={busy !== null} onClick={() => void dismiss(s)}>Dismiss</button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}
