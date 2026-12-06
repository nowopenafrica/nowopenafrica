// /mcp (rewritten to /api/mcp) â€” NowOpen AI Connect, the remote MCP server.
//
// Streamable HTTP, stateless. createMcpHandler serves the 2026-07-28 protocol
// revision and, for 2025-era clients, a stateless fallback from the same
// server factory, so both generations of client see the same tools.
//
// Public; no tool changes anything (see src/lib/mcp/server.ts). Reads use the
// ANON key, like api/discovery.ts and the sitemap: RLS decides what is public.
// The service-role key is never read in this file.
//
// Web-standard handlers (export GET/POST/...) are supported by Vercel's Node
// runtime; the request is a standard Request and we return a Response.
//
// Relative imports carry .js (scripts/check-api-imports.mjs).

import { createMcpHandler } from '@modelcontextprotocol/server';
import { buildNowOpenServer } from '../src/lib/mcp/server.js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

/** 64 KiB is far above any real tool call and far below anything abusive. */
const MAX_BODY = 64 * 1024;

const handler = createMcpHandler(
  () =>
    buildNowOpenServer({ supabaseUrl: SUPABASE_URL, anonKey: SUPABASE_ANON }, (e) => {
      // One structured line per tool call for Vercel logs. No query text, no IP.
      console.log(JSON.stringify({ mcp: e.tool, ok: e.ok, ms: e.ms, results: e.results, error: e.error }));
    }),
  {
    legacy: 'stateless',
    // auto: one JSON body unless a tool emits progress first (none do today).
    responseMode: 'auto',
    maxRequestBodySize: MAX_BODY,
    onerror: (err) => console.error(JSON.stringify({ mcp: 'transport', error: err.message })),
  },
);

// ---------------------------------------------------------------------------
// Rate limit: per warm instance, per client IP. A soft brake on scraping, not
// a guarantee (instances do not share memory). 60 requests a minute is plenty
// for an assistant answering a person; CGNAT means one IP is many people, so
// the limit is generous on purpose.
// ---------------------------------------------------------------------------

const WINDOW_MS = 60_000;
const PER_WINDOW = 60;
const hits = new Map<string, { start: number; n: number }>();

export function rateLimited(ip: string, now = Date.now()): boolean {
  const h = hits.get(ip);
  if (!h || now - h.start >= WINDOW_MS) {
    hits.set(ip, { start: now, n: 1 });
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (now - v.start >= WINDOW_MS) hits.delete(k);
    }
    return false;
  }
  h.n += 1;
  return h.n > PER_WINDOW;
}

const clientIp = (req: Request) =>
  (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';

const CORS: Record<string, string> = {
  // Browser-based MCP clients and inspectors call from their own origin. No
  // cookies are read or set, and phase 1 has no credentials, so * is safe.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Max-Age': '86400',
};

function withHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

const json = (status: number, body: unknown) =>
  withHeaders(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

export async function POST(request: Request): Promise<Response> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY) return json(413, { error: 'Request too large' });
  if (rateLimited(clientIp(request))) {
    const res = json(429, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many requests. Please slow down.' } });
    res.headers.set('Retry-After', '60');
    return res;
  }
  try {
    return withHeaders(await handler.fetch(request));
  } catch (err) {
    console.error(JSON.stringify({ mcp: 'handler', error: (err as Error).message }));
    return json(500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } });
  }
}

/**
 * A GET asking for an event stream is a 2025-era session operation; the
 * stateless server answers 405 through the SDK. Any other GET (a person or a
 * link checker opening the URL) gets a short description instead of an error.
 */
export async function GET(request: Request): Promise<Response> {
  if ((request.headers.get('accept') ?? '').includes('text/event-stream')) {
    return withHeaders(await handler.fetch(request));
  }
  return json(200, {
    name: 'NowOpen Africa MCP server',
    description: 'Model Context Protocol endpoint for NowOpen Africa business, advertising and creative-service discovery. Public; tools change nothing, and enquiries are prepared as links the person sends themselves.',
    transport: 'streamable-http',
    endpoint: 'https://www.nowopenafrica.com/mcp',
    docs: 'https://www.nowopenafrica.com/ai-connect',
    tools: [
      'search_businesses', 'get_business_profile', 'get_business_categories',
      'search_creative_services', 'search_advertising_placements', 'get_advertising_placement',
    ],
  });
}

export async function OPTIONS(): Promise<Response> {
  return withHeaders(new Response(null, { status: 204 }));
}

export async function DELETE(request: Request): Promise<Response> {
  return withHeaders(await handler.fetch(request));
}
