import { describe, it, expect, afterEach, vi } from 'vitest';
import { CHAT_RETRY, PATIENT_RETRY, postWithRetry } from './llm';

// Busy free tiers answer 429. The chat waits once, briefly; the Spotlight
// writer waits longer and tries twice (MEASURED 2026-11-22: Groq asked for
// 10-30s, so a 4s cap turned every busy minute into "AI writing failed").

const res = (status: number, retryAfter?: string) =>
  new Response(status === 200 ? '{}' : 'busy', { status, headers: retryAfter ? { 'retry-after': retryAfter } : {} });

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('postWithRetry', () => {
  it('returns at once when the provider is not busy', async () => {
    const f = vi.fn().mockResolvedValue(res(200));
    vi.stubGlobal('fetch', f);
    expect((await postWithRetry('https://x', {}, 'test')).status).toBe(200);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('tries as many times as the policy allows, then gives the last answer', async () => {
    const f = vi.fn().mockResolvedValueOnce(res(429)).mockResolvedValueOnce(res(429)).mockResolvedValueOnce(res(200));
    vi.stubGlobal('fetch', f);
    const out = await postWithRetry('https://x', {}, 'test', { retries: 2, maxWaitMs: 1 });
    expect(out.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('stops after the allowed retries and reports the 429', async () => {
    const f = vi.fn().mockImplementation(async () => res(429));
    vi.stubGlobal('fetch', f);
    const out = await postWithRetry('https://x', {}, 'test', { retries: 1, maxWaitMs: 1 });
    expect(out.status).toBe(429);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('waits what the provider asks, capped by the policy', async () => {
    vi.useFakeTimers();
    const f = vi.fn().mockResolvedValueOnce(res(429, '20')).mockResolvedValueOnce(res(200));
    vi.stubGlobal('fetch', f);
    const p = postWithRetry('https://x', {}, 'test', PATIENT_RETRY);
    await vi.advanceTimersByTimeAsync(19_000);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_500);
    expect((await p).status).toBe(200);
  });

  it('keeps the chat fast: one retry, at most 4 seconds', () => {
    expect(CHAT_RETRY).toEqual({ retries: 1, maxWaitMs: 4000 });
    expect(PATIENT_RETRY.retries).toBeGreaterThan(CHAT_RETRY.retries);
  });
});
