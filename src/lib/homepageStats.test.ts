import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { flushSlideStats, recordSlideClick, recordSlideView, resetSlideStatsForTest } from './homepageStats';

describe('homepage slide stats', () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: 1, error: null }); resetSlideStatsForTest(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('batches views and sends each slide once per page', async () => {
    recordSlideView('a'); recordSlideView('b'); recordSlideView('a');
    expect(rpc).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(8000);
    expect(rpc).toHaveBeenCalledTimes(1);
    const [fn, args] = rpc.mock.calls[0];
    expect(fn).toBe('homepage_record_stats');
    expect(args.p_events).toEqual([{ id: 'a', kind: 'view' }, { id: 'b', kind: 'view' }]);
    expect(typeof args.p_visitor).toBe('string');
  });

  it('sends a click at once, with its view first', async () => {
    recordSlideClick('c');
    await vi.runAllTimersAsync();
    expect(rpc.mock.calls[0][1].p_events).toEqual([{ id: 'c', kind: 'view' }, { id: 'c', kind: 'click' }]);
  });

  it('keeps the same visitor token across calls', async () => {
    recordSlideClick('d'); await vi.runAllTimersAsync();
    recordSlideClick('e'); await vi.runAllTimersAsync();
    expect(rpc.mock.calls[0][1].p_visitor).toBe(rpc.mock.calls[1][1].p_visitor);
  });

  it('never throws when sending fails', async () => {
    rpc.mockRejectedValue(new Error('offline'));
    recordSlideView('f');
    await expect(flushSlideStats()).resolves.toBeUndefined();
  });

  it('splits more than 20 events into batches', async () => {
    for (let n = 0; n < 25; n += 1) recordSlideView(`s${n}`);
    await vi.runAllTimersAsync();
    expect(rpc.mock.calls.map((c) => c[1].p_events.length)).toEqual([20, 5]);
  });
});
