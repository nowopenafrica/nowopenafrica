import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { backoffSeconds, decide, failureSummary, isRetryable, jobInsertRow, validateEnqueue, JOB_COLUMNS, type EnqueueInput } from './aiJobRules';

const ok: EnqueueInput = { task: 'search.assistant', system: 'Be brief.', turns: [{ role: 'user', content: 'Hello' }] };

describe('backoff', () => {
  it('waits 1, 5, then 15 minutes and stays at 15', () => {
    expect([1, 2, 3, 4, 9].map(backoffSeconds)).toEqual([60, 300, 900, 900, 900]);
    expect(backoffSeconds(0)).toBe(60);
  });
});

describe('retry decisions', () => {
  it('retries only a busy or briefly broken provider', () => {
    expect(isRetryable('rate_limited')).toBe(true);
    expect(isRetryable('error')).toBe(true);
    expect(isRetryable('no_provider')).toBe(false);
    expect(isRetryable('auth')).toBe(false);
  });
  it('a success is final', () => {
    expect(decide({ ok: true }, 1, 3)).toEqual({ status: 'succeeded' });
  });
  it('a rate limit with tries left goes back in the queue with a delay', () => {
    expect(decide({ ok: false, reason: 'rate_limited', detail: '429' }, 1, 3))
      .toEqual({ status: 'queued', runAfterSeconds: 60, error: 'rate_limited: 429' });
  });
  it('the last try fails for good', () => {
    expect(decide({ ok: false, reason: 'rate_limited' }, 3, 3)).toEqual({ status: 'failed', error: 'rate_limited' });
  });
  it('a missing key fails at once, without burning retries', () => {
    expect(decide({ ok: false, reason: 'no_provider' }, 1, 3).status).toBe('failed');
  });
  it('keeps the error short', () => {
    const d = decide({ ok: false, reason: 'error', detail: 'x'.repeat(2000) }, 3, 3);
    expect(d.status === 'failed' && d.error.length).toBe(500);
  });
});

describe('validateEnqueue', () => {
  it('accepts a normal job', () => expect(validateEnqueue(ok)).toBeNull());
  it('refuses a badly named task', () => expect(validateEnqueue({ ...ok, task: 'Search' })).toMatch(/task/));
  it('refuses an empty system prompt', () => expect(validateEnqueue({ ...ok, system: ' ' })).toMatch(/system/));
  it('needs a turn, and the last one must be the user\'s', () => {
    expect(validateEnqueue({ ...ok, turns: [] })).toMatch(/turn/);
    expect(validateEnqueue({ ...ok, turns: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] })).toMatch(/last turn/);
  });
  it('refuses a strange role', () => {
    expect(validateEnqueue({ ...ok, turns: [{ role: 'system' as 'user', content: 'a' }] })).toMatch(/role/);
  });
  it('bounds tokens and attempts', () => {
    expect(validateEnqueue({ ...ok, maxTokens: 8 })).toMatch(/maxTokens/);
    expect(validateEnqueue({ ...ok, maxTokens: 1.5 })).toMatch(/maxTokens/);
    expect(validateEnqueue({ ...ok, maxAttempts: 0 })).toMatch(/maxAttempts/);
    expect(validateEnqueue({ ...ok, maxAttempts: 11 })).toMatch(/maxAttempts/);
  });
  it('caps ref and idempotency key', () => {
    expect(validateEnqueue({ ...ok, ref: 'r'.repeat(201) })).toMatch(/200/);
  });
});

describe('jobInsertRow', () => {
  it('uses the table\'s column names and defaults', () => {
    const row = jobInsertRow(ok, 'admin');
    expect(row).toMatchObject({ task: 'search.assistant', max_tokens: null, max_attempts: 3, user_id: null, ref: null, idempotency_key: null, created_by: 'admin' });
    expect(Date.parse(row.run_after)).not.toBeNaN();
  });
});

describe('migration agrees with the code', () => {
  const sql = readFileSync('supabase/migrations/20261219180000_nowopen_ai_jobs.sql', 'utf8');
  it('every column the worker selects exists', () => {
    for (const c of JOB_COLUMNS.split(',').map((s) => s.trim())) expect(sql).toMatch(new RegExp(`\\b${c}\\b`));
  });
  it('claims with SKIP LOCKED and takes back jobs whose lease ran out', () => {
    expect(sql).toMatch(/for update skip locked/i);
    expect(sql).toMatch(/lease_until\s*<\s*now\(\)/i);
  });
  it('only the service role may claim jobs', () => {
    expect(sql).toMatch(/revoke all on function public\.ai_job_claim[^;]*from public/i);
    expect(sql).toMatch(/grant execute on function public\.ai_job_claim[^;]*to service_role/i);
  });
  it('the monitor checks is_admin', () => {
    expect(sql).toMatch(/ai_monitor[\s\S]*is_admin\(\)/i);
  });
});

describe('failureSummary', () => {
  it('names every provider that failed, not only the first', () => {
    const s = failureSummary([
      { provider: 'anthropic', model: 'claude-haiku-5-5', ok: false, status: 400, detail: '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}' },
      { skipped: { id: 'x', why: 'over_budget' } },
      { provider: 'groq', model: 'openai/gpt-oss-120b', ok: false, status: 429, detail: '{"error":{"message":"Rate limit reached for model"' },
    ], 'first only');
    expect(s).toBe('claude-haiku-5-5: 400 Your credit balance is too low | openai/gpt-oss-120b: 429 Rate limit reached for model');
  });
  it('uses the gateway detail when there were no attempts', () => {
    expect(failureSummary([], 'task switched off')).toBe('task switched off');
    expect(failureSummary(undefined, undefined)).toBeUndefined();
  });
});
