// GET /api/acquire/:source — one Vercel function for every acquisition source.
//
// WHY ONE FUNCTION
//
// The Hobby plan allows 12 serverless functions per deployment and the site
// had exactly 12 when the MCP endpoint (api/mcp.ts) was added. The four
// source handlers now live in api/_lib/acquire/ (a leading underscore keeps
// Vercel from deploying them as functions of their own) and this file routes
// to them. The URLs are unchanged: /api/acquire/wikidata, /google,
// /openstreetmap and /businesslist answer exactly as before.
//
// Relative imports carry .js (scripts/check-api-imports.mjs).

import wikidata from '../_lib/acquire/wikidata.js';
import google from '../_lib/acquire/google.js';
import openstreetmap from '../_lib/acquire/openstreetmap.js';
import businesslist from '../_lib/acquire/businesslist.js';

type Handler = typeof wikidata;
type Req = Parameters<Handler>[0];
type Res = Parameters<Handler>[1];

const SOURCES: Record<string, Handler> = {
  wikidata,
  google: google as unknown as Handler,
  openstreetmap: openstreetmap as unknown as Handler,
  businesslist: businesslist as unknown as Handler,
};

export default async function handler(req: Req, res: Res) {
  const raw = req.query.source;
  const source = (Array.isArray(raw) ? raw[0] : raw) ?? '';
  const target = Object.prototype.hasOwnProperty.call(SOURCES, source) ? SOURCES[source] : undefined;
  if (!target) {
    res.status(404).json({ error: `Unknown acquisition source "${source}".` });
    return;
  }
  return target(req, res);
}
