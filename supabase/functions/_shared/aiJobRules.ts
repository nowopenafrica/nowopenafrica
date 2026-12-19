// Rules for the AI job queue (ai_jobs). Pure, so vitest proves them.
//
// The queue's mechanics live in SQL (ai_job_claim leases one job at a time;
// a job whose lease runs out is picked up again). What a worker does with an
// outcome is decided here.

import { TASK_PATTERN } from "./aiGateway.ts";

/** Columns a worker needs; select lists must name real columns. */
export const JOB_COLUMNS =
  "id, task, status, system, turns, max_tokens, attempts, max_attempts, user_id, ref, created_by";

export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface JobRow {
  id: string;
  task: string;
  status: JobStatus;
  system: string;
  turns: unknown;
  max_tokens: number | null;
  attempts: number;
  max_attempts: number;
  user_id: string | null;
  ref: string | null;
  created_by: "server" | "admin";
}

/** Wait before the next try: 1 minute, then 5, then 15, then 15. */
const BACKOFF_SECONDS = [60, 300, 900];
export function backoffSeconds(attemptsSoFar: number): number {
  const i = Math.max(0, attemptsSoFar - 1);
  return BACKOFF_SECONDS[Math.min(i, BACKOFF_SECONDS.length - 1)];
}

/**
 * Worth another go later? A busy or briefly broken provider is ("rate_limited",
 * "error"). A missing key, a task switched off or a refused key is not
 * ("no_provider", "auth"): trying again in a minute changes nothing and only
 * hides the real problem from the panel.
 */
export function isRetryable(reason: string): boolean {
  return reason === "rate_limited" || reason === "error";
}

export type JobDecision =
  | { status: "succeeded" }
  | { status: "queued"; runAfterSeconds: number; error: string }
  | { status: "failed"; error: string };

export function decide(
  outcome: { ok: true } | { ok: false; reason: string; detail?: string },
  attempts: number,
  maxAttempts: number,
): JobDecision {
  if (outcome.ok) return { status: "succeeded" };
  const error = [outcome.reason, outcome.detail].filter(Boolean).join(": ").slice(0, 500);
  if (isRetryable(outcome.reason) && attempts < maxAttempts) {
    return { status: "queued", runAfterSeconds: backoffSeconds(attempts), error };
  }
  return { status: "failed", error };
}

export interface EnqueueInput {
  task: string;
  system: string;
  turns: Array<{ role: "user" | "assistant"; content: string }>;
  maxTokens?: number;
  maxAttempts?: number;
  userId?: string | null;
  ref?: string | null;
  /** Same task + key twice = the first job, not a second one. */
  idempotencyKey?: string | null;
  runAfter?: string | null;
}

/** Everything the database would refuse, said in words before it gets there. */
export function validateEnqueue(input: EnqueueInput): string | null {
  if (!TASK_PATTERN.test(input.task ?? "")) return "task must look like department.verb_noun";
  if (typeof input.system !== "string" || !input.system.trim()) return "system prompt is empty";
  if (input.system.length > 200_000) return "system prompt is over 200,000 characters";
  if (!Array.isArray(input.turns) || input.turns.length === 0) return "at least one turn is needed";
  for (const t of input.turns) {
    if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.content !== "string") {
      return "each turn needs role user|assistant and text content";
    }
  }
  if (input.turns[input.turns.length - 1].role !== "user") return "the last turn must be the user's";
  if (JSON.stringify(input.turns).length > 300_000) return "turns are over 300,000 characters";
  if (input.maxTokens !== undefined && !(Number.isInteger(input.maxTokens) && input.maxTokens >= 16 && input.maxTokens <= 64_000)) {
    return "maxTokens must be a whole number from 16 to 64,000";
  }
  if (input.maxAttempts !== undefined && !(Number.isInteger(input.maxAttempts) && input.maxAttempts >= 1 && input.maxAttempts <= 10)) {
    return "maxAttempts must be 1 to 10";
  }
  if ((input.ref ?? "").length > 200 || (input.idempotencyKey ?? "").length > 200) return "ref and idempotencyKey are capped at 200 characters";
  return null;
}

/** The row to insert, in the table's own column names. */
export function jobInsertRow(input: EnqueueInput, createdBy: "server" | "admin") {
  return {
    task: input.task,
    system: input.system,
    turns: input.turns,
    max_tokens: input.maxTokens ?? null,
    max_attempts: input.maxAttempts ?? 3,
    user_id: input.userId ?? null,
    ref: input.ref ?? null,
    idempotency_key: input.idempotencyKey ?? null,
    run_after: input.runAfter ?? new Date().toISOString(),
    created_by: createdBy,
  };
}

/**
 * What every provider said, in one line: "claude-haiku-5-5: 400 credit balance
 * too low | openai/gpt-oss-120b: 429 Rate limit reached…". The gateway keeps
 * only the FIRST failure as its reason (llm.ts, on purpose), so on its own a
 * failed job would blame Anthropic's credit even when the free models were the
 * ones that ran out. Falls back to the gateway's detail when no attempt failed.
 */
export function failureSummary(attempts: unknown, fallback?: string): string | undefined {
  const parts: string[] = [];
  for (const a of Array.isArray(attempts) ? attempts : []) {
    if (!a || typeof a !== "object" || (a as { ok?: boolean }).ok) continue;
    const r = a as { model?: string; provider?: string; status?: number; detail?: string; skipped?: unknown };
    if (r.skipped !== undefined) continue;
    const who = r.model ?? r.provider ?? "provider";
    const raw = r.detail ?? "";
    let msg = raw;
    try {
      const j = JSON.parse(raw);
      msg = j?.error?.message ?? j?.message ?? raw;
    } catch {
      const m = raw.match(/"message"\s*:\s*"([^"]+)/);
      if (m) msg = m[1];
    }
    parts.push(`${who}: ${[r.status, String(msg).slice(0, 90)].filter(Boolean).join(" ")}`.trim());
  }
  return parts.length ? parts.join(" | ") : fallback;
}
