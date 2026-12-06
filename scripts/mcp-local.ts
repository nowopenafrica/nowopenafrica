// Local runner for the MCP endpoint (api/mcp.ts) without `vercel dev`.
//
//   npx vite-node scripts/mcp-local.ts        -> http://localhost:8787/mcp
//
// Reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from .env.local. The tools
// are read-only, but remember dev and prod share one database.

import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';

if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^(VITE_SUPABASE_URL|VITE_SUPABASE_ANON_KEY)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '');
  }
}

const api = await import('../api/mcp.ts');
const PORT = Number(process.env.PORT || 8787);

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
  });
  const method = (req.method ?? 'GET') as 'GET' | 'POST' | 'OPTIONS' | 'DELETE';
  const fn = api[method] as ((r: Request) => Promise<Response>) | undefined;
  const out = fn ? await fn(request) : new Response('Method not allowed', { status: 405 });
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(PORT, () => console.log(`MCP local: http://localhost:${PORT}/mcp`));
