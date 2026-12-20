import { describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('../supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import { newReference, removableSource, removeBackground } from './removeBackground';

describe('removableSource', () => {
  it('sends own uploads and Pexels, refuses the rest with a reason', () => {
    expect(removableSource('uid/studio/a.png')).toEqual({ ok: true, source: 'uid/studio/a.png' });
    expect(removableSource('https://images.pexels.com/photos/1/a.jpeg')).toMatchObject({ ok: true });
    expect(removableSource('bank:boards/a.png').ok).toBe(false);
    expect(removableSource('data:image/png;base64,xx').ok).toBe(false);
    expect(removableSource('https://example.com/a.png').ok).toBe(false);
  });
});

describe('newReference', () => {
  it('matches the server’s reference rule and differs each time', () => {
    const a = newReference();
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(newReference()).not.toBe(a);
  });
});

describe('removeBackground', () => {
  it('returns the stored path on success', async () => {
    invoke.mockResolvedValueOnce({ data: { ok: true, path: 'u/studio/cutouts/x.png', width: 10, height: 20, charged: false, freeLeft: 2 }, error: null });
    expect(await removeBackground('u/studio/a.png')).toEqual({ ok: true, path: 'u/studio/cutouts/x.png', width: 10, height: 20, charged: false, freeLeft: 2 });
  });

  it('reads the server’s reason out of a non-2xx answer', async () => {
    const context = new Response(JSON.stringify({ ok: false, reason: 'payment_required', message: 'x', detail: 'You have used today’s 3 free removals.' }), { status: 402 });
    invoke.mockResolvedValueOnce({ data: null, error: { context } });
    expect(await removeBackground('u/a.png')).toEqual({ ok: false, reason: 'payment_required', message: 'You have used today’s 3 free removals.' });
  });

  it('never shows a provider’s raw detail', async () => {
    invoke.mockResolvedValueOnce({ data: { ok: false, reason: 'provider_error', message: 'Nothing was charged.', detail: 'fal 500 stack trace' }, error: null });
    expect(await removeBackground('u/a.png')).toMatchObject({ message: 'Nothing was charged.' });
  });

  it('reports a cancel as a cancel', async () => {
    const ctrl = new AbortController();
    invoke.mockImplementationOnce(() => { ctrl.abort(); throw new DOMException('aborted', 'AbortError'); });
    expect(await removeBackground('u/a.png', { signal: ctrl.signal })).toMatchObject({ ok: false, cancelled: true });
  });
});
