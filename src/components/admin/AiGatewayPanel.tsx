/**
 * NowOpen AI gateway: which text model serves each task, and what it costs.
 *
 * Phase 1 (2026-12-19). Edge functions name a task ("business.describe"); the
 * route here decides the models, in order, the token ceiling, how hard a Claude
 * model thinks, and a daily USD cap after which only free models run. Every call
 * lands in ai_usage, summarised below. Reads only on mount; nothing here calls
 * a model.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatUsd, summariseUsage, type UsageRow } from '../../lib/aiUsage';

interface TextModel {
  id: string;
  label: string;
  provider: string;
  input_usd_per_mtok: number | string | null;
  output_usd_per_mtok: number | string | null;
  enabled: boolean;
}

interface Route {
  task: string;
  department: string;
  description: string;
  models: string[];
  max_tokens: number;
  effort: 'low' | 'medium' | 'high' | null;
  daily_budget_usd: number | string | null;
  daily_call_cap: number | string | null;
  enabled: boolean;
}

const SLOTS = ['First choice', 'Fallback', 'Second fallback', 'Third fallback'];

const priceLabel = (m: TextModel) =>
  m.input_usd_per_mtok === null || m.output_usd_per_mtok === null
    ? 'price unknown'
    : Number(m.input_usd_per_mtok) === 0 && Number(m.output_usd_per_mtok) === 0
      ? 'free'
      : `$${Number(m.input_usd_per_mtok)} / $${Number(m.output_usd_per_mtok)} per M tokens`;

function RouteEditor({ route, models, onSaved }: { route: Route; models: TextModel[]; onSaved: (msg: string) => void }) {
  const [draft, setDraft] = useState<Route>(route);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setDraft(route), [route]);

  const setSlot = (i: number, id: string) => {
    const next = [...draft.models];
    next[i] = id;
    setDraft({ ...draft, models: next.filter(Boolean) });
  };

  const save = async () => {
    setBusy(true);
    setErr(null);
    const budget = draft.daily_budget_usd === '' || draft.daily_budget_usd === null ? null : Number(draft.daily_budget_usd);
    const capText = draft.daily_call_cap === null ? '' : String(draft.daily_call_cap).trim();
    const cap = capText === '' ? null : Number(capText);
    if (cap !== null && !(Number.isInteger(cap) && cap >= 0)) { setBusy(false); setErr('Daily call cap must be a whole number, or blank for no cap.'); return; }
    const { data: who, error: whoError } = await supabase.auth.getUser();
    if (whoError) { setBusy(false); setErr(`Could not confirm who is signed in: ${whoError.message}`); return; }
    const { error } = await supabase.from('ai_task_routes').update({
      models: [...new Set(draft.models.filter(Boolean))],
      max_tokens: draft.max_tokens,
      effort: draft.effort,
      daily_budget_usd: budget,
      daily_call_cap: cap,
      enabled: draft.enabled,
      updated_at: new Date().toISOString(),
      updated_by: who?.user?.id ?? null,
    }).eq('task', route.task);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onSaved(`${route.task} saved. Edge functions pick it up within a minute.`);
  };

  const field = 'rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-[12px] min-h-[44px]';

  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="font-mono text-[12px] font-semibold text-gray-900 dark:text-white">{route.task}</div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 max-w-prose">{route.description}</p>
        </div>
        <label className="inline-flex items-center gap-2 text-[12px] min-h-[44px]">
          <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
          On
        </label>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {SLOTS.map((label, i) => (
          <label key={label} className="flex flex-col gap-1 text-[11px] text-gray-600 dark:text-gray-300">
            {label}
            <select aria-label={`${route.task} ${label}`} className={field} value={draft.models[i] ?? ''} onChange={(e) => setSlot(i, e.target.value)}>
              <option value="">{i === 0 ? 'Choose a model' : 'None'}</option>
              {models.map((m) => (
                <option key={m.id} value={m.id} disabled={!m.enabled}>
                  {m.label} ({priceLabel(m)}){m.enabled ? '' : ' (off)'}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-[11px] text-gray-600 dark:text-gray-300">
          Daily budget, USD (blank = no cap)
          <input className={field} inputMode="decimal" value={draft.daily_budget_usd ?? ''}
            onChange={(e) => setDraft({ ...draft, daily_budget_usd: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-gray-600 dark:text-gray-300">
          Calls a day (blank = no cap)
          <input className={field} inputMode="numeric" value={draft.daily_call_cap ?? ''}
            onChange={(e) => setDraft({ ...draft, daily_call_cap: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-gray-600 dark:text-gray-300">
          Claude thinking effort
          <select className={field} value={draft.effort ?? ''}
            onChange={(e) => setDraft({ ...draft, effort: (e.target.value || null) as Route['effort'] })}>
            <option value="">Model default</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-gray-600 dark:text-gray-300">
          Token ceiling (when the function sets none)
          <input className={field} inputMode="numeric" value={draft.max_tokens}
            onChange={(e) => setDraft({ ...draft, max_tokens: Number(e.target.value) || 0 })} />
        </label>
      </div>
      <p className="mt-2 text-[11px] text-gray-500">
        When the day's spend reaches the budget, paid models are skipped and only free ones run. Once the task has made its calls for the day, further calls are refused without asking any model (the free models allow about 100 requests a day each, shared by every task). Both reset at midnight Lagos time.
      </p>
      {err && <p role="alert" className="mt-2 text-[12px] text-red-600 dark:text-red-400">{err}</p>}
      <button onClick={() => void save()} disabled={busy || !draft.models.length}
        className="mt-2 inline-flex items-center gap-2 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 px-4 text-[12px] font-semibold min-h-[44px] disabled:opacity-50">
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save route
      </button>
    </div>
  );
}

export default function AiGatewayPanel() {
  const [routes, setRoutes] = useState<Route[] | null>(null);
  const [models, setModels] = useState<TextModel[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setProblem(null);
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const [r, m, u] = await Promise.all([
      supabase.from('ai_task_routes').select('task, department, description, models, max_tokens, effort, daily_budget_usd, daily_call_cap, enabled').order('task'),
      supabase.from('ai_text_models').select('id, label, provider, input_usd_per_mtok, output_usd_per_mtok, enabled').order('provider').order('label'),
      supabase.from('ai_usage').select('created_at, task, ok, reason, provider, model, input_tokens, output_tokens, cost_usd, latency_ms')
        .gte('created_at', since).order('created_at', { ascending: false }).limit(1000),
    ]);
    const err = r.error ?? m.error ?? u.error;
    if (err) { setProblem(err.message); setRoutes(null); return; }
    setRoutes((r.data ?? []) as Route[]);
    setModels((m.data ?? []) as TextModel[]);
    setUsage((u.data ?? []) as UsageRow[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const summary = useMemo(() => summariseUsage(usage), [usage]);

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-bold text-gray-900 dark:text-white">NowOpen AI gateway</h3>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Which text model does each job, and what it cost over the last 7 days.
          </p>
        </div>
        <button onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-[12px] font-semibold min-h-[44px]">
          <RefreshCw size={14} /> Reload
        </button>
      </div>

      {problem && <p role="alert" className="mt-3 text-[12px] text-red-600 dark:text-red-400">{problem}</p>}
      {note && <p role="status" className="mt-3 text-[12px] text-gray-700 dark:text-gray-200">{note}</p>}
      {routes === null && !problem && <p className="mt-3 text-[12px] text-gray-500"><Loader2 size={12} className="inline animate-spin" /> Loading…</p>}
      {routes !== null && routes.length === 0 && (
        <p className="mt-3 text-[12px] text-gray-500">No task routes yet. Apply migration 20261219120000.</p>
      )}

      {routes && routes.length > 0 && (
        <div className="mt-3 space-y-3">
          {routes.map((r) => (
            <RouteEditor key={r.task} route={r} models={models} onSaved={(msg) => { setNote(msg); void load(); }} />
          ))}
        </div>
      )}

      {routes !== null && (
        <div className="mt-4">
          <h4 className="text-[12px] font-bold text-gray-900 dark:text-white">Last 7 days</h4>
          {summary.length === 0 ? (
            <p className="mt-1 text-[12px] text-gray-500">No AI calls have gone through the gateway yet.</p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-[12px] min-w-[620px]">
                <thead className="text-[10px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="py-2 pr-3">Task</th><th className="py-2 pr-3">Calls</th><th className="py-2 pr-3">Answered</th>
                    <th className="py-2 pr-3">Tokens in / out</th><th className="py-2 pr-3">Cost</th><th className="py-2">Avg time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {summary.map((s) => (
                    <tr key={s.task}>
                      <td className="py-2 pr-3 font-mono">{s.task}</td>
                      <td className="py-2 pr-3">{s.calls}</td>
                      <td className="py-2 pr-3">{s.ok}</td>
                      <td className="py-2 pr-3">{s.inputTokens.toLocaleString()} / {s.outputTokens.toLocaleString()}</td>
                      <td className="py-2 pr-3">
                        {formatUsd(s.costUsd)}{s.unpriced ? <span className="text-gray-500"> + {s.unpriced} unpriced</span> : null}
                      </td>
                      <td className="py-2">{s.avgLatencyMs === null ? '—' : `${(s.avgLatencyMs / 1000).toFixed(1)}s`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {usage.length > 0 && (
            <>
              <h4 className="mt-4 text-[12px] font-bold text-gray-900 dark:text-white">Latest calls</h4>
              <ul className="mt-1 divide-y divide-gray-100 dark:divide-gray-700 text-[12px]">
                {usage.slice(0, 15).map((u, i) => (
                  <li key={`${u.created_at}-${i}`} className="py-1.5 flex flex-wrap gap-x-3">
                    <span className="text-gray-500">{new Date(u.created_at).toLocaleString()}</span>
                    <span className="font-mono">{u.task}</span>
                    {u.ok
                      ? <span className="text-emerald-700 dark:text-emerald-400">{u.model ?? u.provider}</span>
                      : <span className="text-red-600 dark:text-red-400">failed: {u.reason ?? 'unknown'}</span>}
                    {u.ok && <span>{u.cost_usd === null ? 'unpriced' : formatUsd(Number(u.cost_usd))}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
