import { describe, expect, it, vi } from 'vitest';
import { loopTime, withRetry } from './motionCardClock';

describe('motion card previews', () => {
  it('loops inside the template length, in seconds', () => {
    expect(loopTime(0, 10)).toBe(0);
    expect(loopTime(2500, 10)).toBe(2.5);
    expect(loopTime(12_000, 10)).toBe(2);
    expect(loopTime(-1000, 10)).toBe(9);
    expect(loopTime(5000, 0)).toBe(0);
  });

  it('retries a failed load, then gives the result', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('kit');
    await expect(withRetry(load, 3, 1)).resolves.toBe('kit');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('gives up after its tries, with the last error', async () => {
    const load = vi.fn().mockRejectedValue(new Error('gone'));
    await expect(withRetry(load, 2, 1)).rejects.toThrow('gone');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
