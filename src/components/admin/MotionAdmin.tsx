// Admin view for the Motion Graphics Bible: coverage per family, read live from
// the motion_deliverable_coverage view (real database counts, not estimates),
// plus the request queue and a JSON export. Everything goes through the
// signed-in admin's session; RLS (is_admin()) decides what is visible.
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface CoverageRow {
  id: string;
  family_id: string;
  name: string;
  delivery_mode: string;
  customer_facing: boolean;
  active: boolean;
  has_description: boolean;
  has_synonyms: boolean;
  has_specs: boolean;
  has_form: boolean;
  has_ai_example: boolean;
  templates_total: number;
  templates_published: number;
  templates_with_preview: number;
}

interface RequestRow {
  id: string;
  user_id: string;
  request_text: string | null;
  deliverable_id: string | null;
  answers: Record<string, unknown>;
  status: string;
  created_at: string;
}

const STATUSES = ['submitted', 'in_review', 'quoted', 'in_production', 'delivered', 'cancelled'];
const FLAGS: { key: keyof CoverageRow; label: string }[] = [
  { key: 'has_synonyms', label: 'Synonyms' },
  { key: 'has_specs', label: 'Specs' },
  { key: 'has_form', label: 'Form' },
  { key: 'has_ai_example', label: 'AI example' },
  { key: 'has_description', label: 'Description' },
];

async function fetchAllCoverage(): Promise<CoverageRow[]> {
  const rows: CoverageRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('motion_deliverable_coverage')
      .select('*')
      .order('id')
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as CoverageRow[]));
    if (!data || data.length < 1000) return rows;
  }
}

function download(name: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function MotionAdmin({ search }: { search: string }) {
  const [coverage, setCoverage] = useState<CoverageRow[]>([]);
  const [families, setFamilies] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setMissing(null);
    try {
      const [cov, fam, req] = await Promise.all([
        fetchAllCoverage(),
        supabase.from('motion_families').select('id,name').order('sort'),
        supabase.from('motion_requests').select('*').order('created_at', { ascending: false }).limit(200),
      ]);
      if (fam.error) throw fam.error;
      if (req.error) throw req.error;
      setCoverage(cov);
      setFamilies(Object.fromEntries((fam.data ?? []).map((f) => [f.id, f.name])));
      setRequests((req.data ?? []) as RequestRow[]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      setMissing(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const byFamily = useMemo(() => {
    const out = new Map<string, CoverageRow[]>();
    for (const r of coverage) {
      if (!out.has(r.family_id)) out.set(r.family_id, []);
      out.get(r.family_id)!.push(r);
    }
    return [...out.entries()];
  }, [coverage]);

  const totals = useMemo(() => {
    const cf = coverage.filter((r) => r.customer_facing && r.active);
    const count = (k: keyof CoverageRow) => cf.filter((r) => Boolean(r[k])).length;
    return {
      deliverables: coverage.length,
      customerFacing: cf.length,
      flags: FLAGS.map((f) => ({ ...f, n: count(f.key) })),
      templates: coverage.reduce((s, r) => s + Number(r.templates_total), 0),
      published: coverage.reduce((s, r) => s + Number(r.templates_published), 0),
      previews: coverage.reduce((s, r) => s + Number(r.templates_with_preview), 0),
    };
  }, [coverage]);

  const q = search.trim().toLowerCase();
  const shownRequests = requests.filter(
    (r) => !q || [r.request_text, r.deliverable_id, r.status].some((v) => v?.toLowerCase().includes(q)),
  );

  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase
      .from('motion_requests')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) return toast.error(error.message);
    setRequests((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
    toast.success('Status updated');
  };

  if (loading) return <p className="text-gray-600 p-8 text-center">Loading motion taxonomy…</p>;
  if (missing)
    return (
      <div className="p-8 text-sm text-gray-700">
        <p className="font-medium text-gray-900 mb-1">Motion tables are not available.</p>
        <p>
          Apply <code>supabase/migrations/20240706000000_motion_taxonomy.sql</code> and the seed{' '}
          <code>20240706000100_seed_motion_taxonomy.sql</code>, then refresh. ({missing})
        </p>
      </div>
    );

  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

  return (
    <div className="p-6 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Motion Graphics Bible coverage</h2>
          <p className="text-sm text-gray-600">
            Live counts from the database: {totals.deliverables} deliverables, {totals.customerFacing} customer-facing.
            Templates {totals.templates} · published {totals.published} · with preview {totals.previews}.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="inline-flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-lg text-sm hover:bg-gray-50">
            <RefreshCw size={14} /> Reload
          </button>
          <button
            onClick={() => download('motion-coverage.json', coverage)}
            className="inline-flex items-center gap-2 px-3 py-2 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-700"
          >
            <Download size={14} /> Export coverage JSON
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {totals.flags.map((f) => (
          <div key={f.label} className="rounded-lg border border-gray-200 p-3">
            <p className="text-xs text-gray-500">{f.label}</p>
            <p className="text-xl font-bold text-gray-900">
              {f.n}
              <span className="text-sm font-normal text-gray-500"> / {totals.customerFacing}</span>
            </p>
            <div className="h-1.5 bg-gray-100 rounded mt-2">
              <div className="h-1.5 bg-purple-500 rounded" style={{ width: `${pct(f.n, totals.customerFacing)}%` }} />
            </div>
          </div>
        ))}
      </div>

      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
          <tr>
            <th className="px-3 py-2">Family</th>
            <th className="px-3 py-2 text-right">Deliverables</th>
            {FLAGS.map((f) => (
              <th key={f.label} className="px-3 py-2 text-right">{f.label}</th>
            ))}
            <th className="px-3 py-2 text-right">Templates</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {byFamily.map(([fid, rows]) => (
            <tr key={fid}>
              <td className="px-3 py-2 text-gray-900">{families[fid] ?? fid}</td>
              <td className="px-3 py-2 text-right">{rows.length}</td>
              {FLAGS.map((f) => (
                <td key={f.label} className="px-3 py-2 text-right text-gray-700">
                  {rows.filter((r) => Boolean(r[f.key])).length}
                </td>
              ))}
              <td className="px-3 py-2 text-right">{rows.reduce((s, r) => s + Number(r.templates_total), 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div>
        <h3 className="text-base font-semibold text-gray-900 mb-2">Requests ({shownRequests.length})</h3>
        {shownRequests.length === 0 ? (
          <p className="text-sm text-gray-500">No motion requests yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-2">Received</th>
                <th className="px-3 py-2">Request</th>
                <th className="px-3 py-2">Deliverable</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {shownRequests.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-3 py-2 whitespace-nowrap text-gray-500">{new Date(r.created_at).toLocaleDateString()}</td>
                  <td className="px-3 py-2 text-gray-900 max-w-md">{r.request_text || '—'}</td>
                  <td className="px-3 py-2 text-gray-700 font-mono text-xs">{r.deliverable_id || '—'}</td>
                  <td className="px-3 py-2">
                    <select
                      value={r.status}
                      onChange={(e) => setStatus(r.id, e.target.value)}
                      className="border border-gray-300 rounded px-2 py-1 text-sm"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{s.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
