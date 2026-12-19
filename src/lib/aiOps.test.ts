import { describe, it, expect } from 'vitest';
import { ageLabel, attemptLine, budgetLabel, budgetState, parseMonitor, providerHealth, shortError } from './aiOps';

describe('parseMonitor', () => {
  it('turns numeric strings into numbers and keeps unknowns null', () => {
    const m = parseMonitor({
      days: 7,
      tasks: [{ task: 'search.assistant', enabled: true, daily_budget_usd: null, spend_today_usd: '0.0123', calls_today: '4', avg_latency_ms: null, daily_call_cap: '30', refused_today: '2' }],
      providers: [{ provider: 'groq', model: 'openai/gpt-oss-20b', tries: '3', ok: '2', rate_limited: 1 }],
      daily: [{ day: '2026-12-19', calls: '5', ok: 5, spend_usd: '0' }],
      jobs: { queued: '1', stuck: 0 },
    })!;
    expect(m.tasks[0]).toMatchObject({ daily_call_cap: 30, refused_today: 2, spend_today_usd: 0.0123, calls_today: 4, daily_budget_usd: null, avg_latency_ms: null, enabled: true });
    expect(m.providers[0]).toMatchObject({ tries: 3, ok: 2, rate_limited: 1 });
    expect(m.daily[0].calls).toBe(5);
    expect(m.jobs).toMatchObject({ queued: 1, running: 0, stuck: 0 });
  });
  it('a task with no route reads as enabled: null', () => {
    expect(parseMonitor({ tasks: [{ task: 'x.y' }] })!.tasks[0].enabled).toBeNull();
  });
  it('rejects nothing', () => expect(parseMonitor(null)).toBeNull());
});

describe('budget', () => {
  it('no cap is not 0%', () => {
    expect(budgetState(5, null)).toBe('none');
    expect(budgetLabel(5, null)).toBe('no cap');
  });
  it('near from 80%, spent at the cap', () => {
    expect(budgetState(0.79, 1)).toBe('ok');
    expect(budgetState(0.8, 1)).toBe('near');
    expect(budgetState(1, 1)).toBe('spent');
    expect(budgetState(0, 0)).toBe('spent');
    expect(budgetLabel(1.5, 1)).toBe('cap reached (100%): free models only');
    expect(budgetLabel(0.25, 1)).toBe('25% of cap');
  });
});

describe('providerHealth', () => {
  it('idle, down, degraded, healthy', () => {
    expect(providerHealth({ tries: 0, ok: 0 })).toBe('idle');
    expect(providerHealth({ tries: 4, ok: 0 })).toBe('down');
    expect(providerHealth({ tries: 10, ok: 7 })).toBe('degraded');
    expect(providerHealth({ tries: 10, ok: 8 })).toBe('healthy');
  });
});

describe('shortError', () => {
  it('reads the provider\'s own message', () => {
    expect(shortError('{"error":{"message":"Your credit balance is too low"}}')).toBe('Your credit balance is too low');
    expect(shortError('429 {"error":{"message":"Rate limit reached for model"')).toBe('Rate limit reached for model');
    expect(shortError(null)).toBeNull();
    expect(shortError('x'.repeat(400))!.length).toBe(160);
  });
});

describe('ageLabel', () => {
  const now = Date.parse('2026-12-19T12:00:00Z');
  it('minutes, hours, days', () => {
    expect(ageLabel('2026-12-19T11:57:00Z', now)).toBe('3 min');
    expect(ageLabel('2026-12-19T10:00:00Z', now)).toBe('2 h');
    expect(ageLabel('2026-12-15T12:00:00Z', now)).toBe('4 days');
    expect(ageLabel(null, now)).toBeNull();
    expect(ageLabel('not a date', now)).toBeNull();
  });
});

describe('attemptLine', () => {
  it('describes answers, failures and skips', () => {
    expect(attemptLine({ provider: 'groq', model: 'openai/gpt-oss-20b', ok: true, ms: 1234 })).toBe('groq openai/gpt-oss-20b · answered in 1.2s');
    expect(attemptLine({ provider: 'groq', model: 'openai/gpt-oss-120b', ok: false, status: 429, detail: '{"error":{"message":"Rate limit"}}' }))
      .toBe('groq openai/gpt-oss-120b · 429 · Rate limit');
    expect(attemptLine({ skipped: { id: 'anthropic/claude-sonnet', why: 'over_budget' } })).toBe('skipped anthropic/claude-sonnet: over budget');
    expect(attemptLine({ skipped: 'no key' })).toBe('skipped: no key');
  });
});
