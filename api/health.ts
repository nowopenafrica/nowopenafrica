// GET /api/health — is NowOpen working, from outside Supabase?
//
// Runs on Vercel, so it answers even when Supabase does not, and an uptime
// monitor pointed here sees the outage the moment it starts. Before this,
// the 2026-11-24 egress restriction was found by hand days later.
//
// 200 = every service answered. 503 = anything else, with the reason in the
// body. Plain monitors alert on the status; the body says what to fix.
//
// SAFE TO EXPOSE: it reports states and timings only. It sends the public
// anon key (already in every page's JavaScript) and returns no keys, URLs,
// error text or row data. s-maxage=30 lets the CDN absorb a flood of probes
// so this endpoint cannot itself become an egress problem.

import { classifyProbe, overallStatus, httpStatusFor, type ProbeResult, type ServiceName } from '../src/lib/health/classify.js';

const SITE_URL = (process.env.APP_BASE_URL || 'https://www.nowopenafrica.com').replace(/\/$/, '');
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
const TIMEOUT_MS = 5000;

interface VercelRequest { method?: string }
interface VercelResponse {
  status: (code: number) => VercelResponse;
  setHeader: (name: string, value: string) => void;
  send: (body: string) => void;
}

async function probe(url: string, headers: Record<string, string> = {}): Promise<ProbeResult & { status: number | null }> {
  const started = Date.now();
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    // Drain so the connection is released; the body is never returned.
    await res.arrayBuffer().catch(() => undefined);
    return { state: classifyProbe(res.status), ms: Date.now() - started, status: res.status };
  } catch {
    return { state: 'down', ms: null, status: null };
  }
}

async function snapshotInfo(): Promise<{ generated_at: string | null; count: number | null }> {
  try {
    const res = await fetch(`${SITE_URL}/snapshot/meta.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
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

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30');

  if (!SUPABASE_URL || !SUPABASE_ANON) {
    res.status(503).send(JSON.stringify({ status: 'MISCONFIGURED', checked_at: new Date().toISOString() }));
    return;
  }

  const auth = { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}` };
  const [database, authCheck, storage, functions, snapshot] = await Promise.all([
    probe(`${SUPABASE_URL}/rest/v1/businesses?select=id&limit=1`, auth),
    probe(`${SUPABASE_URL}/auth/v1/health`, { apikey: SUPABASE_ANON }),
    // A missing object: a healthy Storage answers 400/404 with no file bytes.
    probe(`${SUPABASE_URL}/storage/v1/object/public/business-images/__health__`),
    // A missing function: the gateway answers 404 without running anything.
    probe(`${SUPABASE_URL}/functions/v1/__health__`, auth),
    snapshotInfo(),
  ]);

  const checks: Record<ServiceName, ProbeResult> = {
    database: { state: database.state, ms: database.ms },
    auth: { state: authCheck.state, ms: authCheck.ms },
    storage: { state: storage.state, ms: storage.ms },
    functions: { state: functions.state, ms: functions.ms },
  };
  const status = overallStatus(checks);

  res.status(httpStatusFor(status)).send(
    JSON.stringify({
      status,
      frontend: 'up',
      checks,
      snapshot,
      checked_at: new Date().toISOString(),
    }),
  );
}
