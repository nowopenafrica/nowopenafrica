// Client-side summaries of ai_usage rows for the admin AI gateway panel.
// Unknown cost stays unknown: a row with cost_usd NULL is counted as
// "unpriced", never added as zero.

export interface UsageRow {
  created_at: string;
  task: string;
  ok: boolean;
  reason: string | null;
  provider: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | string | null;
  latency_ms: number | null;
}

export interface TaskSummary {
  task: string;
  calls: number;
  ok: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  unpriced: number;
  avgLatencyMs: number | null;
}

export function summariseUsage(rows: UsageRow[]): TaskSummary[] {
  const by = new Map<string, TaskSummary & { latSum: number; latN: number }>();
  for (const r of rows) {
    const s = by.get(r.task) ?? {
      task: r.task, calls: 0, ok: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, unpriced: 0,
      avgLatencyMs: null, latSum: 0, latN: 0,
    };
    s.calls++;
    if (r.ok) s.ok++;
    s.inputTokens += r.input_tokens ?? 0;
    s.outputTokens += r.output_tokens ?? 0;
    const c = r.cost_usd === null || r.cost_usd === '' ? null : Number(r.cost_usd);
    if (r.ok) {
      if (c === null || !Number.isFinite(c)) s.unpriced++;
      else s.costUsd += c;
    }
    if (typeof r.latency_ms === 'number') { s.latSum += r.latency_ms; s.latN++; }
    by.set(r.task, s);
  }
  return [...by.values()]
    .map(({ latSum, latN, ...s }) => ({
      ...s,
      costUsd: Math.round(s.costUsd * 1_000_000) / 1_000_000,
      avgLatencyMs: latN ? Math.round(latSum / latN) : null,
    }))
    .sort((a, b) => b.calls - a.calls);
}

/** "$0.0014", "$1.20", "<$0.0001". Small AI costs need more than two decimals. */
export function formatUsd(v: number): string {
  if (v === 0) return '$0';
  if (v < 0.0001) return '<$0.0001';
  if (v < 1) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}
