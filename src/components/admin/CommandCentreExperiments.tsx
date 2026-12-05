import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { FlaskConical, Loader2, Play, Plus, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { formatLagos } from '../../lib/brandSocial';
import {
  DECISIONS, METRICS, PRIMARY_METRICS, STATUS_LABEL, canStart, fmt, nextCode, parseCodes, readResults,
  type Decision, type Experiment, type Metric,
} from '../../lib/experiments';

/**
 * Experiments (Growth Engine phase 2): the register (Hypothesis → Test → Results → Interpretation →
 * Decision → Next) and the retention gate. Results are refreshed nightly at 06:45 Lagos from what
 * Instagram/Facebook reported; nothing here decides on its own.
 */

interface GateRow { creative_format: string; reels: number; median_skip: number | null; median_watch_ms: number | null; blocked: boolean }
interface GateSettings { retention_gate_enabled: boolean; retention_gate_max_skip: number; retention_gate_min_reels: number; retention_gate_window_days: number }

const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;
const input = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm min-h-[44px] text-gray-900 dark:text-white';
const label = 'block text-xs font-semibold text-gray-700 dark:text-gray-200 mb-1';
const pct = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v * 100)}%`);
const fmtLabel = (f: string) => f.replace(/_/g, ' ');

const EMPTY = {
  title: '', hypothesis: '', variable: '', armA: '', armB: '', primary_metric: 'saves_shares_per_1k' as Metric,
  guard_metric: 'skip_rate' as Metric | '', min_posts_per_arm: 10, starts_on: '', ends_on: '',
};

export default function CommandCentreExperiments() {
  const [list, setList] = useState<Experiment[]>([]);
  const [gate, setGate] = useState<GateRow[]>([]);
  const [gateSettings, setGateSettings] = useState<GateSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    const [e, g, s] = await Promise.all([
      supabase.from('brand_social_experiments').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.rpc('brand_social_format_retention_admin'),
      supabase.from('brand_social_settings').select('retention_gate_enabled, retention_gate_max_skip, retention_gate_min_reels, retention_gate_window_days').limit(1).maybeSingle(),
    ]);
    if (e.error) { setErr(e.error.message); setLoading(false); return; }
    setList((e.data ?? []) as Experiment[]);
    if (g.error) toast.error(`Gate not loaded: ${g.error.message}`); else setGate((g.data ?? []) as GateRow[]);
    if (s.error) toast.error(`Gate settings not loaded: ${s.error.message}`); else setGateSettings(s.data as GateSettings | null);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const byId = useMemo(() => new Map(list.map((x) => [x.id, x])), [list]);

  async function create() {
    if (!form.title.trim() || !form.hypothesis.trim() || !form.variable.trim() || !form.armA.trim() || !form.armB.trim()) {
      toast.error('Fill in the title, hypothesis, the one variable and both arms.'); return;
    }
    setBusy('create');
    const { error } = await supabase.from('brand_social_experiments').insert({
      code: nextCode(list.map((x) => x.code)), title: form.title.trim(), hypothesis: form.hypothesis.trim(), variable: form.variable.trim(),
      arms: [{ key: 'a', label: form.armA.trim() }, { key: 'b', label: form.armB.trim() }],
      primary_metric: form.primary_metric, guard_metric: form.guard_metric || null, min_posts_per_arm: form.min_posts_per_arm,
      starts_on: form.starts_on || null, ends_on: form.ends_on || null,
    });
    setBusy(null);
    if (error) { toast.error(`Not saved: ${error.message}`); return; }
    toast.success('Experiment saved as a draft'); setForm(EMPTY); setShowForm(false); void load();
  }

  async function update(id: string, patch: Partial<Experiment>, ok: string) {
    setBusy(id);
    const { error } = await supabase.from('brand_social_experiments').update(patch).eq('id', id);
    setBusy(null);
    if (error) { toast.error(`Not saved: ${error.message}`); return false; }
    toast.success(ok); void load(); return true;
  }

  async function evaluate(id: string) {
    setBusy(id);
    const { error } = await supabase.rpc('brand_social_evaluate_experiments', { p_id: id });
    setBusy(null);
    if (error) { toast.error(`Not evaluated: ${error.message}`); return; }
    toast.success('Results refreshed from the latest collected metrics'); void load();
  }

  async function assign(id: string, arm: string, text: string, collab: boolean) {
    const codes = parseCodes(text);
    if (!codes.length) { toast.error('Paste one or more post codes like NOA-SOC-0800.'); return; }
    setBusy(id);
    const { data, error } = await supabase.rpc('brand_social_assign_arm', { p_experiment: id, p_arm: arm, p_codes: codes, p_collab_from_caption: collab });
    setBusy(null);
    if (error) { toast.error(`Not assigned: ${error.message}`); return; }
    toast.success(`${data ?? 0} of ${codes.length} posts added to arm ${arm.toUpperCase()}${collab ? ' with Collab invites' : ''}`);
  }

  if (loading) return <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 p-6"><Loader2 className="animate-spin" size={16} /> Loading experiments…</div>;
  if (err) return <p className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-900 dark:text-red-100">Could not load experiments: {err}</p>;

  return (
    <div className="space-y-5">
      {/* Retention gate */}
      <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-4" aria-labelledby="gate-h">
        <h3 id="gate-h" className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2"><ShieldCheck size={18} /> Retention gate</h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
          {gateSettings
            ? <>A format whose Instagram reels have a median 3-second skip above <strong>{pct(gateSettings.retention_gate_max_skip)}</strong> across at least <strong>{gateSettings.retention_gate_min_reels}</strong> reels in the last {gateSettings.retention_gate_window_days} days cannot be approved, unless the post is part of a running experiment. The gate is <strong>{gateSettings.retention_gate_enabled ? 'on' : 'off'}</strong>.</>
            : 'Gate settings could not be read.'}
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Reel retention by creative format</caption>
            <thead className="text-left text-xs text-gray-600 dark:text-gray-300"><tr>{['Format', 'Reels measured', 'Median 3-s skip', 'Median watch', 'Gate'].map((h) => <th key={h} scope="col" className="px-2 py-1 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {gate.length === 0 ? <tr><td colSpan={5} className="px-2 py-2 text-gray-600 dark:text-gray-300">No reel with a skip rate is linked to a format yet.</td></tr> : gate.map((g) => (
                <tr key={g.creative_format} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-100">
                  <td className="px-2 py-1.5 capitalize">{fmtLabel(g.creative_format)}</td><td className="px-2 py-1.5">{g.reels}</td>
                  <td className="px-2 py-1.5">{pct(g.median_skip)}</td><td className="px-2 py-1.5">{g.median_watch_ms == null ? '–' : `${(g.median_watch_ms / 1000).toFixed(1)} s`}</td>
                  <td className="px-2 py-1.5">{g.blocked ? <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-300"><ShieldAlert size={14} /> Blocked</span> : 'Open'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Register */}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2 mr-auto"><FlaskConical size={18} /> Experiments</h3>
        <button type="button" onClick={() => setShowForm((v) => !v)} className={btnPrimary}><Plus size={16} /> New experiment</button>
        <button type="button" onClick={() => void load()} className={btnQuiet}><RefreshCw size={16} /> Refresh</button>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">Change one thing at a time. Views and reach never decide a test. Results refresh daily at 06:45 Lagos, after the metrics are collected.</p>

      {showForm && (
        <form className="rounded-xl border border-blue-200 dark:border-blue-800 p-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <div className="sm:col-span-2"><label className={label} htmlFor="x-title">Title</label><input id="x-title" className={input} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="x-hyp">Hypothesis</label><textarea id="x-hyp" rows={2} className={input} placeholder="If we …, then … because …" value={form.hypothesis} onChange={(e) => setForm({ ...form, hypothesis: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={label} htmlFor="x-var">The one variable that differs</label><input id="x-var" className={input} value={form.variable} onChange={(e) => setForm({ ...form, variable: e.target.value })} /></div>
          <div><label className={label} htmlFor="x-a">Arm A</label><input id="x-a" className={input} value={form.armA} onChange={(e) => setForm({ ...form, armA: e.target.value })} /></div>
          <div><label className={label} htmlFor="x-b">Arm B</label><input id="x-b" className={input} value={form.armB} onChange={(e) => setForm({ ...form, armB: e.target.value })} /></div>
          <div><label className={label} htmlFor="x-pm">Decides the test</label>
            <select id="x-pm" className={input} value={form.primary_metric} onChange={(e) => setForm({ ...form, primary_metric: e.target.value as Metric })}>
              {PRIMARY_METRICS.map((m) => <option key={m} value={m}>{METRICS[m].label}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{METRICS[form.primary_metric].help}</p>
          </div>
          <div><label className={label} htmlFor="x-gm">Guard (must not get worse)</label>
            <select id="x-gm" className={input} value={form.guard_metric} onChange={(e) => setForm({ ...form, guard_metric: e.target.value as Metric | '' })}>
              <option value="">None</option>
              {(Object.keys(METRICS) as Metric[]).filter((m) => m !== form.primary_metric).map((m) => <option key={m} value={m}>{METRICS[m].label}</option>)}
            </select>
          </div>
          <div><label className={label} htmlFor="x-min">Posts needed per arm</label><input id="x-min" type="number" min={3} max={200} className={input} value={form.min_posts_per_arm} onChange={(e) => setForm({ ...form, min_posts_per_arm: Number(e.target.value) || 10 })} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className={label} htmlFor="x-s">Starts</label><input id="x-s" type="date" className={input} value={form.starts_on} onChange={(e) => setForm({ ...form, starts_on: e.target.value })} /></div>
            <div><label className={label} htmlFor="x-e">Ends</label><input id="x-e" type="date" className={input} value={form.ends_on} onChange={(e) => setForm({ ...form, ends_on: e.target.value })} /></div>
          </div>
          <div className="sm:col-span-2 flex gap-2"><button type="submit" disabled={busy === 'create'} className={btnPrimary}>{busy === 'create' ? <Loader2 className="animate-spin" size={16} /> : null} Save as draft</button>
            <button type="button" onClick={() => setShowForm(false)} className={btnQuiet}>Cancel</button></div>
        </form>
      )}

      {list.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-300">No experiments yet.</p> : list.map((x) => (
        <ExperimentCard key={x.id} x={x} busy={busy === x.id} next={x.next_experiment_id ? byId.get(x.next_experiment_id) ?? null : null} others={list.filter((o) => o.id !== x.id)}
          onUpdate={(p, ok) => update(x.id, p, ok)} onEvaluate={() => void evaluate(x.id)} onAssign={(arm, text, collab) => void assign(x.id, arm, text, collab)} />
      ))}
    </div>
  );
}

function ExperimentCard({ x, busy, next, others, onUpdate, onEvaluate, onAssign }: {
  x: Experiment; busy: boolean; next: Experiment | null; others: Experiment[];
  onUpdate: (p: Partial<Experiment>, ok: string) => Promise<boolean>; onEvaluate: () => void; onAssign: (arm: string, text: string, collab: boolean) => void;
}) {
  const [dates, setDates] = useState({ starts_on: x.starts_on ?? '', ends_on: x.ends_on ?? '' });
  const [interp, setInterp] = useState(x.interpretation ?? '');
  const [decision, setDecision] = useState<Decision | ''>(x.decision ?? '');
  const [note, setNote] = useState(x.decision_note ?? '');
  const [nextId, setNextId] = useState(x.next_experiment_id ?? '');
  const [arm, setArm] = useState(x.arms[0]?.key ?? 'a');
  const [codes, setCodes] = useState('');
  const [collab, setCollab] = useState(false);
  const reading = readResults(x);
  const res = x.results?.arms ?? {};
  const open = x.status === 'draft' || x.status === 'running' || x.status === 'evaluating';
  const startProblem = canStart({ ...x, ...dates, starts_on: dates.starts_on || null, ends_on: dates.ends_on || null });
  const id = (s: string) => `${x.code}-${s}`;

  return (
    <article className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3" aria-labelledby={id('h')}>
      <header className="flex flex-wrap items-baseline gap-2">
        <h4 id={id('h')} className="text-sm font-bold text-gray-900 dark:text-white">{x.code} · {x.title}</h4>
        <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:text-gray-200">{STATUS_LABEL[x.status]}</span>
        <span className="text-xs text-gray-500 dark:text-gray-400">{x.platform === 'instagram' ? 'Instagram' : 'Facebook'} · {x.starts_on ?? '?'} → {x.ends_on ?? '?'} · {x.min_posts_per_arm} posts per arm</span>
      </header>
      <dl className="grid gap-1 text-sm text-gray-700 dark:text-gray-200">
        <div><dt className="inline font-semibold">Hypothesis: </dt><dd className="inline">{x.hypothesis}</dd></div>
        <div><dt className="inline font-semibold">Variable: </dt><dd className="inline">{x.variable}</dd></div>
        <div><dt className="inline font-semibold">Decided by: </dt><dd className="inline">{METRICS[x.primary_metric].label}{x.guard_metric ? ` · guard: ${METRICS[x.guard_metric].label}` : ''}</dd></div>
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Results by arm</caption>
          <thead className="text-left text-xs text-gray-600 dark:text-gray-300"><tr>{['Arm', 'Posts', 'Median reach', '3-s skip', 'Saves+shares /1k', 'Follows /1k', 'Profile visits /1k', 'Comments /1k'].map((h) => <th key={h} scope="col" className="px-2 py-1 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {x.arms.map((a) => {
              const r = res[a.key];
              return (
                <tr key={a.key} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-100">
                  <td className="px-2 py-1.5 font-semibold">{a.key.toUpperCase()} · {a.label}</td>
                  <td className="px-2 py-1.5">{r ? `${r.posts}${r.enough ? '' : ` of ${x.min_posts_per_arm}`}` : '0'}</td>
                  <td className="px-2 py-1.5">{fmt(r?.median_reach, 'non_follower_reach')}</td><td className="px-2 py-1.5">{fmt(r?.skip_rate, 'skip_rate')}</td>
                  <td className="px-2 py-1.5">{fmt(r?.saves_shares_per_1k, 'saves_shares_per_1k')}</td><td className="px-2 py-1.5">{fmt(r?.follows_per_1k, 'follows_per_1k')}</td>
                  <td className="px-2 py-1.5">{fmt(r?.profile_visits_per_1k, 'profile_visits_per_1k')}</td><td className="px-2 py-1.5">{fmt(r?.comments_per_1k, 'comments_per_1k')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={`text-sm ${reading.kind === 'leader' ? 'text-gray-900 dark:text-white font-semibold' : 'text-gray-600 dark:text-gray-300'}`}>{reading.text}</p>
      <p className="text-xs text-gray-500 dark:text-gray-400">Results {x.evaluated_at ? `refreshed ${formatLagos(x.evaluated_at)}` : 'not computed yet'}.</p>

      {open && (
        <details className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-gray-900 dark:text-white min-h-[44px] flex items-center">Add posts to an arm</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-[160px_1fr]">
            <div><label className={label} htmlFor={id('arm')}>Arm</label>
              <select id={id('arm')} className={input} value={arm} onChange={(e) => setArm(e.target.value)}>{x.arms.map((a) => <option key={a.key} value={a.key}>{a.key.toUpperCase()} · {a.label}</option>)}</select></div>
            <div><label className={label} htmlFor={id('codes')}>Post codes</label><textarea id={id('codes')} rows={2} className={input} placeholder="NOA-SOC-0800, NOA-SOC-0801" value={codes} onChange={(e) => setCodes(e.target.value)} /></div>
          </div>
          <label className="mt-2 flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200 min-h-[44px]">
            <input type="checkbox" className="mt-1 h-5 w-5" checked={collab} onChange={(e) => setCollab(e.target.checked)} />
            <span>Invite the featured business as an Instagram Collab (the @handle in the Spotlight caption). Instagram sends them an invite in our name.</span>
          </label>
          <button type="button" disabled={busy} onClick={() => onAssign(arm, codes, collab)} className={`${btnQuiet} mt-2`}>Add to arm</button>
        </details>
      )}

      {x.status === 'draft' && (
        <div className="flex flex-wrap items-end gap-2">
          <div><label className={label} htmlFor={id('s')}>Starts</label><input id={id('s')} type="date" className={input} value={dates.starts_on} onChange={(e) => setDates({ ...dates, starts_on: e.target.value })} /></div>
          <div><label className={label} htmlFor={id('e')}>Ends</label><input id={id('e')} type="date" className={input} value={dates.ends_on} onChange={(e) => setDates({ ...dates, ends_on: e.target.value })} /></div>
          <button type="button" disabled={busy || Boolean(startProblem)} title={startProblem ?? undefined}
            onClick={() => void onUpdate({ status: 'running', starts_on: dates.starts_on, ends_on: dates.ends_on }, `${x.code} is running`)} className={btnPrimary}><Play size={16} /> Start</button>
          {startProblem && <span className="text-xs text-gray-500 dark:text-gray-400">{startProblem}</span>}
        </div>
      )}

      {(x.status === 'running' || x.status === 'evaluating') && (
        <div className="space-y-2 border-t border-gray-100 dark:border-gray-800 pt-3">
          <button type="button" disabled={busy} onClick={onEvaluate} className={btnQuiet}><RefreshCw size={16} /> Refresh results now</button>
          <div><label className={label} htmlFor={id('i')}>Interpretation: what the numbers mean</label><textarea id={id('i')} rows={2} className={input} value={interp} onChange={(e) => setInterp(e.target.value)} /></div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div><label className={label} htmlFor={id('d')}>Decision</label>
              <select id={id('d')} className={input} value={decision} onChange={(e) => setDecision(e.target.value as Decision | '')}>
                <option value="">Not decided</option>{(Object.keys(DECISIONS) as Decision[]).map((d) => <option key={d} value={d}>{DECISIONS[d]}</option>)}
              </select></div>
            <div><label className={label} htmlFor={id('n')}>Next experiment</label>
              <select id={id('n')} className={input} value={nextId} onChange={(e) => setNextId(e.target.value)}>
                <option value="">None yet</option>{others.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.title}</option>)}
              </select></div>
          </div>
          <div><label className={label} htmlFor={id('dn')}>Decision note</label><input id={id('dn')} className={input} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !decision || !interp.trim()} title={!decision || !interp.trim() ? 'Write the interpretation and pick a decision first.' : undefined}
              onClick={() => void onUpdate({ interpretation: interp.trim(), decision: decision as Decision, decision_note: note.trim() || null, next_experiment_id: nextId || null, status: 'decided' }, `${x.code} decided`)}
              className={btnPrimary}>Record decision</button>
            <button type="button" disabled={busy} onClick={() => void onUpdate({ status: 'abandoned', interpretation: interp.trim() || x.interpretation }, `${x.code} abandoned`)} className={btnQuiet}>Abandon</button>
          </div>
        </div>
      )}

      {x.status === 'decided' && (
        <div className="border-t border-gray-100 dark:border-gray-800 pt-3 text-sm text-gray-700 dark:text-gray-200 space-y-1">
          <p><strong>Interpretation:</strong> {x.interpretation}</p>
          <p><strong>Decision:</strong> {x.decision ? DECISIONS[x.decision] : '–'}{x.decision_note ? `: ${x.decision_note}` : ''}</p>
          <p><strong>Next:</strong> {next ? `${next.code} · ${next.title}` : 'none'}</p>
        </div>
      )}
    </article>
  );
}
