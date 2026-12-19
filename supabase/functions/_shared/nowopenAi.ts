// NowOpen AI gateway: the one way an edge function asks a text model for work.
//
// Callers name a TASK ("business.describe"), never a model. The gateway reads
// that task's route (ai_task_routes), drops models that are switched off, have
// no key or would break the task's daily budget, runs the rest in order through
// llm.ts, and writes one ai_usage row with tokens, cost, latency and every
// provider it tried.
//
// A task with no route row (or a database that cannot be read) still works: it
// falls back to llm.ts's built-in order, exactly as before the gateway. The
// gateway must never be the reason an AI feature stops answering.
//
// Pure rules live in aiGateway.ts and are unit-tested there.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  type AgentOutcome,
  type AgentTurn,
  type ProviderConfig,
  type RetryPolicy,
  type ToolDef,
  hasKey,
  resolveProviders,
  runAgent,
} from "./llm.ts";
import {
  capReached,
  costUsd,
  DAILY_CAP_DETAIL,
  lagosDayStartIso,
  planRoute,
  ROUTE_COLUMNS,
  sumSpend,
  TASK_PATTERN,
  TEXT_MODEL_COLUMNS,
  type TaskRouteRow,
  type TextModelRow,
} from "./aiGateway.ts";

let admin: SupabaseClient | null = null;
function adminClient(): SupabaseClient | null {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  admin ??= createClient(url, key, { auth: { persistSession: false } });
  return admin;
}

// Routes and prices change rarely; a minute's cache spares two reads per call.
const CACHE_MS = 60_000;
/** PostgREST's per-request row cap on this project. */
const SPEND_ROWS = 1000;
let cache: { at: number; routes: Map<string, TaskRouteRow>; models: TextModelRow[] } | null = null;

async function loadConfig(db: SupabaseClient) {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  const [routes, models] = await Promise.all([
    db.from("ai_task_routes").select(ROUTE_COLUMNS),
    db.from("ai_text_models").select(TEXT_MODEL_COLUMNS),
  ]);
  if (routes.error || models.error) {
    console.error("nowopenAi: config unreadable:", routes.error?.message ?? models.error?.message);
    return null;
  }
  cache = {
    at: Date.now(),
    routes: new Map((routes.data as TaskRouteRow[]).map((r) => [r.task, r])),
    models: models.data as TextModelRow[],
  };
  return cache;
}

/**
 * Calls this task made today that reached a provider (cap refusals do not
 * count). Unreadable = null, and the cap is not applied: a cap guards the free
 * quota, not money, and must not be the reason a feature stops answering when
 * the ledger has a hiccup. Money is still guarded by the budget.
 */
async function callsToday(db: SupabaseClient, task: string): Promise<number | null> {
  const { count, error } = await db
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("task", task)
    .gte("created_at", lagosDayStartIso())
    .or(`ok.eq.true,reason.not.ilike.*${DAILY_CAP_DETAIL}*`);
  if (error) {
    console.error("nowopenAi: call count unreadable:", error.message);
    return null;
  }
  return count ?? 0;
}

async function spentToday(db: SupabaseClient, task: string): Promise<number> {
  const { data, error } = await db
    .from("ai_usage")
    .select("cost_usd")
    .eq("task", task)
    .gte("created_at", lagosDayStartIso())
    .not("cost_usd", "is", null)
    .limit(SPEND_ROWS);
  if (error) {
    // Unknown spend must not read as zero spend: treat the budget as reached so
    // only free models run until the ledger can be read again.
    console.error("nowopenAi: spend unreadable:", error.message);
    return Number.POSITIVE_INFINITY;
  }
  // PostgREST returns at most 1000 rows. A full page means the day's spend may
  // be larger than what was read, so it is treated as unknown (= cap reached)
  // rather than undercounted. That caps a task at 1000 paid calls a Lagos day.
  if ((data?.length ?? 0) >= SPEND_ROWS) return Number.POSITIVE_INFINITY;
  return sumSpend(data ?? []).usd;
}

export interface TaskOptions {
  tools?: ToolDef[];
  runTool?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  /**
   * The caller knows how long its answer is (24 tokens for a category, 3,500
   * for an extraction), so its ceiling wins. The route's max_tokens applies
   * only when the caller sets none.
   */
  maxTokens?: number;
  /**
   * A model someone picked by hand (the Command Centre's model picker, an
   * enrichment job's payload). When set, the route is bypassed and llm.ts's
   * own handling of that id applies, exactly as before the gateway.
   */
  model?: string;
  retry?: RetryPolicy;
  /** Who the work was for, when known. Stored on the usage row. */
  userId?: string | null;
  /** Caller's reference (a request id, a business id) for reconciliation. */
  ref?: string | null;
}

export type TaskOutcome = AgentOutcome & { task: string; costUsd: number | null; routed: boolean };

/**
 * Has this task reached its daily call cap? For background workers that
 * should wait for tomorrow BEFORE doing the work a call would need (fetching a
 * vendor's page, say), rather than doing it and being refused. Unknown (no
 * route, no cap, unreadable ledger) = false, as in runTask itself.
 */
export async function taskAtDailyCap(task: string): Promise<boolean> {
  const db = adminClient();
  const config = db ? await loadConfig(db) : null;
  const cap = config?.routes.get(task)?.daily_call_cap ?? null;
  if (!db || cap === null) return false;
  const n = await callsToday(db, task);
  return n !== null && capReached(n, cap);
}

/** Run one unit of AI work for a named task. Never throws. */
export async function runTask(
  task: string,
  system: string,
  turns: AgentTurn[],
  opts: TaskOptions = {},
): Promise<TaskOutcome> {
  if (!TASK_PATTERN.test(task)) throw new Error(`nowopenAi: bad task name "${task}"`);
  const started = Date.now();
  const db = adminClient();
  const config = db ? await loadConfig(db) : null;
  const route = config?.routes.get(task);

  let providers: ProviderConfig[] | undefined;
  let maxTokens = opts.maxTokens;
  let effort: TaskRouteRow["effort"] = null;
  let skipped: unknown[] = [];

  if (route && config && db && !opts.model) {
    if (!route.enabled) {
      const out: TaskOutcome = {
        ok: false, reason: "no_provider", detail: "task switched off", attempts: [],
        task, costUsd: null, routed: true,
      };
      await record(db, task, out, Date.now() - started, opts, [{ why: "task_disabled" }]);
      return out;
    }
    const cap = route.daily_call_cap ?? null;
    if (cap !== null) {
      const n = await callsToday(db, task);
      if (n !== null && capReached(n, cap)) {
        const out: TaskOutcome = {
          ok: false, reason: "rate_limited", detail: `${DAILY_CAP_DETAIL} (${n} of ${cap} today)`, attempts: [],
          task, costUsd: null, routed: true,
        };
        await record(db, task, out, Date.now() - started, opts, [{ why: "daily_call_cap" }]);
        return out;
      }
    }
    const spent = route.daily_budget_usd === null ? 0 : await spentToday(db, task);
    const plan = planRoute(route, config.models, (p) => hasKey(p), spent);
    skipped = plan.skipped;
    providers = plan.models.map((m) => ({ name: m.provider, model: m.model, label: m.label }));
    maxTokens = opts.maxTokens ?? route.max_tokens;
    effort = route.effort;
  }

  const outcome = await runAgent(system, turns, opts.tools ?? [], opts.runTool, {
    maxTokens,
    model: opts.model,
    retry: opts.retry,
    providers,
    effort: effort ?? undefined,
  });

  let cost: number | null = null;
  if (outcome.ok && config) {
    const row = config.models.find((m) => m.provider === outcome.provider && m.model === outcome.model) ?? null;
    cost = costUsd(row, outcome.usage);
  }

  const result: TaskOutcome = { ...outcome, task, costUsd: cost, routed: !!providers };
  if (db) await record(db, task, result, Date.now() - started, opts, skipped);
  return result;
}

async function record(
  db: SupabaseClient,
  task: string,
  out: TaskOutcome,
  latencyMs: number,
  opts: TaskOptions,
  skipped: unknown[],
) {
  const attempts = [...out.attempts, ...skipped.map((s) => ({ skipped: s }))];
  const row = out.ok
    ? {
      task, ok: true, provider: out.provider, model: out.model,
      input_tokens: out.usage?.inputTokens ?? null,
      output_tokens: out.usage?.outputTokens ?? null,
      calls: out.usage?.calls ?? null,
      cost_usd: out.costUsd,
    }
    : { task, ok: false, reason: [out.reason, out.detail].filter(Boolean).join(": ").slice(0, 300) };
  const { error } = await db.from("ai_usage").insert({
    ...row,
    latency_ms: latencyMs,
    user_id: opts.userId ?? null,
    ref: opts.ref ?? null,
    attempts,
  });
  // A ledger hiccup must not take away an answer already produced.
  if (error) console.error("nowopenAi: usage not recorded:", error.message);
}

/** For health endpoints: the built-in order a task without a route would use. */
export function defaultOrder(): ProviderConfig[] {
  return resolveProviders();
}

/**
 * runAgent's exact signature, bound to a task. Moving a feature onto the
 * gateway is then a one-line change at its call site:
 *
 *   runAgent(system, turns, tools, runTool, { maxTokens })
 *   taskAgent("media.translate_caption")(system, turns, tools, runTool, { maxTokens })
 */
export function taskAgent(task: string, extra: Pick<TaskOptions, "userId" | "ref"> = {}) {
  return (
    system: string,
    turns: AgentTurn[],
    tools: ToolDef[] = [],
    runTool?: TaskOptions["runTool"],
    opts: Pick<TaskOptions, "maxTokens" | "model" | "retry"> = {},
  ): Promise<TaskOutcome> => runTask(task, system, turns, { ...opts, ...extra, tools, runTool });
}
