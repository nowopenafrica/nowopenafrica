/**
 * Is the backend (Supabase) answering? Learned passively from the responses
 * the app already receives, so detecting an outage costs no extra request.
 *
 * WHY PASSIVE
 *
 * 2026-11-28: the project was restricted for egress. A probe on every visit
 * adds a request to every visit, which is the wrong reflex when the outage
 * was caused by request volume. The supabase client's own fetch is observed
 * instead (see supabase.ts).
 *
 * WHAT COUNTS
 *
 * - 402 is definitive: Supabase returns it only when the project is
 *   restricted. One response is enough.
 * - 502/503/504/52x are gateway failures. One can be a blip, so it takes two
 *   within OUTAGE_WINDOW_MS.
 * - A network error counts the same way, but only while the browser reports
 *   itself online. Offline is the visitor's connection, not our outage, and
 *   LoadFailure already gives offline advice.
 * - A 500 is NOT counted: one broken RPC is a bug, not an outage.
 * - Any other answer from REST or Auth clears limited mode: the service is
 *   back, whatever that particular request's status meant.
 */

export type BackendSignal = 'restricted' | 'gateway' | 'network' | 'ok' | 'ignore';

export interface ServiceStatus {
  mode: 'normal' | 'limited';
  reason: 'restricted' | 'unreachable' | null;
  since: number | null;
}

export const OUTAGE_WINDOW_MS = 60_000;

export function classifyBackendResponse(status: number): BackendSignal {
  if (status === 402) return 'restricted';
  if (status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 530)) return 'gateway';
  if (status >= 500) return 'ignore';
  return 'ok';
}

/** Only the services the public pages depend on. Functions fail on their own. */
export function isTrackedBackendUrl(url: string): boolean {
  return /\/(rest|auth)\/v1\//.test(url);
}

type Listener = (status: ServiceStatus) => void;

let state: ServiceStatus = { mode: 'normal', reason: null, since: null };
let lastSoftFailure = 0;
const listeners = new Set<Listener>();

function set(next: ServiceStatus): void {
  if (next.mode === state.mode && next.reason === state.reason) return;
  state = next;
  for (const listener of listeners) listener(state);
}

export function recordBackendSignal(signal: BackendSignal, now = Date.now()): void {
  if (signal === 'ignore') return;
  if (signal === 'ok') {
    lastSoftFailure = 0;
    set({ mode: 'normal', reason: null, since: null });
    return;
  }
  if (signal === 'restricted') {
    set({ mode: 'limited', reason: 'restricted', since: state.since ?? now });
    return;
  }
  if (signal === 'network' && typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (lastSoftFailure && now - lastSoftFailure <= OUTAGE_WINDOW_MS) {
    set({ mode: 'limited', reason: state.reason ?? 'unreachable', since: state.since ?? now });
  }
  lastSoftFailure = now;
}

export function getServiceStatus(): ServiceStatus {
  return state;
}

export function subscribeServiceStatus(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Wraps fetch so every Supabase response is observed. Behaviour is unchanged. */
export function observingFetch(inner?: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const tracked = isTrackedBackendUrl(url);
    try {
      // Resolved per call, so a test that stubs globalThis.fetch is honoured.
      const response = await (inner ?? globalThis.fetch)(input, init);
      if (tracked) recordBackendSignal(classifyBackendResponse(response.status));
      return response;
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === 'AbortError';
      if (tracked && !aborted) recordBackendSignal('network');
      throw error;
    }
  };
}

export function resetServiceStatusForTests(): void {
  state = { mode: 'normal', reason: null, since: null };
  lastSoftFailure = 0;
  listeners.clear();
}
