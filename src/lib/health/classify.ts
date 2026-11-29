/**
 * Turns raw probe results into the platform's health state.
 *
 * Pure, so probe.ts (served by middleware.ts) and its tests share one
 * definition. Imported with a .js extension (scripts/check-api-imports.mjs).
 *
 * WHY 402 IS ITS OWN STATE
 *
 * 2026-11-24 → 28: the project was restricted for egress and every service
 * answered 402 while pg_cron kept reporting success. "Down" sends someone to
 * look for a crash; "restricted" sends them to billing, which is the fix.
 */

export type ProbeState = 'up' | 'restricted' | 'down';

export interface ProbeResult {
  state: ProbeState;
  ms: number | null;
}

export type ServiceName = 'database' | 'auth' | 'storage' | 'functions';

export type OverallStatus =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'SUPABASE_RESTRICTED'
  | 'DATABASE_UNAVAILABLE'
  | 'AUTH_UNAVAILABLE'
  | 'STORAGE_UNAVAILABLE';

/** null status = the request itself failed (timeout, DNS, reset). */
export function classifyProbe(status: number | null): ProbeState {
  if (status === null) return 'down';
  if (status === 402) return 'restricted';
  if (status >= 500) return 'down';
  // 2xx, and the 4xx a healthy service gives a request it does not like
  // (a missing object, an unknown function). Either way, it answered.
  return 'up';
}

export function overallStatus(checks: Record<ServiceName, ProbeResult>): OverallStatus {
  const states = Object.values(checks).map((c) => c.state);
  if (states.every((s) => s === 'up')) return 'HEALTHY';
  if (states.some((s) => s === 'restricted')) return 'SUPABASE_RESTRICTED';
  if (checks.database.state !== 'up') return 'DATABASE_UNAVAILABLE';
  if (checks.auth.state !== 'up') return 'AUTH_UNAVAILABLE';
  if (checks.storage.state !== 'up') return 'STORAGE_UNAVAILABLE';
  return 'DEGRADED';
}

/** 200 only when everything answers, so a plain uptime monitor alerts on anything else. */
export function httpStatusFor(status: OverallStatus): number {
  return status === 'HEALTHY' ? 200 : 503;
}
