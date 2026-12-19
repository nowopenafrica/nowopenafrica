import { describe, it, expect } from 'vitest';
import { formatUsd, summariseUsage, type UsageRow } from './aiUsage';

const row = (over: Partial<UsageRow>): UsageRow => ({
  created_at: '2026-12-19T10:00:00Z', task: 'business.describe', ok: true, reason: null,
  provider: 'anthropic', model: 'claude-haiku-5-5', input_tokens: 1000, output_tokens: 2000,
  cost_usd: '0.0011', latency_ms: 3000, ...over,
});

describe('summariseUsage', () => {
  it('totals per task and keeps unpriced successes out of the cost', () => {
    const [s] = summariseUsage([
      row({}),
      row({ cost_usd: null, provider: 'groq' }),
      row({ ok: false, cost_usd: null, input_tokens: null, output_tokens: null, latency_ms: 1000 }),
    ]);
    expect(s).toMatchObject({ calls: 3, ok: 2, costUsd: 0.0011, unpriced: 1, inputTokens: 2000, avgLatencyMs: 2333 });
  });

  it('orders busiest task first', () => {
    const out = summariseUsage([row({ task: 'search.intent' }), row({}), row({})]);
    expect(out.map((s) => s.task)).toEqual(['business.describe', 'search.intent']);
  });
});

describe('formatUsd', () => {
  it('shows small AI costs to four places', () => {
    expect(formatUsd(0.0014)).toBe('$0.0014');
    expect(formatUsd(0.00001)).toBe('<$0.0001');
    expect(formatUsd(2)).toBe('$2.00');
    expect(formatUsd(0)).toBe('$0');
  });
});
