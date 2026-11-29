/**
 * The health check behind GET /health, served from middleware.ts.
 *
 * WHY MIDDLEWARE AND NOT api/health.ts
 *
 * It was written as a serverless function first. The deploy was refused:
 * the Hobby plan allows 12 functions per deployment and api/ already had 12.
 * Edge middleware does not count against that limit, and it already runs
 * on Vercel, outside Supabase, which is the point: it answers when Supabase
 * does not.
 *
 * SAFE TO EXPOSE: states and timings only. It sends the public anon key
 * (already in every page's JavaScript) and returns no keys, URLs, error text
 * or row data. s-maxage=30 lets the CDN absorb a flood of probes.
 */

import { classifyProbe, overallStatus, httpStatusFor, type ProbeResult, type ServiceName } from './classify.js';

const TIMEOUT_MS = 5000;

export interface HealthEnv {
  supabaseUrl: string;
  anonKey: string;
  siteUrl: string;
}

async function probe(url: string, headers: Record<string, string> = {}): Promise<ProbeResult> {
  const started = Date.now();
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    await res.arrayBuffer().catch(() => undefined);
    return { state: classifyProbe(res.status), ms: Date.now() - started };
  } catch {
    return { state: 'down', ms: null };
  }
}

async function snapshotInfo(siteUrl: string): Promise<{ generated_at: string | null; count: number | null }> {
  try {
    const res = await fetch(`${siteUrl}/snapshot/meta.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || type.includes('text/html')) return { generated_at: null, count: null };
    const meta = (await res.json()) as { generated_at?: unknown; count?: unknown };
    return {
      generated_at: typeof meta.generated_at === 'string' ? meta.generated_at : null,
      count: typeof meta.count === 'number' ? meta.count : null,
    };
  } catch {
    return { generated_at: null, count: null };
  }
}

export async function healthResponse(env: HealthEnv): Promise<Response> {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=0, s-maxage=30',
  };
  const supabaseUrl = env.supabaseUrl.replace(/\/$/, '');
  if (!supabaseUrl || !env.anonKey) {
    return new Response(JSON.stringify({ status: 'MISCONFIGURED', checked_at: new Date().toISOString() }), { status: 503, headers });
  }

  const auth = { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}` };
  const [database, authCheck, storage, functions, snapshot] = await Promise.all([
    probe(`${supabaseUrl}/rest/v1/businesses?select=id&limit=1`, auth),
    probe(`${supabaseUrl}/auth/v1/health`, { apikey: env.anonKey }),
    // A missing object: a healthy Storage answers 400/404 with no file bytes.
    probe(`${supabaseUrl}/storage/v1/object/public/business-images/__health__`),
    // A missing function: the gateway answers 404 without running anything.
    probe(`${supabaseUrl}/functions/v1/__health__`, auth),
    snapshotInfo(env.siteUrl.replace(/\/$/, '')),
  ]);

  const checks: Record<ServiceName, ProbeResult> = { database, auth: authCheck, storage, functions };
  const status = overallStatus(checks);
  return new Response(
    JSON.stringify({ status, frontend: 'up', checks, snapshot, checked_at: new Date().toISOString() }),
    { status: httpStatusFor(status), headers },
  );
}
