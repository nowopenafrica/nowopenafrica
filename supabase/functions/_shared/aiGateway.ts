// Pure rules for the NowOpen AI gateway (migration 20261219120000). No I/O and
// no remote imports, so routing, budgets and cost are unit-tested in vitest.
// The I/O half (database reads, the usage write) is nowopenAi.ts.

export type TextProvider = "anthropic" | "groq" | "openrouter" | "openai" | "zen";

export interface TextModelRow {
  id: string;
  provider: TextProvider;
  model: string;
  label: string;
  input_usd_per_mtok: number | string | null;
  output_usd_per_mtok: number | string | null;
  enabled: boolean;
}

export interface TaskRouteRow {
  task: string;
  department: string;
  models: string[];
  max_tokens: number;
  effort: "low" | "medium" | "high" | null;
  daily_budget_usd: number | string | null;
  /** Most calls the task may make in a Lagos day; null = no cap. */
  daily_call_cap?: number | null;
  enabled: boolean;
}

export const TEXT_MODEL_COLUMNS = "id, provider, model, label, input_usd_per_mtok, output_usd_per_mtok, enabled";
export const ROUTE_COLUMNS = "task, department, models, max_tokens, effort, daily_budget_usd, daily_call_cap, enabled";

/** Task names are "department.verb_noun", the same rule the table's CHECK enforces. */
export const TASK_PATTERN = /^[a-z]+\.[a-z_]+$/;

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** True only when BOTH prices are known and zero. An unknown price is not free. */
export function isFree(m: TextModelRow): boolean {
  return num(m.input_usd_per_mtok) === 0 && num(m.output_usd_per_mtok) === 0;
}

/**
 * Cost of a call in USD, or null when it cannot be known (tokens unreported or
 * price missing). Null must stay null: summing it as zero would make an
 * unpriced model look free on the spend dashboard and slip past the cap.
 */
export function costUsd(
  m: Pick<TextModelRow, "input_usd_per_mtok" | "output_usd_per_mtok"> | null,
  usage: { inputTokens: number; outputTokens: number } | null,
): number | null {
  if (!m || !usage) return null;
  const pin = num(m.input_usd_per_mtok);
  const pout = num(m.output_usd_per_mtok);
  if (pin === null || pout === null) return null;
  const usd = (usage.inputTokens * pin + usage.outputTokens * pout) / 1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

export interface PlannedModel {
  id: string;
  provider: TextProvider;
  model: string;
  label: string;
}

export interface RoutePlan {
  models: PlannedModel[];
  /** Why each route model was left out, for the usage row and the admin panel. */
  skipped: { id: string; why: "unknown_model" | "disabled" | "no_key" | "over_budget" }[];
  overBudget: boolean;
}

/**
 * Turn a route into the ordered list of models to try.
 *
 * A model is left out when it is not in ai_text_models, is switched off, has no
 * key in this deployment, or costs money while the task's daily budget is spent.
 * Order is the route's order: the admin decides preference, not this function.
 */
export function planRoute(
  route: Pick<TaskRouteRow, "models" | "daily_budget_usd">,
  catalogue: TextModelRow[],
  hasKey: (provider: TextProvider) => boolean,
  spentTodayUsd: number,
): RoutePlan {
  const byId = new Map(catalogue.map((m) => [m.id, m]));
  const budget = num(route.daily_budget_usd);
  const overBudget = budget !== null && spentTodayUsd >= budget;
  const plan: RoutePlan = { models: [], skipped: [], overBudget };
  const seen = new Set<string>();

  for (const id of route.models) {
    if (seen.has(id)) continue;
    seen.add(id);
    const m = byId.get(id);
    if (!m) { plan.skipped.push({ id, why: "unknown_model" }); continue; }
    if (!m.enabled) { plan.skipped.push({ id, why: "disabled" }); continue; }
    if (!hasKey(m.provider)) { plan.skipped.push({ id, why: "no_key" }); continue; }
    if (overBudget && !isFree(m)) { plan.skipped.push({ id, why: "over_budget" }); continue; }
    plan.models.push({ id: m.id, provider: m.provider, model: m.model, label: m.label });
  }
  return plan;
}

/**
 * Midnight today in Lagos (UTC+1, no daylight saving), as an ISO instant.
 * Budgets reset on the Lagos day, never the UTC day (see the local-day rule).
 */
export function lagosDayStartIso(now: Date = new Date()): string {
  const LAGOS_OFFSET_MS = 60 * 60 * 1000;
  const local = new Date(now.getTime() + LAGOS_OFFSET_MS);
  const midnightLocalAsUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(midnightLocalAsUtc - LAGOS_OFFSET_MS).toISOString();
}

/** Sum of known costs. Rows with a NULL cost are counted separately, never as zero. */
export function sumSpend(rows: { cost_usd: number | string | null }[]): { usd: number; unpriced: number } {
  let usd = 0;
  let unpriced = 0;
  for (const r of rows) {
    const c = num(r.cost_usd);
    if (c === null) unpriced++;
    else usd += c;
  }
  return { usd: Math.round(usd * 1_000_000) / 1_000_000, unpriced };
}

/**
 * Daily call caps (2026-12-19). The free models allow about 100 requests a day
 * each, shared by every task; a cap keeps automated sweeps from using all of it
 * before people get an answer. A refused call reaches no provider.
 */
export const DAILY_CAP_DETAIL = "daily call cap reached";

export function capReached(callsToday: number, cap: number | null | undefined): boolean {
  if (cap === null || cap === undefined) return false;
  return cap <= 0 || callsToday >= cap;
}

/** True for the gateway's own cap refusal: waiting a minute will not help. */
export function isDailyCapRefusal(out: { ok: boolean; detail?: string }): boolean {
  return !out.ok && typeof out.detail === "string" && out.detail.startsWith(DAILY_CAP_DETAIL);
}
