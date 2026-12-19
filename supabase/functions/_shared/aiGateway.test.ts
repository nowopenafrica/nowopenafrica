import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { capReached, costUsd, isDailyCapRefusal, isFree, lagosDayStartIso, planRoute, sumSpend, type TextModelRow } from './aiGateway';
import { keyNameFor, runAgent } from './llm';

const haiku: TextModelRow = {
  id: 'anthropic/claude-haiku-5-5', provider: 'anthropic', model: 'claude-haiku-5-5', label: 'Haiku',
  input_usd_per_mtok: '0.1000', output_usd_per_mtok: '0.5000', enabled: true,
};
const groq: TextModelRow = {
  id: 'groq/openai/gpt-oss-120b', provider: 'groq', model: 'openai/gpt-oss-120b', label: 'Groq',
  input_usd_per_mtok: 0, output_usd_per_mtok: 0, enabled: true,
};
const unpriced: TextModelRow = { ...haiku, id: 'openai/x', provider: 'openai', model: 'x', input_usd_per_mtok: null };
const allKeys = () => true;

describe('costUsd', () => {
  it('prices input and output separately, per million tokens', () => {
    expect(costUsd(haiku, { inputTokens: 1500, outputTokens: 2500 })).toBe(0.0014);
  });
  it('is null, not zero, when tokens or price are unknown', () => {
    expect(costUsd(haiku, null)).toBeNull();
    expect(costUsd(unpriced, { inputTokens: 10, outputTokens: 10 })).toBeNull();
    expect(costUsd(null, { inputTokens: 10, outputTokens: 10 })).toBeNull();
  });
});

describe('isFree', () => {
  it('needs both prices known and zero', () => {
    expect(isFree(groq)).toBe(true);
    expect(isFree(haiku)).toBe(false);
    expect(isFree(unpriced)).toBe(false);
  });
});

describe('planRoute', () => {
  const route = { models: [haiku.id, groq.id], daily_budget_usd: '2.00' };

  it('keeps the route order', () => {
    expect(planRoute(route, [groq, haiku], allKeys, 0).models.map((m) => m.id)).toEqual([haiku.id, groq.id]);
  });

  it('drops models with no key, switched off, or missing from the catalogue', () => {
    const plan = planRoute(
      { models: ['nope/x', haiku.id, groq.id], daily_budget_usd: null },
      [{ ...groq, enabled: false }, haiku],
      (p) => p !== 'anthropic',
      0,
    );
    expect(plan.models).toEqual([]);
    expect(plan.skipped.map((s) => s.why)).toEqual(['unknown_model', 'no_key', 'disabled']);
  });

  it('runs only free models once the daily budget is spent', () => {
    const plan = planRoute(route, [haiku, groq], allKeys, 2);
    expect(plan.overBudget).toBe(true);
    expect(plan.models.map((m) => m.id)).toEqual([groq.id]);
    expect(plan.skipped).toEqual([{ id: haiku.id, why: 'over_budget' }]);
  });

  it('treats an unreadable spend (Infinity) as over budget, and no budget as never over', () => {
    expect(planRoute(route, [haiku, groq], allKeys, Infinity).overBudget).toBe(true);
    expect(planRoute({ ...route, daily_budget_usd: null }, [haiku, groq], allKeys, Infinity).overBudget).toBe(false);
  });

  it('never tries the same model twice', () => {
    expect(planRoute({ models: [groq.id, groq.id], daily_budget_usd: null }, [groq], allKeys, 0).models).toHaveLength(1);
  });
});

describe('sumSpend', () => {
  it('counts unpriced rows separately instead of as free', () => {
    expect(sumSpend([{ cost_usd: '0.5' }, { cost_usd: null }, { cost_usd: 0.25 }])).toEqual({ usd: 0.75, unpriced: 1 });
  });
});

describe('lagosDayStartIso', () => {
  it('resets at Lagos midnight (23:00 UTC), not UTC midnight', () => {
    expect(lagosDayStartIso(new Date('2026-12-19T23:30:00Z'))).toBe('2026-12-19T23:00:00.000Z');
    expect(lagosDayStartIso(new Date('2026-12-19T22:30:00Z'))).toBe('2026-12-18T23:00:00.000Z');
  });
});

// --- the llm.ts changes the gateway depends on -------------------------------

let env: Record<string, string> = {};
beforeEach(() => {
  env = {};
  (globalThis as any).Deno = { env: { get: (k: string) => env[k] } };
});
afterEach(() => {
  delete (globalThis as any).Deno;
  vi.unstubAllGlobals();
});

function stubFetch(responses: { status?: number; body: unknown }[]) {
  const sent: { url: string; headers: Record<string, string>; body: any }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const r = responses.shift()!;
    const status = r.status ?? 200;
    return {
      ok: status < 400, status, headers: { get: () => null },
      json: async () => r.body, text: async () => JSON.stringify(r.body),
    } as any;
  }));
  return sent;
}

describe('runAgent with a gateway route', () => {
  it('uses exactly the given providers, in order, and reports each attempt', async () => {
    env = { ANTHROPIC_API_KEY: 'a', GROQ_API_KEY: 'g' };
    const sent = stubFetch([
      { status: 400, body: { error: { message: 'credit balance is too low' } } },
      { body: { choices: [{ message: { content: 'hello' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } } },
    ]);
    const out = await runAgent('sys', [{ role: 'user', content: 'x' }], [], undefined, {
      providers: [
        { name: 'anthropic', model: 'claude-haiku-5-5', label: 'Haiku' },
        { name: 'groq', model: 'openai/gpt-oss-120b', label: 'Groq' },
      ],
    });
    expect(sent.map((s) => s.url)).toEqual([
      'https://api.anthropic.com/v1/messages',
      'https://api.groq.com/openai/v1/chat/completions',
    ]);
    expect(out.ok).toBe(true);
    expect(out.attempts.map((a) => [a.provider, a.ok, a.status])).toEqual([
      ['anthropic', false, 400],
      ['groq', true, undefined],
    ]);
  });

  it('gives a thinking Claude model room to think, sets effort, and never sends temperature', async () => {
    env = { ANTHROPIC_API_KEY: 'a' };
    const sent = stubFetch([{ body: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'ok' }] } }]);
    const out = await runAgent('sys', [{ role: 'user', content: 'x' }], [], undefined, {
      maxTokens: 1600, effort: 'low',
      providers: [{ name: 'anthropic', model: 'claude-haiku-5-5', label: 'Haiku' }],
    });
    expect(out.ok && out.text).toBe('ok');
    expect(sent[0].body.max_tokens).toBe(4096);
    expect(sent[0].body.output_config).toEqual({ effort: 'low' });
    expect(sent[0].body).not.toHaveProperty('temperature');
    // Haiku has no server-side refusal fallback.
    expect(sent[0].body).not.toHaveProperty('fallbacks');
  });

  it('turns on server-side refusal fallback for Opus 5.5', async () => {
    env = { ANTHROPIC_API_KEY: 'a' };
    const sent = stubFetch([{ body: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] } }]);
    await runAgent('sys', [{ role: 'user', content: 'x' }], [], undefined, {
      providers: [{ name: 'anthropic', model: 'claude-opus-5-5', label: 'Opus' }],
    });
    expect(sent[0].headers['anthropic-beta']).toBe('server-side-fallback-2026-07-01');
    expect(sent[0].body.fallbacks).toBe('default');
  });

  it('records a refusal and moves on instead of returning empty text', async () => {
    env = { ANTHROPIC_API_KEY: 'a', GROQ_API_KEY: 'g' };
    stubFetch([
      { body: { stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [] } },
      { body: { choices: [{ message: { content: 'fine' } }] } },
    ]);
    const out = await runAgent('sys', [{ role: 'user', content: 'x' }], [], undefined, {
      providers: [
        { name: 'anthropic', model: 'claude-opus-5-5', label: 'Opus' },
        { name: 'groq', model: 'openai/gpt-oss-120b', label: 'Groq' },
      ],
    });
    expect(out.ok).toBe(true);
    expect(out.attempts[0]).toMatchObject({ ok: false, detail: 'refusal (cyber)' });
  });

  it('an empty route means no provider, not the default order', async () => {
    env = { GROQ_API_KEY: 'g' };
    const out = await runAgent('sys', [{ role: 'user', content: 'x' }], [], undefined, { providers: [] });
    expect(out).toEqual({ ok: false, reason: 'no_provider', attempts: [] });
  });
});

describe('keyNameFor', () => {
  it('reads the OpenAI key for OpenAI (it used to read OpenRouter\'s)', () => {
    expect(keyNameFor('openai')).toBe('OPENAI_API_KEY');
    expect(keyNameFor('openrouter')).toBe('OPENROUTER_API_KEY');
  });
});

describe('daily call caps', () => {
  it('no cap never refuses; a cap refuses from the cap on', () => {
    expect(capReached(5000, null)).toBe(false);
    expect(capReached(5000, undefined)).toBe(false);
    expect(capReached(29, 30)).toBe(false);
    expect(capReached(30, 30)).toBe(true);
    expect(capReached(0, 0)).toBe(true);
  });
  it('recognises its own refusal, and nothing else', () => {
    expect(isDailyCapRefusal({ ok: false, detail: 'daily call cap reached (30 of 30 today)' })).toBe(true);
    expect(isDailyCapRefusal({ ok: false, detail: 'Rate limit reached for model' })).toBe(false);
    expect(isDailyCapRefusal({ ok: true, detail: 'daily call cap reached' })).toBe(false);
  });
});
