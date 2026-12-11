// Admin view for the Motion Graphics Bible: coverage per family, read live from
// the motion_deliverable_coverage view (real database counts, not estimates),
// plus the request queue and a JSON export. Everything goes through the
// signed-in admin's session; RLS (is_admin()) decides what is visible.
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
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

interface TemplateRow {
  id: string;
  slug: string;
  title: string;
  deliverable_id: string;
  status: string;
  quality_score: number | null;
  thumbnail_url: string | null;
  preview_url: string | null;
  duration_sec: number | null;
  width: number | null;
  height: number | null;
}

// What a reviewer checks before scoring. The score is a human judgement.
const QC_CHECKS = [
  'Plays start to finish with the default text, and with long text, without overlaps or cut-off words',
  'Works with a real photo/logo uploaded (and without one)',
  'Text stays inside the platform safe zone; important content not under app buttons',
  'Exported file opens and plays on a phone; correct size and length',
  'No third-party fonts, music, footage or logos without a licence',
  'Wording, spelling and cultural references are right for the audience',
];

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
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setMissing(null);
    try {
      const [cov, fam, req, tpl] = await Promise.all([
        fetchAllCoverage(),
        supabase.from('motion_families').select('id,name').order('sort'),
        supabase.from('motion_requests').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('motion_templates').select('id,slug,title,deliverable_id,status,quality_score,thumbnail_url,preview_url,duration_sec,width,height').order('title'),
      ]);
      if (tpl.error) throw tpl.error;
      setTemplates((tpl.data ?? []) as TemplateRow[]);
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

  const setTemplate = async (row: TemplateRow, status: string) => {
    const raw = scores[row.id] ?? (row.quality_score != null ? String(row.quality_score) : '');
    const score = raw === '' ? null : Number(raw);
    if (score != null && (!Number.isInteger(score) || score < 0 || score > 100)) return toast.error('Score must be a whole number from 0 to 100');
    if (status === 'published' && (score == null || score < 85)) return toast.error('Publishing needs a quality score of 85 or more');
    const { error } = await supabase
      .from('motion_templates')
      .update({ status, quality_score: score, updated_at: new Date().toISOString() })
      .eq('id', row.id);
    if (error) return toast.error(error.message);
    setTemplates((ts) => ts.map((t) => (t.id === row.id ? { ...t, status, quality_score: score } : t)));
    toast.success(`${row.title}: ${status.replace('_', ' ')}`);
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
        <h3 className="text-base font-semibold text-gray-900 mb-1">Templates ({templates.length})</h3>
        <p className="text-sm text-gray-600 mb-3">
          Open each template, run through the checks, then give it a score. Publishing needs 85 or more; the database enforces this.
        </p>
        <details className="mb-3 text-sm text-gray-700">
          <summary className="cursor-pointer text-purple-700">Review checklist</summary>
          <ul className="list-disc pl-5 mt-2 space-y-1">{QC_CHECKS.map((c) => <li key={c}>{c}</li>)}</ul>
        </details>
        {templates.length === 0 ? (
          <p className="text-sm text-gray-500">No templates in the database. Apply the seed migration.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-2">Template</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {templates.map((t) => (
                <tr key={t.id} className="align-middle">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-3">
                      {t.thumbnail_url && <img src={t.thumbnail_url} alt="" className="h-14 w-auto rounded border border-gray-200" />}
                      <div>
                        <p className="font-medium text-gray-900">{t.title}</p>
                        <p className="text-xs text-gray-500 font-mono">{t.deliverable_id}</p>
                        <p className="text-xs text-gray-500">{t.width}×{t.height} · {t.duration_sec}s</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs ${t.status === 'published' ? 'bg-green-100 text-green-800' : t.status === 'archived' ? 'bg-gray-100 text-gray-600' : 'bg-amber-100 text-amber-800'}`}>{t.status.replace('_', ' ')}</span>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={scores[t.id] ?? (t.quality_score ?? '')}
                      onChange={(e) => setScores((s) => ({ ...s, [t.id]: e.target.value }))}
                      className="w-20 border border-gray-300 rounded px-2 py-1 text-sm"
                      aria-label={`Quality score for ${t.title}`}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {t.preview_url && (
                        <Link to={t.preview_url} target="_blank" className="inline-flex items-center gap-1 text-xs text-purple-700 hover:underline"><ExternalLink size={12} /> Open</Link>
                      )}
                      <button onClick={() => setTemplate(t, 'published')} className="text-xs px-2 py-1 rounded bg-green-600 text-white hover:bg-green-700">Publish</button>
                      <button onClick={() => setTemplate(t, 'in_review')} className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50">Back to review</button>
                      <button onClick={() => setTemplate(t, 'archived')} className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50">Archive</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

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
