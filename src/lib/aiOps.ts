// Readings for the AI operations panel (Phase 2: monitoring, jobs, history).
// The numbers come from public.ai_monitor (admin only) and the ai_jobs /
// ai_usage tables; this file only turns them into states people can act on.
// Unknown stays unknown: no budget is "no cap", never "0% used".

export interface MonitorTask {
  task: string;
  department: string | null;
  enabled: boolean | null;
  daily_budget_usd: number | null;
  daily_call_cap: number | null;
  spend_today_usd: number;
  calls_today: number;
  failures_today: number;
  /** Calls the daily cap turned away; no provider was asked. */
  refused_today: number;
  calls: number;
  ok: number;
  spend_usd: number;
  unpriced_ok: number;
  avg_latency_ms: number | null;
  last_failure_at: string | null;
  last_failure_reason: string | null;
}

export interface MonitorProvider {
  provider: string;
  model: string | null;
  tries: number;
  ok: number;
  rate_limited: number;
  last_ok_at: string | null;
  last_error: string | null;
}

export interface MonitorJobs {
  queued: number;
  running: number;
  failed_24h: number;
  succeeded_24h: number;
  oldest_queued_at: string | null;
  stuck: number;
}

export interface Monitor {
  generated_at: string;
  day_start: string;
  days: number;
  tasks: MonitorTask[];
  providers: MonitorProvider[];
  daily: Array<{ day: string; calls: number; ok: number; spend_usd: number }>;
  jobs: MonitorJobs;
}

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v ?? 0)) || 0;
const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null;

/** Postgres numeric can arrive as a string; make every count a number. */
export function parseMonitor(raw: unknown): Monitor | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const tasks = Array.isArray(r.tasks) ? r.tasks : [];
  const providers = Array.isArray(r.providers) ? r.providers : [];
  const daily = Array.isArray(r.daily) ? r.daily : [];
  const j = (r.jobs ?? {}) as Record<string, unknown>;
  return {
    generated_at: String(r.generated_at ?? ''),
    day_start: String(r.day_start ?? ''),
    days: num(r.days) || 7,
    tasks: tasks.map((t: Record<string, unknown>) => ({
      task: String(t.task),
      department: (t.department as string) ?? null,
      enabled: typeof t.enabled === 'boolean' ? t.enabled : null,
      daily_budget_usd: numOrNull(t.daily_budget_usd),
      daily_call_cap: numOrNull(t.daily_call_cap),
      spend_today_usd: num(t.spend_today_usd),
      calls_today: num(t.calls_today),
      failures_today: num(t.failures_today),
      refused_today: num(t.refused_today),
      calls: num(t.calls),
      ok: num(t.ok),
      spend_usd: num(t.spend_usd),
      unpriced_ok: num(t.unpriced_ok),
      avg_latency_ms: numOrNull(t.avg_latency_ms),
      last_failure_at: (t.last_failure_at as string) ?? null,
      last_failure_reason: (t.last_failure_reason as string) ?? null,
    })),
    providers: providers.map((p: Record<string, unknown>) => ({
      provider: String(p.provider),
      model: (p.model as string) ?? null,
      tries: num(p.tries),
      ok: num(p.ok),
      rate_limited: num(p.rate_limited),
      last_ok_at: (p.last_ok_at as string) ?? null,
      last_error: (p.last_error as string) ?? null,
    })),
    daily: daily.map((d: Record<string, unknown>) => ({
      day: String(d.day), calls: num(d.calls), ok: num(d.ok), spend_usd: num(d.spend_usd),
    })),
    jobs: {
      queued: num(j.queued), running: num(j.running), failed_24h: num(j.failed_24h),
      succeeded_24h: num(j.succeeded_24h), oldest_queued_at: (j.oldest_queued_at as string) ?? null, stuck: num(j.stuck),
    },
  };
}

export type BudgetState = 'none' | 'ok' | 'near' | 'spent';

/** "near" from 80% of the cap; "spent" once paid models are being skipped. */
export function budgetState(spend: number, budget: number | null): BudgetState {
  if (budget === null) return 'none';
  if (budget <= 0 || spend >= budget) return 'spent';
  return spend >= budget * 0.8 ? 'near' : 'ok';
}

export function budgetLabel(spend: number, budget: number | null): string {
  const s = budgetState(spend, budget);
  if (s === 'none') return 'no cap';
  const pct = budget && budget > 0 ? Math.min(100, Math.round((spend / budget) * 100)) : 100;
  return s === 'spent' ? `cap reached (${pct}%): free models only` : `${pct}% of cap`;
}

export type Health = 'healthy' | 'degraded' | 'down' | 'idle';

/**
 * A provider/model over the last 24 hours. "down" means it was tried and never
 * answered; "degraded" means fewer than 80% of tries answered.
 */
export function providerHealth(p: Pick<MonitorProvider, 'tries' | 'ok'>): Health {
  if (p.tries === 0) return 'idle';
  if (p.ok === 0) return 'down';
  return p.ok / p.tries < 0.8 ? 'degraded' : 'healthy';
}

/** The provider's own error, cut down to what a person can read. */
export function shortError(detail: string | null): string | null {
  if (!detail) return null;
  try {
    const j = JSON.parse(detail);
    const m = j?.error?.message ?? j?.message;
    if (typeof m === 'string') return m.slice(0, 160);
  } catch { /* not JSON */ }
  const m = detail.match(/"message"\s*:\s*"([^"]+)/);
  return (m ? m[1] : detail).slice(0, 160);
}

/** "3 min", "2 h", "4 days". */
export function ageLabel(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null;
  const ms = now - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return null;
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} days`;
}

export interface Attempt {
  provider?: string;
  model?: string;
  ok?: boolean;
  ms?: number;
  status?: number;
  detail?: string;
  skipped?: { id?: string; why?: string } | string;
}

/** One line per attempt for the history drawer: "groq gpt-oss-120b · 429 · Rate limit reached…". */
export function attemptLine(a: Attempt): string {
  if (a.skipped !== undefined) {
    const s = a.skipped as { id?: string; why?: string } | string;
    return typeof s === 'string' ? `skipped: ${s}` : `skipped ${s.id ?? ''}${s.why ? `: ${s.why.replace(/_/g, ' ')}` : ''}`.trim();
  }
  const who = [a.provider, a.model].filter(Boolean).join(' ');
  if (a.ok) return `${who} · answered${typeof a.ms === 'number' ? ` in ${(a.ms / 1000).toFixed(1)}s` : ''}`;
  const why = shortError(a.detail ?? null);
  return [who, a.status ? String(a.status) : null, why].filter(Boolean).join(' · ');
}
