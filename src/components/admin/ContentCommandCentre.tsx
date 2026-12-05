import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, BarChart3, CalendarDays, Columns3, FlaskConical, Loader2, RefreshCw, Save, ShieldCheck } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { formatLagos } from '../../lib/brandSocial';
import CommandCentrePerformance from './CommandCentrePerformance';
import CommandCentreExperiments from './CommandCentreExperiments';
import {
  COLUMNS, STAGES, STAGE_LABEL, calendarWeeks, columnCounts, columnOf, conceptCode, conceptTitle, dayLabel, isOverdue, isStage,
  type Stage,
} from '../../lib/contentCommandCentre';

/**
 * Content Command Centre — the production side of Brand Social.
 *
 * Every row is a brand_social_production record attached to one brand_social_content draft.
 * The stage here tracks the team's work (script, shoot, edit…). It never approves or publishes:
 * a post still goes out only after it is approved in the Queue, through the existing guard.
 */

interface Row {
  content_id: string; stage: Stage; owner_name: string | null; deadline: string | null; presenter_mode: string | null;
  script: string | null; shot_list: string | null; broll: string | null; onscreen_text: string | null; edit_notes: string | null;
  thumbnail: string | null; asset_needs: string | null; consent_needs: string | null; shoot_batch: number | null; shoot_by: string | null;
  content: {
    id: string; code: string; hook: string | null; planned_at: string | null; status: string; review_note: string | null;
    evidence: string | null; week_no: number | null; department: string | null;
    series: { name: string; slug: string } | null;
  } | null;
}
interface Consent { id: string; kind: string; person_name: string; handle: string | null; scope: string; excludes: string | null; given_at: string; withdrawn_at: string | null }

const EDITABLE = ['script', 'shot_list', 'broll', 'onscreen_text', 'edit_notes', 'consent_needs', 'asset_needs'] as const;
type Editable = typeof EDITABLE[number];
const FIELD_LABEL: Record<Editable, string> = {
  script: 'Script / beats', shot_list: 'Shot list', broll: 'B-roll', onscreen_text: 'On-screen text', edit_notes: 'Edit notes',
  consent_needs: 'Consent and checks needed', asset_needs: 'Version without the presenter',
};

const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;
const input = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white min-h-[44px]';
const STATUS_LABEL: Record<string, string> = { draft: 'Draft', in_review: 'Waiting for approval', approved: 'Approved', sent: 'Sent', failed: 'Needs attention', rejected: 'Rejected', cancelled: 'Cancelled', sending: 'Sending' };

function titleOf(r: Row): string {
  return conceptTitle(r.content?.review_note, r.content?.hook ?? 'Untitled');
}

export default function ContentCommandCentre() {
  const [rows, setRows] = useState<Row[]>([]);
  const [consents, setConsents] = useState<Consent[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<'calendar' | 'board' | 'performance' | 'experiments'>('calendar');
  const [series, setSeries] = useState('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Row>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    const [prod, cons] = await Promise.all([
      supabase.from('brand_social_production')
        .select('content_id, stage, owner_name, deadline, presenter_mode, script, shot_list, broll, onscreen_text, edit_notes, thumbnail, asset_needs, consent_needs, shoot_batch, shoot_by, '
          + 'content:brand_social_content(id, code, hook, planned_at, status, review_note, evidence, week_no, department, series:brand_social_series(name, slug))')
        .limit(1000),
      supabase.from('brand_social_consents').select('id, kind, person_name, handle, scope, excludes, given_at, withdrawn_at').order('given_at'),
    ]);
    if (prod.error) { setErr(prod.error.message); setLoading(false); return; }
    if (cons.error) { setErr(cons.error.message); setLoading(false); return; }
    setRows(((prod.data ?? []) as unknown as Row[]).filter((r) => r.content && isStage(r.stage)));
    setConsents((cons.data ?? []) as Consent[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const seriesList = useMemo(() => [...new Set(rows.map((r) => r.content?.series?.name).filter(Boolean) as string[])].sort(), [rows]);
  const shown = useMemo(() => rows.filter((r) => series === 'all' || r.content?.series?.name === series), [rows, series]);
  const counts = useMemo(() => columnCounts(shown.map((r) => r.stage)), [shown]);
  const overdue = useMemo(() => shown.filter((r) => isOverdue(r.stage, r.deadline)).length, [shown]);
  const weeks = useMemo(() => calendarWeeks(shown.map((r) => ({ id: r.content_id, plannedAt: r.content?.planned_at ?? null, weekNo: r.content?.week_no ?? null, row: r }))), [shown]);
  const current = rows.find((r) => r.content_id === selected) ?? null;

  const pick = (r: Row) => { setSelected(r.content_id); setDraft({}); };
  const val = <K extends keyof Row>(k: K): Row[K] | undefined => (k in draft ? (draft[k] as Row[K]) : current?.[k]);

  async function save() {
    if (!current || Object.keys(draft).length === 0) return;
    setSaving(true);
    const { error } = await supabase.from('brand_social_production').update(draft).eq('content_id', current.content_id);
    setSaving(false);
    if (error) { toast.error(`Not saved: ${error.message}`); return; }
    toast.success('Saved');
    setRows((rs) => rs.map((r) => (r.content_id === current.content_id ? { ...r, ...draft } as Row : r)));
    setDraft({});
  }

  const card = (r: Row) => {
    const late = isOverdue(r.stage, r.deadline);
    return (
      <button key={r.content_id} type="button" onClick={() => pick(r)}
        className={`w-full text-left rounded-lg border p-3 min-h-[44px] transition ${selected === r.content_id ? 'border-blue-600 ring-2 ring-blue-600/30' : 'border-gray-200 dark:border-gray-700'} bg-white dark:bg-gray-900 hover:border-blue-400`}>
        <div className="flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
          <span>{conceptCode(r.content?.evidence) ?? r.content?.code}</span>
          {late && <span className="inline-flex items-center gap-1 font-semibold text-red-600"><AlertTriangle size={12} /> Overdue</span>}
        </div>
        <div className="mt-1 text-sm font-semibold text-gray-900 dark:text-white line-clamp-2">{titleOf(r)}</div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2 py-0.5 text-gray-700 dark:text-gray-200">{STAGE_LABEL[r.stage]}</span>
          {r.content?.series?.name && <span className="rounded-full bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 text-blue-700 dark:text-blue-200">{r.content.series.name}</span>}
        </div>
      </button>
    );
  };

  if (loading) return <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 p-6"><Loader2 className="animate-spin" size={16} /> Loading the Command Centre…</div>;
  if (err) return (
    <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-900 dark:text-red-100">
      <p className="font-semibold">Could not load the Command Centre.</p><p className="mt-1">{err}</p>
      <button type="button" onClick={() => void load()} className={`${btnQuiet} mt-3`}><RefreshCw size={16} /> Try again</button>
    </div>
  );
  if (rows.length === 0) return <p className="text-sm text-gray-600 dark:text-gray-300 p-6">No production records yet.</p>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Stages track the team’s work. Nothing here publishes: a post goes out only after it is approved in the Queue.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        {counts.map((c) => (
          <div key={c.column} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <div className="text-xs text-gray-500 dark:text-gray-400">{c.label}</div>
            <div className="text-2xl font-bold text-gray-900 dark:text-white">{c.count}</div>
          </div>
        ))}
        <div className={`rounded-lg border p-3 ${overdue ? 'border-red-300 bg-red-50 dark:bg-red-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
          <div className="text-xs text-gray-500 dark:text-gray-400">Overdue</div>
          <div className={`text-2xl font-bold ${overdue ? 'text-red-600' : 'text-gray-900 dark:text-white'}`}>{overdue}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setView('calendar')} aria-pressed={view === 'calendar'} className={view === 'calendar' ? btnPrimary : btnQuiet}><CalendarDays size={16} /> Calendar</button>
        <button type="button" onClick={() => setView('board')} aria-pressed={view === 'board'} className={view === 'board' ? btnPrimary : btnQuiet}><Columns3 size={16} /> Production board</button>
        <button type="button" onClick={() => setView('performance')} aria-pressed={view === 'performance'} className={view === 'performance' ? btnPrimary : btnQuiet}><BarChart3 size={16} /> Performance</button>
        <button type="button" onClick={() => setView('experiments')} aria-pressed={view === 'experiments'} className={view === 'experiments' ? btnPrimary : btnQuiet}><FlaskConical size={16} /> Experiments</button>
        <label className="sr-only" htmlFor="cc-series">Series</label>
        <select id="cc-series" value={series} onChange={(e) => setSeries(e.target.value)} className={`${input} w-auto`}>
          <option value="all">All series</option>
          {seriesList.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" onClick={() => void load()} className={btnQuiet}><RefreshCw size={16} /> Refresh</button>
      </div>

      {view === 'performance' ? <CommandCentrePerformance /> : view === 'experiments' ? <CommandCentreExperiments /> : (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {view === 'calendar' ? (
            <div className="space-y-5">
              {weeks.map((w) => (
                <section key={w.week}>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">{w.week ? `Week ${w.week}` : 'No week'}</h3>
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                    {w.days.map((d) => (
                      <div key={d.day} className="space-y-2">
                        <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">{dayLabel(d.day)}</div>
                        {d.items.map((it) => card(it.row))}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-5">
              {COLUMNS.map((c) => (
                <div key={c.id} className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">{c.label}</div>
                  {shown.filter((r) => columnOf(r.stage) === c.id)
                    .sort((a, b) => (a.content?.planned_at ?? '').localeCompare(b.content?.planned_at ?? ''))
                    .map(card)}
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="lg:sticky lg:top-4 self-start rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3 bg-white dark:bg-gray-900">
          {!current ? (
            <p className="text-sm text-gray-600 dark:text-gray-300">Pick a card to see and edit its production details.</p>
          ) : (
            <>
              <div>
                <div className="text-xs text-gray-500 dark:text-gray-400">{conceptCode(current.content?.evidence) ?? current.content?.code} · {current.content?.code}</div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">{titleOf(current)}</h3>
                <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">
                  {formatLagos(current.content?.planned_at)} · {current.content?.series?.name ?? 'No series'} · {current.presenter_mode ?? 'No presenter mode'}
                </p>
                <p className="text-xs mt-1 text-gray-600 dark:text-gray-300">Post status: <span className="font-semibold">{STATUS_LABEL[current.content?.status ?? ''] ?? current.content?.status}</span></p>
              </div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-200">Stage
                <select className={`${input} mt-1`} value={val('stage') ?? 'idea'} onChange={(e) => setDraft((d) => ({ ...d, stage: e.target.value as Stage }))}>
                  {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-200">Owner
                  <input className={`${input} mt-1`} value={val('owner_name') ?? ''} onChange={(e) => setDraft((d) => ({ ...d, owner_name: e.target.value || null }))} />
                </label>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-200">Deadline
                  <input type="date" className={`${input} mt-1`} value={val('deadline') ?? ''} onChange={(e) => setDraft((d) => ({ ...d, deadline: e.target.value || null }))} />
                </label>
              </div>
              {EDITABLE.map((k) => (
                <label key={k} className="block text-xs font-semibold text-gray-700 dark:text-gray-200">{FIELD_LABEL[k]}
                  <textarea rows={k === 'script' ? 8 : 3} className={`${input} mt-1 font-normal`} value={(val(k) as string | null) ?? ''}
                    onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value || null }))} />
                </label>
              ))}
              <button type="button" onClick={() => void save()} disabled={saving || Object.keys(draft).length === 0} className={`${btnPrimary} w-full`}>
                {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />} Save changes
              </button>
            </>
          )}
        </aside>
      </div>
      )}

      <details className="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-gray-900 dark:text-white inline-flex items-center gap-2 min-h-[44px]">
          <ShieldCheck size={16} /> Consent register ({consents.filter((c) => !c.withdrawn_at).length} active)
        </summary>
        <ul className="mt-3 space-y-3">
          {consents.map((c) => (
            <li key={c.id} className="text-sm text-gray-700 dark:text-gray-200">
              <div className="font-semibold">{c.person_name} {c.handle && <span className="font-normal text-gray-500">{c.handle}</span>} · {c.kind.replace('_', ' ')}{c.withdrawn_at ? ' · withdrawn' : ''}</div>
              <div className="text-xs mt-0.5">Agreed: {c.scope}</div>
              {c.excludes && <div className="text-xs mt-0.5">Not agreed: {c.excludes}</div>}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
