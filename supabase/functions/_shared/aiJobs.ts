// The AI job queue, for edge functions: put work on it, and the worker that
// drains it. Rules are in aiJobRules.ts (tested); the lease and claim are in
// SQL (ai_job_claim, migration 20261219180000).
//
//   const r = await enqueueTask(db, { task: "business.enrich", system, turns, userId, ref, idempotencyKey });
//
// pg_cron (tick_ai_jobs, every minute) wakes the ai-jobs function when a job
// is due. A job runs through runTask, so it has the task's route, budget and
// fallbacks, and it writes an ai_usage row with ref "job:<id>".

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { runTask } from "./nowopenAi.ts";
import type { AgentTurn } from "./llm.ts";
import { decide, type EnqueueInput, failureSummary, jobInsertRow, type JobRow, validateEnqueue } from "./aiJobRules.ts";

export type EnqueueResult = { ok: true; id: string; existing: boolean } | { ok: false; error: string };

export async function enqueueTask(
  db: SupabaseClient,
  input: EnqueueInput,
  createdBy: "server" | "admin" = "server",
): Promise<EnqueueResult> {
  const invalid = validateEnqueue(input);
  if (invalid) return { ok: false, error: invalid };

  const { data, error } = await db.from("ai_jobs").insert(jobInsertRow(input, createdBy)).select("id").single();
  if (!error && data) return { ok: true, id: data.id as string, existing: false };

  // Same task and idempotency key: hand back the job that already exists.
  if (error?.code === "23505" && input.idempotencyKey) {
    const { data: prior, error: pe } = await db.from("ai_jobs").select("id")
      .eq("task", input.task).eq("idempotency_key", input.idempotencyKey).maybeSingle();
    if (!pe && prior) return { ok: true, id: prior.id as string, existing: true };
  }
  return { ok: false, error: error?.message ?? "the job was not saved" };
}

export interface WorkSummary {
  claimed: number;
  succeeded: number;
  retrying: number;
  failed: number;
  stoppedForTime: boolean;
  errors: string[];
}

/**
 * Drain due jobs, one at a time, until none are left or the time budget is
 * spent. A job taken but not finished (the function was stopped) keeps its
 * lease; when the lease runs out, ai_job_claim hands it out again.
 */
export async function workQueue(db: SupabaseClient, budgetMs = 110_000, leaseSeconds = 240): Promise<WorkSummary> {
  const started = Date.now();
  const s: WorkSummary = { claimed: 0, succeeded: 0, retrying: 0, failed: 0, stoppedForTime: false, errors: [] };

  // Leave room for one job to finish inside the edge function's ~150 s limit.
  while (Date.now() - started < budgetMs) {
    const { data, error } = await db.rpc("ai_job_claim", { p_lease_seconds: leaseSeconds });
    if (error) { s.errors.push(`claim: ${error.message}`); break; }
    const job = ((data ?? []) as JobRow[])[0];
    if (!job) return s;
    s.claimed++;

    let outcome;
    try {
      outcome = await runTask(job.task, job.system, (job.turns ?? []) as AgentTurn[], {
        maxTokens: job.max_tokens ?? undefined,
        userId: job.user_id,
        ref: `job:${job.id}`,
      });
    } catch (e) {
      outcome = { ok: false as const, reason: "error", detail: String(e).slice(0, 300), attempts: [] };
    }

    const d = decide(outcome.ok ? { ok: true } : { ok: false, reason: outcome.reason, detail: failureSummary(outcome.attempts, outcome.detail) }, job.attempts, job.max_attempts);
    const now = new Date();
    const patch: Record<string, unknown> = { status: d.status, lease_until: null, updated_at: now.toISOString() };
    if (d.status === "succeeded" && outcome.ok) {
      Object.assign(patch, {
        result_text: outcome.text, error: null, provider: outcome.provider, model: outcome.model,
        cost_usd: "costUsd" in outcome ? outcome.costUsd : null, finished_at: now.toISOString(),
      });
      s.succeeded++;
    } else if (d.status === "queued") {
      Object.assign(patch, { error: d.error, run_after: new Date(now.getTime() + d.runAfterSeconds * 1000).toISOString() });
      s.retrying++;
    } else if (d.status === "failed") {
      Object.assign(patch, { error: d.error, finished_at: now.toISOString() });
      s.failed++;
    }

    // Only the worker holding the job writes its outcome; a cancelled job stays cancelled.
    const { error: ue } = await db.from("ai_jobs").update(patch).eq("id", job.id).eq("status", "running");
    if (ue) s.errors.push(`${job.id}: ${ue.message}`);
  }
  s.stoppedForTime = true;
  return s;
}
