import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { resolveImageProvider, generateImage, parseModelRef, healthFromOutcome, probeImageProvider } from './imagegen';

// Runs under Vitest with Deno.env and fetch stubbed, same as llm.test.ts.
// The two provider shapes are completely different — Hugging Face returns image
// bytes from one call, Replicate creates a prediction and polls — so both paths
// need pinning independently.

let env: Record<string, string> = {};

beforeEach(() => {
  env = {};
  (globalThis as any).Deno = { env: { get: (k: string) => env[k] } };
});

afterEach(() => {
  delete (globalThis as any).Deno;
  vi.unstubAllGlobals();
});

const REQ = { prompt: 'a jollof rice close-up', width: 512, height: 512, seed: 7 };

/** A tiny PNG-ish body; only the bytes matter, not that it decodes. */
const pngBytes = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

describe('resolveImageProvider', () => {
  it('reports "none" when no key is set', () => {
    expect(resolveImageProvider().name).toBe('none');
  });

  it('prefers Hugging Face (free tier) over Replicate (paid)', () => {
    env = { REPLICATE_API_TOKEN: 'r' };
    expect(resolveImageProvider().name).toBe('replicate');

    env = { REPLICATE_API_TOKEN: 'r', HUGGINGFACE_API_KEY: 'h' };
    expect(resolveImageProvider().name).toBe('huggingface');
  });

  it('defaults to an open-weight model, overridable per deployment', () => {
    env = { HUGGINGFACE_API_KEY: 'h' };
    expect(resolveImageProvider().model).toBe('stabilityai/stable-diffusion-3-medium-diffusers');

    env = { HUGGINGFACE_API_KEY: 'h', IMAGE_MODEL: 'stabilityai/sdxl-turbo' };
    expect(resolveImageProvider().model).toBe('stabilityai/sdxl-turbo');
  });
});

describe('generateImage — no provider', () => {
  it('names the reason instead of throwing', async () => {
    expect(await generateImage(REQ)).toEqual({ ok: false, reason: 'no_provider' });
  });
});

describe('parseModelRef', () => {
  it('reads the provider prefix so the model dropdown can target any host', () => {
    expect(parseModelRef('hf:stabilityai/sdxl-turbo')).toEqual({ provider: 'huggingface', model: 'stabilityai/sdxl-turbo' });
    expect(parseModelRef('replicate:black-forest-labs/flux-dev')).toEqual({ provider: 'replicate', model: 'black-forest-labs/flux-dev' });
    expect(parseModelRef('pollinations:flux')).toEqual({ provider: 'pollinations', model: 'flux' });
  });

  it('leaves a bare id to whichever provider is configured', () => {
    expect(parseModelRef('stabilityai/sdxl-turbo')).toEqual({ model: 'stabilityai/sdxl-turbo' });
    expect(parseModelRef(undefined)).toEqual({});
  });

  it('does not mistake a URL for a provider prefix', () => {
    expect(parseModelRef('https://example.com/m')).toEqual({ model: 'https://example.com/m' });
  });
});

describe('generateImage — model and key overrides', () => {
  it('lets a personal key reach a provider the deployment has no key for', async () => {
    env = {}; // nothing configured on the server at all
    const fetchMock = vi.fn(async () => ({
      ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => pngBytes().buffer,
    }) as any);
    vi.stubGlobal('fetch', fetchMock);

    const out = await generateImage({ ...REQ, model: 'hf:stabilityai/sdxl-turbo', apiKey: 'hf_personal' });
    expect(out.ok).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain('stabilityai/sdxl-turbo');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer hf_personal');
  });

  it('refuses rather than calling out with no credential at all', async () => {
    env = {};
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await generateImage({ ...REQ, model: 'replicate:owner/m' })).toEqual({ ok: false, reason: 'no_provider' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects video on Hugging Face instead of returning a still that claims to be a clip', async () => {
    env = { HUGGINGFACE_API_KEY: 'h' };
    expect(await generateImage({ ...REQ, kind: 'video' })).toMatchObject({ ok: false, reason: 'error' });
  });

  it('omits image-only inputs when asking Replicate for a clip', async () => {
    env = { REPLICATE_API_TOKEN: 'r' };
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/predictions') && !String(url).includes('/v1/predictions/')) {
        return { ok: true, json: async () => ({ status: 'succeeded', output: ['https://replicate.delivery/o.mp4'] }) } as any;
      }
      return { ok: true, headers: { get: () => 'video/mp4' }, arrayBuffer: async () => pngBytes().buffer } as any;
    });
    vi.stubGlobal('fetch', fetchMock);

    const out = await generateImage({ ...REQ, model: 'replicate:owner/t2v', kind: 'video' });
    expect(out.ok).toBe(true);
    const input = JSON.parse(fetchMock.mock.calls[0][1].body).input;
    expect(input).toEqual({ prompt: REQ.prompt, seed: REQ.seed });
    expect(input).not.toHaveProperty('num_outputs');
  }, 20_000);
});

describe('generateImage — Hugging Face', () => {
  it('returns a data URL the canvas can draw without tainting', async () => {
    env = { HUGGINGFACE_API_KEY: 'h' };
    const fetchMock = vi.fn(async () => ({
      ok: true,
      headers: { get: () => 'image/png' },
      arrayBuffer: async () => pngBytes().buffer,
    }) as any);
    vi.stubGlobal('fetch', fetchMock);

    const out = await generateImage(REQ);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(out.provider).toBe('huggingface');

    // The seed must reach the model, or a re-render produces a different image.
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.parameters).toMatchObject({ width: 512, height: 512, seed: 7 });

    // The old api-inference host was retired and no longer resolves in DNS, so
    // pin the router URL — a silent revert would fail with a lookup error that
    // reads nothing like "wrong endpoint".
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://router.huggingface.co/hf-inference/models/stabilityai/stable-diffusion-3-medium-diffusers',
    );
  });

  it('distinguishes a cold model (503) from a real failure', async () => {
    env = { HUGGINGFACE_API_KEY: 'h' };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, text: async () => 'loading' }) as any));
    expect(await generateImage(REQ)).toMatchObject({ ok: false, reason: 'loading', status: 503 });
  });

  it('treats a 200 JSON body as an error, not an image', async () => {
    // HF can answer 200 with {"error": ...}; writing that into a data: URL would
    // hand the renderer a "picture" that is really an error message.
    env = { HUGGINGFACE_API_KEY: 'h' };
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      headers: { get: () => 'application/json' },
      text: async () => '{"error":"Model too busy"}',
    }) as any));
    expect(await generateImage(REQ)).toMatchObject({ ok: false, reason: 'error' });
  });

  it('reports auth separately so a bad key is actionable', async () => {
    env = { HUGGINGFACE_API_KEY: 'bad' };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, text: async () => 'invalid' }) as any));
    expect(await generateImage(REQ)).toMatchObject({ ok: false, reason: 'auth' });
  });
});

describe('generateImage — Replicate', () => {
  it('polls until the prediction succeeds, then inlines the result', async () => {
    env = { REPLICATE_API_TOKEN: 'r' };
    let call = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      call++;
      if (call === 1) {
        return { ok: true, json: async () => ({ status: 'processing', urls: { get: 'https://api.replicate.com/v1/predictions/x' } }) } as any;
      }
      if (String(url).includes('/v1/predictions/')) {
        return { ok: true, json: async () => ({ status: 'succeeded', output: ['https://replicate.delivery/out.png'] }) } as any;
      }
      // The image download, fetched server-side so the browser never touches
      // replicate.delivery and the CSP stays unchanged.
      return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => pngBytes().buffer } as any;
    }));

    const out = await generateImage(REQ);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.provider).toBe('replicate');
    expect(out.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  }, 20_000);

  it('fails cleanly when the prediction does not succeed', async () => {
    env = { REPLICATE_API_TOKEN: 'r' };
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ status: 'failed', error: 'NSFW filter triggered' }),
    }) as any));

    expect(await generateImage(REQ)).toMatchObject({ ok: false, reason: 'error', detail: 'NSFW filter triggered' });
  });

  it('returns null-shaped failure rather than throwing when fetch dies', async () => {
    env = { REPLICATE_API_TOKEN: 'r' };
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    expect(await generateImage(REQ)).toMatchObject({ ok: false, reason: 'error' });
  });
});

describe('Cloudflare Workers AI', () => {
  const CF = { CLOUDFLARE_API_TOKEN: 'cf', CLOUDFLARE_ACCOUNT_ID: 'acct' };

  it('is preferred over the paid providers when configured', () => {
    // The one provider here that is free to CALL, so spending money while it is
    // available would be a bug, not a preference.
    env = { ...CF, REPLICATE_API_TOKEN: 'r', HUGGINGFACE_API_KEY: 'h' };
    expect(resolveImageProvider().name).toBe('cloudflare');
  });

  it('is ignored unless BOTH the token and the account id are set', () => {
    // The account id is part of the URL, so a token on its own cannot build a
    // request — treating it as configured would fail every generation.
    env = { CLOUDFLARE_API_TOKEN: 'cf', HUGGINGFACE_API_KEY: 'h' };
    expect(resolveImageProvider().name).toBe('huggingface');

    env = { CLOUDFLARE_ACCOUNT_ID: 'acct', HUGGINGFACE_API_KEY: 'h' };
    expect(resolveImageProvider().name).toBe('huggingface');
  });

  it('honours an explicit IMAGE_PROVIDER pin over the free-first order', () => {
    env = { ...CF, REPLICATE_API_TOKEN: 'r', IMAGE_PROVIDER: 'replicate' };
    expect(resolveImageProvider().name).toBe('replicate');
  });

  it('ignores a pin the deployment has no key for, rather than failing shut', () => {
    env = { ...CF, IMAGE_PROVIDER: 'replicate' };
    expect(resolveImageProvider().name).toBe('cloudflare');
  });

  it('reads the base64 JSON shape that flux-1-schnell returns', async () => {
    env = { ...CF };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ success: true, result: { image: 'QUJD' } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )));
    const out = await generateImage(REQ);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.provider).toBe('cloudflare');
    expect(out.dataUrl).toBe('data:image/jpeg;base64,QUJD');
  });

  it('reads the raw-bytes shape that the Stable Diffusion models return', async () => {
    env = { ...CF };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(pngBytes(), {
      status: 200, headers: { 'content-type': 'image/png' },
    })));
    const out = await generateImage(REQ);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('treats a model-level failure inside a 200 as a failure', async () => {
    // Workers AI reports these in the body, not the status. Trusting the status
    // alone would hand a "success" with no image back to the renderer.
    env = { ...CF };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ success: false, errors: [{ message: 'bad prompt' }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )));
    const out = await generateImage(REQ);
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.reason).toBe('error');
    expect(out.detail).toContain('bad prompt');
  });

  it('puts the account id in the URL and the token in the header', async () => {
    env = { ...CF };
    const spy = vi.fn(async () => new Response(
      JSON.stringify({ success: true, result: { image: 'QUJD' } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', spy);
    await generateImage(REQ);
    const [url, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/accounts/acct/ai/run/@cf/black-forest-labs/flux-1-schnell');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer cf');
  });

  it('routes a cf: model ref to Workers AI', () => {
    expect(parseModelRef('cf:@cf/stabilityai/stable-diffusion-xl-base-1.0')).toEqual({
      provider: 'cloudflare',
      model: '@cf/stabilityai/stable-diffusion-xl-base-1.0',
    });
  });

  it('refuses video, because Workers AI has no text-to-video model', async () => {
    // The honest failure. Silently returning a still for a clip request is how
    // an "AI video" button ends up producing nothing.
    env = { ...CF };
    const out = await generateImage({ ...REQ, kind: 'video' });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.detail).toContain('Replicate or Pollinations');
  });
});

describe('out of credit and health', () => {
  it('maps a 402 to out_of_credit, not a generic error', async () => {
    env.HUGGINGFACE_API_KEY = 'hf_x';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"Purchase pre-paid credits"}', { status: 402 })));
    const out = await generateImage(REQ);
    expect(out).toMatchObject({ ok: false, reason: 'out_of_credit', status: 402 });
  });

  it('health is not ok when the configured provider is out of credit', async () => {
    // The live bug of 2026-11-30: the key was set, so health said ok:true,
    // while every call answered 402.
    env.HUGGINGFACE_API_KEY = 'hf_x';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 402 })));
    const h = await probeImageProvider();
    expect(h).toMatchObject({ ok: false, state: 'out_of_credit', provider: 'huggingface' });
  });

  it('health is working only after a real image comes back', async () => {
    env.HUGGINGFACE_API_KEY = 'hf_x';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(pngBytes(), { status: 200, headers: { 'content-type': 'image/png' } })));
    expect(await probeImageProvider()).toMatchObject({ ok: true, state: 'working' });
  });

  it('rate limited or warming up counts as busy but ok', () => {
    const cfg = { name: 'huggingface' as const, model: 'm', label: 'HF' };
    expect(healthFromOutcome(cfg, { ok: false, reason: 'rate_limited' })).toMatchObject({ ok: true, state: 'busy' });
    expect(healthFromOutcome(cfg, { ok: false, reason: 'loading' })).toMatchObject({ ok: true, state: 'busy' });
    expect(healthFromOutcome(cfg, { ok: false, reason: 'auth' })).toMatchObject({ ok: false, state: 'auth' });
  });

  it('no provider is reported as none without calling anything', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(await probeImageProvider()).toMatchObject({ ok: false, state: 'none' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('generateImage — fal.ai', () => {
  const FAL = 'fal:fal-ai/flux/schnell';

  it('submits to the queue, polls the returned status_url, inlines the image', async () => {
    env.FAL_KEY = 'fal_x';
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(String(url));
      if (url === 'https://queue.fal.run/fal-ai/flux/schnell') {
        expect((init?.headers as Record<string, string>).Authorization).toBe('Key fal_x');
        expect(JSON.parse(String(init?.body))).toMatchObject({
          prompt: REQ.prompt, image_size: { width: 512, height: 512 }, num_images: 1,
        });
        return Response.json({
          request_id: 'r1',
          status_url: 'https://queue.fal.run/fal-ai/flux/requests/r1/status',
          response_url: 'https://queue.fal.run/fal-ai/flux/requests/r1',
        });
      }
      if (url.endsWith('/status')) return Response.json({ status: 'COMPLETED' });
      if (url === 'https://queue.fal.run/fal-ai/flux/requests/r1') {
        return Response.json({ images: [{ url: 'https://v3.fal.media/x.jpg', content_type: 'image/jpeg' }], has_nsfw_concepts: [false] });
      }
      return new Response(pngBytes(), { headers: { 'content-type': 'image/jpeg' } });
    }));
    const out = await generateImage({ ...REQ, model: FAL });
    expect(out).toMatchObject({ ok: true, provider: 'fal', model: 'fal-ai/flux/schnell' });
    // The status URL fal returns drops the sub-path; a hand-built one answers 405.
    expect(calls).toContain('https://queue.fal.run/fal-ai/flux/requests/r1/status');
    expect(calls.some((c) => c.includes('fal-ai/flux/schnell/requests'))).toBe(false);
  });

  it('reports an exhausted balance as out_of_credit', async () => {
    env.FAL_KEY = 'fal_x';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"detail":"User is locked. Reason: Exhausted balance."}', { status: 403 })));
    expect(await generateImage({ ...REQ, model: FAL })).toMatchObject({ ok: false, reason: 'out_of_credit' });
  });

  it('refuses without FAL_KEY and without calling out', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    expect(await generateImage({ ...REQ, model: FAL })).toMatchObject({ ok: false, reason: 'no_provider' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('treats a safety-checker block as a failure, not an image', async () => {
    env.FAL_KEY = 'fal_x';
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === 'https://queue.fal.run/fal-ai/flux/schnell') {
        return Response.json({ status_url: 'https://q/s', response_url: 'https://q/r' });
      }
      if (url === 'https://q/s') return Response.json({ status: 'COMPLETED' });
      return Response.json({ images: [{ url: 'https://v3.fal.media/x.jpg' }], has_nsfw_concepts: [true] });
    }));
    expect(await generateImage({ ...REQ, model: FAL })).toMatchObject({ ok: false, reason: 'error' });
  });
});
