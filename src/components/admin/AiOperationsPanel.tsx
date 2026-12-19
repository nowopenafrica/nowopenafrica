/**
 * NowOpen AI operations (Phase 2, 2026-12-19): monitoring, the job queue and
 * call history, in one panel under the gateway's route editor.
 *
 * Monitor: public.ai_monitor (admin only): today's spend against each task's
 *   cap, failures, and how each provider/model has answered over 24 hours.
 * Jobs: ai_jobs (admin read). Retry, cancel, queue a test job and "Run now"
 *   go through the ai-jobs edge function, which checks is_admin itself.
 * History: ai_usage, newest first, filterable, with every attempt a call made.
 *
 * Nothing here calls a model except "Queue a test job" (one short call).
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Play, RefreshCw, RotateCcw, Send, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatUsd } from '../../lib/aiUsage';
import {
  ageLabel, attemptLine, budgetLabel, budgetState, parseMonitor, providerHealth, shortError,
  type Attempt, type Monitor,
} from '../../lib/aiOps';

type Tab = 'monitor' | 'jobs' | 'history';

const btn = 'inline-flex items-center gap-1.5 rounded-xl border border-gray-300 dark:border-gray-600 px-3 text-[12px] font-semibold min-h-[44px] disabled:opacity-40';
const field = 'rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-[12px] min-h-[44px]';

const tone = {
  ok: 'text-emerald-700 dark:text-emerald-400',
  warn: 'text-amber-700 dark:text-amber-400',
  bad: 'text-red-600 dark:text-red-400',
  dim: 'text-gray-500 dark:text-gray-400',
};

/* ── Monitor ─────────────────────────────────────────────────────────────── */

function MonitorTab() {
  const [m, setM] = useState<Monitor | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    setProblem(null);
    const { data, error } = await supabase.rpc('ai_monitor', { p_days: 7 });
    if (error) { setProblem(error.message); return; }
    setM(parseMonitor(data));
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (problem) return <p role="alert" className={`text-[12px] ${tone.bad}`}>Could not read the monitor: {problem}</p>;
  if (!m) return <p className={`text-[12px] ${tone.dim}`}><Loader2 size={12} className="inline animate-spin" /> Loading…</p>;

  const spentToday = m.tasks.reduce((a, t) => a + t.spend_today_usd, 0);
  const callsToday = m.tasks.reduce((a, t) => a + t.calls_today, 0);
  const failsToday = m.tasks.reduce((a, t) => a + t.failures_today, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[12px] text-gray-700 dark:text-gray-200">
          Today (Lagos): <b>{callsToday}</b> calls, <b className={failsToday ? tone.bad : ''}>{failsToday}</b> failed, {formatUsd(spentToday)} spent.
          {' '}Queue: {m.jobs.queued} waiting, {m.jobs.running} running
          {m.jobs.stuck ? <span className={tone.warn}>, {m.jobs.stuck} past their lease (will be picked up again)</span> : null}.
        </p>
        <button className={btn} onClick={() => void load()}><RefreshCw size={14} /> Reload</button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[12px] min-w-[720px]">
          <thead className="text-[10px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="py-2 pr-3">Task</th><th className="py-2 pr-3">Today</th><th className="py-2 pr-3">Budget</th>
              <th className="py-2 pr-3">{m.days} days</th><th className="py-2 pr-3">Spend</th><th className="py-2">Last failure</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
            {m.tasks.map((t) => {
              const b = budgetState(t.spend_today_usd, t.daily_budget_usd);
              return (
                <tr key={t.task} className={t.enabled === false ? 'opacity-60' : ''}>
                  <td className="py-2 pr-3 font-mono">{t.task}{t.enabled === false && <span className={tone.dim}> (off)</span>}{t.enabled === null && <span className={tone.warn}> (no route)</span>}</td>
                  <td className={`py-2 pr-3 ${t.daily_call_cap !== null && t.calls_today >= t.daily_call_cap ? tone.warn : ''}`}>{t.calls_today}{t.daily_call_cap !== null && ` of ${t.daily_call_cap}`} calls{t.failures_today ? <span className={tone.bad}> · {t.failures_today} failed</span> : null}{t.refused_today ? <span className={tone.dim}> · {t.refused_today} held back by the cap</span> : null}</td>
                  <td className={`py-2 pr-3 ${b === 'spent' ? tone.bad : b === 'near' ? tone.warn : ''}`}>
                    {formatUsd(t.spend_today_usd)}{t.daily_budget_usd !== null && ` of ${formatUsd(t.daily_budget_usd)}`}
                    <span className={`block text-[11px] ${b === 'ok' || b === 'none' ? tone.dim : ''}`}>{budgetLabel(t.spend_today_usd, t.daily_budget_usd)}</span>
                  </td>
                  <td className="py-2 pr-3">{t.ok}/{t.calls} answered{t.avg_latency_ms !== null && <span className={tone.dim}> · {(t.avg_latency_ms / 1000).toFixed(1)}s avg</span>}</td>
                  <td className="py-2 pr-3">{formatUsd(t.spend_usd)}{t.unpriced_ok ? <span className={tone.dim}> + {t.unpriced_ok} unpriced</span> : null}</td>
                  <td className="py-2 max-w-[280px]">
                    {t.last_failure_at
                      ? <><span className={tone.dim}>{ageLabel(t.last_failure_at)} ago · </span>{shortError(t.last_failure_reason) ?? 'unknown'}</>
                      : <span className={tone.dim}>none</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div>
        <h4 className="text-[12px] font-bold text-gray-900 dark:text-white">Providers, last 24 hours</h4>
        {m.providers.length === 0 ? (
          <p className={`mt-1 text-[12px] ${tone.dim}`}>No provider was tried in the last 24 hours.</p>
        ) : (
          <ul className="mt-1 divide-y divide-gray-100 dark:divide-gray-700 text-[12px]">
            {m.providers.map((p) => {
              const h = providerHealth(p);
              return (
                <li key={`${p.provider}/${p.model}`} className="py-1.5 flex flex-wrap gap-x-3">
                  <span className="font-mono">{p.provider} {p.model}</span>
                  <span className={h === 'healthy' ? tone.ok : h === 'degraded' ? tone.warn : tone.bad}>
                    {h}: {p.ok}/{p.tries} answered{p.rate_limited ? `, ${p.rate_limited} rate-limited` : ''}
                  </span>
                  {p.last_ok_at && <span className={tone.dim}>last answer {ageLabel(p.last_ok_at)} ago</span>}
                  {h !== 'healthy' && p.last_error && <span className={tone.dim}>{shortError(p.last_error)}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {m.daily.length > 0 && (
        <div>
          <h4 className="text-[12px] font-bold text-gray-900 dark:text-white">By day</h4>
          <ul className="mt-1 text-[12px] grid gap-1 sm:grid-cols-2 lg:grid-cols-4">
            {m.daily.map((d) => (
              <li key={d.day}><span className={tone.dim}>{d.day}</span> · {d.ok}/{d.calls} answered · {formatUsd(d.spend_usd)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ── Jobs ────────────────────────────────────────────────────────────────── */

interface JobRow {
  id: string; task: string; status: string; attempts: number; max_attempts: number;
  error: string | null; result_text: string | null; provider: string | null; model: string | null;
  cost_usd: number | string | null; created_at: string; run_after: string; finished_at: string | null;
  created_by: string; ref: string | null;
}

async function callJobs(body: Record<string, unknown>): Promise<{ ok: boolean; message?: string; data?: Record<string, unknown> }> {
  const { data, error } = await supabase.functions.invoke('ai-jobs', { body });
  if (error) {
    // The function's own words are in the response body.
    let message = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') message = ((await ctx.json()) as { error?: string }).error ?? message;
    } catch { /* keep the generic message */ }
    return { ok: false, message };
  }
  return { ok: true, data: data as Record<string, unknown> };
}

function JobsTab() {
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const [tasks, setTasks] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [task, setTask] = useState('');
  const [prompt, setPrompt] = useState('Say hello to a new business owner in Lagos.');

  const load = useCallback(async () => {
    const [j, r] = await Promise.all([
      supabase.from('ai_jobs')
        .select('id, task, status, attempts, max_attempts, error, result_text, provider, model, cost_usd, created_at, run_after, finished_at, created_by, ref')
        .order('created_at', { ascending: false }).limit(50),
      supabase.from('ai_task_routes').select('task').eq('enabled', true).order('task'),
    ]);
    const err = j.error ?? r.error;
    if (err) { setProblem(err.message); return; }
    setProblem(null);
    setJobs((j.data ?? []) as JobRow[]);
    const names = (r.data ?? []).map((x) => x.task as string);
    setTasks(names);
    setTask((t) => t || names.find((n) => n === 'search.assistant') || names[0] || '');
  }, []);
  useEffect(() => { void load(); }, [load]);

  // While anything is waiting or running, look again every 10 seconds.
  const live = (jobs ?? []).some((j) => j.status === 'queued' || j.status === 'running');
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void load(), 10_000);
    return () => clearInterval(t);
  }, [live, load]);

  const act = async (key: string, body: Record<string, unknown>, done: (d?: Record<string, unknown>) => string) => {
    setBusy(key); setNote(null); setProblem(null);
    const r = await callJobs(body);
    setBusy(null);
    if (!r.ok) setProblem(r.message ?? 'That did not work.');
    else setNote(done(r.data));
    void load();
  };

  return (
    <div className="space-y-4">
      <form
        className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 grid gap-2 sm:grid-cols-[180px_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          void act('enqueue', { action: 'enqueue', task, prompt }, () => 'Queued. The scheduler picks it up within a minute, or press Run now.');
        }}
      >
        <select aria-label="Task for the test job" className={field} value={task} onChange={(e) => setTask(e.target.value)}>
          {tasks.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input aria-label="What the test job should ask" className={field} value={prompt} maxLength={8000}
          onChange={(e) => setPrompt(e.target.value)} />
        <button type="submit" className={btn} disabled={!!busy || !task || !prompt.trim()}>
          {busy === 'enqueue' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Queue a test job
        </button>
        <p className={`sm:col-span-3 text-[11px] ${tone.dim}`}>
          A test job uses the task's real route and budget, and counts in the monitor like any other call.
        </p>
      </form>

      <div className="flex items-center gap-2 flex-wrap">
        <button className={btn} disabled={!!busy} onClick={() => void act('work', { action: 'work' }, (d) => {
          const s = (d?.summary ?? {}) as Record<string, number>;
          return s.claimed ? `Ran ${s.claimed}: ${s.succeeded ?? 0} done, ${s.retrying ?? 0} will retry, ${s.failed ?? 0} failed.` : 'Nothing was due.';
        })}>
          {busy === 'work' ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run now
        </button>
        <button className={btn} onClick={() => void load()}><RefreshCw size={14} /> Reload</button>
      </div>

      {problem && <p role="alert" className={`text-[12px] ${tone.bad}`}>{problem}</p>}
      {note && <p role="status" className="text-[12px] text-gray-700 dark:text-gray-200">{note}</p>}
      {jobs === null && !problem && <p className={`text-[12px] ${tone.dim}`}><Loader2 size={12} className="inline animate-spin" /> Loading…</p>}
      {jobs?.length === 0 && <p className={`text-[12px] ${tone.dim}`}>No jobs yet. Nothing in NowOpen queues AI work yet except tests from here.</p>}

      {jobs && jobs.length > 0 && (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700 text-[12px]">
          {jobs.map((j) => (
            <li key={j.id} className="py-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={j.status === 'succeeded' ? tone.ok : j.status === 'failed' ? tone.bad : j.status === 'cancelled' ? tone.dim : tone.warn}>
                  {j.status}
                </span>
                <span className="font-mono">{j.task}</span>
                <span className={tone.dim}>{ageLabel(j.created_at)} ago · try {j.attempts}/{j.max_attempts} · {j.created_by === 'admin' ? 'admin test' : (j.ref ?? 'server')}</span>
                {j.status === 'queued' && new Date(j.run_after).getTime() > Date.now() && (
                  <span className={tone.dim}>next try at {new Date(j.run_after).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                )}
                {j.status === 'succeeded' && <span className={tone.dim}>{j.model ?? j.provider} · {j.cost_usd === null ? 'unpriced' : formatUsd(Number(j.cost_usd))}</span>}
                {(j.status === 'failed' || j.status === 'cancelled') && (
                  <button className={btn} disabled={!!busy} onClick={() => void act(j.id, { action: 'retry', id: j.id }, () => 'Queued again.')}>
                    <RotateCcw size={14} /> Retry
                  </button>
                )}
                {j.status === 'queued' && (
                  <button className={btn} disabled={!!busy} onClick={() => void act(j.id, { action: 'cancel', id: j.id }, () => 'Cancelled.')}>
                    <X size={14} /> Cancel
                  </button>
                )}
              </div>
              {j.result_text && <p className="mt-1 text-gray-700 dark:text-gray-200 whitespace-pre-wrap line-clamp-3">{j.result_text}</p>}
              {j.error && j.status !== 'succeeded' && <p className={`mt-1 ${tone.dim}`}>{shortError(j.error)}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── History ─────────────────────────────────────────────────────────────── */

interface HistoryRow {
  id: number; created_at: string; task: string; ok: boolean; reason: string | null;
  provider: string | null; model: string | null; input_tokens: number | null; output_tokens: number | null;
  cost_usd: number | string | null; latency_ms: number | null; user_id: string | null; ref: string | null;
  attempts: Attempt[] | null;
}

const PAGE = 50;

function HistoryTab() {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [tasks, setTasks] = useState<string[]>([]);
  const [task, setTask] = useState('');
  const [outcome, setOutcome] = useState<'all' | 'ok' | 'failed'>('all');
  const [refText, setRefText] = useState('');
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from('ai_task_routes').select('task').order('task');
      if (!error) setTasks((data ?? []).map((x) => x.task as string));
    })();
  }, []);

  const load = useCallback(async () => {
    setProblem(null);
    let q = supabase.from('ai_usage')
      .select('id, created_at, task, ok, reason, provider, model, input_tokens, output_tokens, cost_usd, latency_ms, user_id, ref, attempts')
      .order('id', { ascending: false })
      .range(page * PAGE, page * PAGE + PAGE); // one extra row says whether there is another page
    if (task) q = q.eq('task', task);
    if (outcome !== 'all') q = q.eq('ok', outcome === 'ok');
    const r = refText.trim().replace(/[%,()]/g, ' ').trim();
    if (r) q = q.ilike('ref', `%${r}%`);
    const { data, error } = await q;
    if (error) { setProblem(error.message); return; }
    const list = (data ?? []) as HistoryRow[];
    setMore(list.length > PAGE);
    setRows(list.slice(0, PAGE));
  }, [task, outcome, refText, page]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <select aria-label="Filter by task" className={field} value={task} onChange={(e) => { setPage(0); setTask(e.target.value); }}>
          <option value="">All tasks</option>
          {tasks.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="Filter by outcome" className={field} value={outcome} onChange={(e) => { setPage(0); setOutcome(e.target.value as typeof outcome); }}>
          <option value="all">Answered and failed</option><option value="ok">Answered</option><option value="failed">Failed</option>
        </select>
        <input aria-label="Search by reference" placeholder="Reference contains…" className={field} value={refText}
          onChange={(e) => { setPage(0); setRefText(e.target.value); }} />
        <button className={btn} onClick={() => void load()}><RefreshCw size={14} /> Reload</button>
      </div>

      {problem && <p role="alert" className={`text-[12px] ${tone.bad}`}>{problem}</p>}
      {rows === null && !problem && <p className={`text-[12px] ${tone.dim}`}><Loader2 size={12} className="inline animate-spin" /> Loading…</p>}
      {rows?.length === 0 && <p className={`text-[12px] ${tone.dim}`}>No calls match.</p>}

      {rows && rows.length > 0 && (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700 text-[12px]">
          {rows.map((u) => (
            <li key={u.id} className="py-1.5">
              <button type="button" className="w-full text-left flex flex-wrap gap-x-3 min-h-[44px] items-center"
                aria-expanded={open === u.id} onClick={() => setOpen(open === u.id ? null : u.id)}>
                <span className={tone.dim}>{new Date(u.created_at).toLocaleString()}</span>
                <span className="font-mono">{u.task}</span>
                {u.ok
                  ? <span className={tone.ok}>{u.model ?? u.provider}</span>
                  : <span className={tone.bad}>failed: {shortError(u.reason) ?? 'unknown'}</span>}
                {u.ok && <span>{u.cost_usd === null ? 'unpriced' : formatUsd(Number(u.cost_usd))}</span>}
                {u.latency_ms !== null && <span className={tone.dim}>{(u.latency_ms / 1000).toFixed(1)}s</span>}
                {u.ref && <span className={`${tone.dim} font-mono`}>{u.ref}</span>}
              </button>
              {open === u.id && (
                <div className="mt-1 ml-2 border-l-2 border-gray-200 dark:border-gray-700 pl-3 space-y-0.5">
                  {(u.attempts ?? []).length === 0 && <p className={tone.dim}>No attempts recorded.</p>}
                  {(u.attempts ?? []).map((a, i) => <p key={i} className={a.ok ? tone.ok : tone.dim}>{i + 1}. {attemptLine(a)}</p>)}
                  <p className={tone.dim}>
                    Tokens {u.input_tokens ?? '?'} in / {u.output_tokens ?? '?'} out · {u.user_id ? `for user ${u.user_id.slice(0, 8)}…` : 'no signed-in user'}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <button className={btn} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Newer</button>
        <button className={btn} disabled={!more} onClick={() => setPage((p) => p + 1)}>Older</button>
      </div>
    </div>
  );
}

/* ── Shell ───────────────────────────────────────────────────────────────── */

export default function AiOperationsPanel() {
  const [tab, setTab] = useState<Tab>('monitor');
  const tabs: Array<[Tab, string]> = [['monitor', 'Monitor'], ['jobs', 'Jobs'], ['history', 'History']];
  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <h3 className="text-sm font-bold text-gray-900 dark:text-white">AI operations</h3>
      <p className="text-[11px] text-gray-500 dark:text-gray-400">
        Spend against each task's budget, how providers are answering, background jobs, and every call.
      </p>
      <div role="tablist" aria-label="AI operations" className="mt-3 flex gap-2">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`${btn} ${tab === k ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900 border-transparent' : ''}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3" role="tabpanel">
        {tab === 'monitor' && <MonitorTab />}
        {tab === 'jobs' && <JobsTab />}
        {tab === 'history' && <HistoryTab />}
      </div>
    </div>
  );
}
