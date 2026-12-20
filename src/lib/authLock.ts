import { navigatorLock, type LockFunc } from '@supabase/supabase-js';

/*
 * THE AUTH LOCK MAY NOT KEEP A PAGE WAITING.
 *
 * MEASURED ON PRODUCTION, 2026-12-19 (bundle index-N5UPIDoA): a signed-in
 * admin opening /admin/credits?tab=transfers or /wallet waited about 75 s
 * before the first data request left the browser. The header said "Sign In"
 * and the page said "Loading…" the whole time, although the session in
 * localStorage was valid and nowhere near expiry.
 *
 * supabase-js guards the stored session with ONE browser-wide Web Lock
 * (navigator.locks, name `lock:sb-<ref>-auth-token`), shared by every open
 * tab of the site. It asks for it with NO TIME LIMIT (acquireTimeout -1) at
 * start-up, in getSession(), and before every REST/RPC call, because each
 * request reads its access token through getSession(). So any other tab
 * holding the lock — a token refresh stuck on a slow connection, a hidden
 * tab whose work the browser has throttled to once a minute — holds up the
 * page in front of the user for as long as it likes. Nothing in our code
 * was slow; we were queueing behind somebody else's tab.
 *
 * The fix bounds the wait. We still take the cross-tab lock when it can be
 * had (it is what stops two tabs refreshing with the same refresh token at
 * once), but after `maxWaitMs` we stop queueing and run the operation
 * anyway. Inside this tab supabase-js keeps its own in-process queue
 * (`lockAcquired` / `pendingInLock`), so operations here are still
 * serialised; only the cross-tab exclusion is given up, and only while
 * another tab is sitting on the lock.
 *
 * Why that is safe: start-up only refreshes a token within 90 s of expiry,
 * and Supabase accepts a reused refresh token inside its reuse interval, so
 * the worst case is a duplicate refresh, not a sign-out. Weighed against a
 * page frozen for a minute or more, it is the right trade.
 *
 * After one timeout we skip the wait for `bypassMs`: a page load fires
 * dozens of getSession() calls, and making each one wait out the full
 * budget against a lock we already know is stuck would add the delay back.
 * During that window we still take the lock if it happens to be free
 * (ifAvailable), so normal exclusion returns as soon as the other tab lets go.
 */

export interface BoundedLockOptions {
  /** The real lock. Defaults to supabase's navigatorLock. */
  inner?: LockFunc;
  /** Longest we queue for the lock before running without it. */
  maxWaitMs?: number;
  /** After a timeout, how long to stop queueing (still taking a free lock). */
  bypassMs?: number;
  now?: () => number;
  onTimeout?: (name: string) => void;
}

export const AUTH_LOCK_MAX_WAIT_MS = 1500;
export const AUTH_LOCK_BYPASS_MS = 10_000;

function isAcquireTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ((error as { isAcquireTimeout?: boolean }).isAcquireTimeout === true) return true;
  // navigator.locks rejects with an AbortError when the signal fires first.
  return (error as { name?: string }).name === 'AbortError';
}

export function createBoundedLock(options: BoundedLockOptions = {}): LockFunc {
  const inner = options.inner ?? navigatorLock;
  const maxWaitMs = options.maxWaitMs ?? AUTH_LOCK_MAX_WAIT_MS;
  const bypassMs = options.bypassMs ?? AUTH_LOCK_BYPASS_MS;
  const now = options.now ?? Date.now;
  let bypassUntil = 0;

  return async <R>(name: string, acquireTimeout: number, fn: () => Promise<R>): Promise<R> => {
    // 0 means "only if free, else throw": supabase's auto-refresh tick relies
    // on that to skip a beat, so it passes through untouched.
    if (acquireTimeout === 0) return inner(name, 0, fn);

    const bypassing = now() < bypassUntil;
    const wait = bypassing
      ? 0
      : acquireTimeout > 0
        ? Math.min(acquireTimeout, maxWaitMs)
        : maxWaitMs;

    // Tells a timeout apart from an error thrown by fn itself, which must
    // propagate and must never cause fn to run a second time.
    let started = false;
    try {
      return await inner(name, wait, async () => {
        started = true;
        return fn();
      });
    } catch (error) {
      if (started || !isAcquireTimeout(error)) throw error;
      if (!bypassing) {
        bypassUntil = now() + bypassMs;
        options.onTimeout?.(name);
      }
      return fn();
    }
  };
}

export const authLock: LockFunc = createBoundedLock({
  onTimeout: (name) => {
    console.warn(
      `[auth] ${name} held by another tab for over ${AUTH_LOCK_MAX_WAIT_MS} ms; continuing without it`,
    );
  },
});
