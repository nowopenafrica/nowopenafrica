import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClient, type LockFunc } from '@supabase/supabase-js';
import { createBoundedLock } from './authLock';
import { supabaseAuthOptions } from './supabaseAuthOptions';

/*
 * Reproduces the production stall of 2026-12-19: another tab holds the
 * cross-tab auth lock, and this tab — with a valid session in storage — must
 * still have that session within about 2 seconds.
 */

const STORAGE_KEY = 'sb-test-auth-token';

/** A navigator.locks where another tab holds every lock and never lets go. */
function lockManagerHeldByAnotherTab() {
  return {
    request: (
      _name: string,
      options: { ifAvailable?: boolean; signal?: AbortSignal },
      callback: (lock: null | { name: string }) => Promise<unknown>,
    ) => {
      if (options.ifAvailable) return callback(null);
      return new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () =>
          reject(new DOMException('The request was aborted.', 'AbortError')),
        );
      });
    },
    query: async () => ({ held: [], pending: [] }),
  };
}

function storedSession() {
  const nowS = Math.floor(Date.now() / 1000);
  return {
    access_token: 'header.payload.signature',
    refresh_token: 'refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: nowS + 3600,
    user: {
      id: '00000000-0000-0000-0000-000000000001',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'admin@example.com',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

function memoryStorage(initial: Record<string, string>) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const originalLocks = Object.getOwnPropertyDescriptor(globalThis.navigator, 'locks');

afterEach(() => {
  if (originalLocks) Object.defineProperty(globalThis.navigator, 'locks', originalLocks);
  else delete (globalThis.navigator as { locks?: unknown }).locks;
  vi.restoreAllMocks();
});

describe('auth start-up while another tab holds the auth lock', () => {
  it('has the stored session within 2 s using the production auth settings', async () => {
    Object.defineProperty(globalThis.navigator, 'locks', {
      value: lockManagerHeldByAnotherTab(),
      configurable: true,
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 500 }));

    const client = createClient('https://example.supabase.co', 'anon-key', {
      auth: {
        ...supabaseAuthOptions,
        storageKey: STORAGE_KEY,
        storage: memoryStorage({ [STORAGE_KEY]: JSON.stringify(storedSession()) }),
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: { fetch: fetchSpy },
    });

    const started = Date.now();
    const result = await Promise.race([
      client.auth.getSession().then((r) => r.data.session),
      new Promise<'stalled'>((resolve) => setTimeout(() => resolve('stalled'), 3000)),
    ]);
    const elapsed = Date.now() - started;

    expect(result).not.toBe('stalled');
    expect(result && result !== 'stalled' ? result.user.id : null).toBe(
      '00000000-0000-0000-0000-000000000001',
    );
    expect(elapsed).toBeLessThan(2500);
    // A valid session needs no network round trip to be ready.
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('createBoundedLock', () => {
  const neverGrants: LockFunc = (_name, acquireTimeout) =>
    new Promise((_resolve, reject) => {
      if (acquireTimeout > 0) {
        setTimeout(() => reject(Object.assign(new Error('timeout'), { isAcquireTimeout: true })), acquireTimeout);
      }
      if (acquireTimeout === 0) reject(Object.assign(new Error('busy'), { isAcquireTimeout: true }));
    });

  it('runs under the real lock when it is free', async () => {
    const calls: Array<[string, number]> = [];
    const inner: LockFunc = async (name, wait, fn) => {
      calls.push([name, wait]);
      return fn();
    };
    const lock = createBoundedLock({ inner, maxWaitMs: 50 });
    await expect(lock('l', -1, async () => 'ok')).resolves.toBe('ok');
    expect(calls).toEqual([['l', 50]]);
  });

  it('stops queueing after maxWaitMs and runs the operation once', async () => {
    const onTimeout = vi.fn();
    const lock = createBoundedLock({ inner: neverGrants, maxWaitMs: 30, onTimeout });
    const fn = vi.fn(async () => 'ran');
    await expect(lock('l', -1, fn)).resolves.toBe('ran');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(onTimeout).toHaveBeenCalledWith('l');
  });

  it('skips the wait for later calls once the lock is known to be stuck', async () => {
    let t = 1000;
    const waits: number[] = [];
    const inner: LockFunc = (name, wait, fn) => {
      waits.push(wait);
      return neverGrants(name, wait, fn);
    };
    const lock = createBoundedLock({ inner, maxWaitMs: 30, bypassMs: 10_000, now: () => t });
    await lock('l', -1, async () => 1);
    await lock('l', -1, async () => 2);
    // Second call only tried "if available" (0), so it did not wait again.
    expect(waits).toEqual([30, 0]);
    t += 10_001;
    await lock('l', -1, async () => 3);
    expect(waits).toEqual([30, 0, 30]);
  });

  it('leaves "only if free" (0) requests to fail as before', async () => {
    const lock = createBoundedLock({ inner: neverGrants, maxWaitMs: 30 });
    const fn = vi.fn(async () => 'x');
    await expect(lock('l', 0, fn)).rejects.toMatchObject({ isAcquireTimeout: true });
    expect(fn).not.toHaveBeenCalled();
  });

  it('propagates an error from the operation and never re-runs it', async () => {
    const inner: LockFunc = async (_n, _t, fn) => fn();
    const lock = createBoundedLock({ inner, maxWaitMs: 30 });
    const fn = vi.fn(async () => {
      throw Object.assign(new Error('inner op failed'), { name: 'AbortError' });
    });
    await expect(lock('l', -1, fn)).rejects.toThrow('inner op failed');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
