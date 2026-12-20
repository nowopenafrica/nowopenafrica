import { allowedHosts, checkUrl, keyMatches, MAX_OUTPUT_SIDE } from './rules';

/**
 * bg-segment: background removal through Cloudflare Images.
 *
 *   POST /   header x-segment-key: <SEGMENT_KEY>   body {"url": "https://..."}
 *   200      image/png with a transparent background
 *   4xx/5xx  {"error": "...", "cfResized": "<cf-resized header>"}
 *
 * Called only by the remove-background Supabase edge function, never by a
 * browser (no CORS on purpose). Free plan: 5,000 unique transformations a
 * month; past that Cloudflare refuses (cf-resized err=9422) and bills nothing.
 */

interface Env {
  SEGMENT_KEY: string;
  ALLOWED_HOSTS?: string;
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
    if (!keyMatches(req.headers.get('x-segment-key'), env.SEGMENT_KEY)) return json({ error: 'forbidden' }, 403);

    let body: { url?: unknown };
    try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
    const checked = checkUrl(body.url, allowedHosts(env.ALLOWED_HOSTS));
    if (!checked.ok) return json({ error: checked.reason }, 400);

    const res = await fetch(checked.url, {
      cf: {
        image: {
          segment: 'foreground',
          format: 'png',
          fit: 'scale-down',
          width: MAX_OUTPUT_SIDE,
          height: MAX_OUTPUT_SIDE,
        },
      },
    } as RequestInit);

    const cfResized = res.headers.get('cf-resized') ?? '';
    const type = res.headers.get('content-type') ?? '';
    /* A failed transformation can still answer 200 with the ORIGINAL image:
     * only a PNG with no error in cf-resized is a cut-out. */
    if (!res.ok || !type.startsWith('image/png') || /err=/.test(cfResized)) {
      return json({ error: `transform failed (${res.status})`, cfResized }, res.ok ? 502 : res.status);
    }
    return new Response(res.body, {
      status: 200,
      headers: { 'content-type': 'image/png', 'cache-control': 'no-store', 'x-cf-resized': cfResized },
    });
  },
};
