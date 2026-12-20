import { supabase } from '../supabase';

/**
 * Background removal, browser side (Create 2.0 stage 2).
 *
 * The work and the charge happen in the `remove-background` edge function
 * (see supabase/functions/_shared/backgroundRemoval.ts for why fal.ai
 * BiRefNet, and why server-side). This module only asks, and turns every
 * answer into something the editor can say in plain words.
 */

const FUNCTION = 'remove-background';

export interface RemovalStatus {
  configured: boolean;
  /** The provider refused the last attempt moments ago (e.g. its balance ran out). */
  paused: boolean;
  freePerDay: number;
  /** Present when signed in. */
  freeLeft?: number;
}

export type RemovalResult =
  | { ok: true; path: string; width: number | null; height: number | null; charged: boolean; freeLeft: number | null }
  | { ok: false; reason: string; message: string; cancelled?: boolean };

/** A fresh idempotency key per attempt: a network retry of the SAME attempt is never run or charged twice. */
export function newReference(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `bg-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Which picture to send. Storage paths and Pexels links are what the server
 * accepts; Template Bank artwork, data: and blob: URLs are refused here with a
 * reason, rather than sent to be refused there.
 */
export function removableSource(assetId: string): { ok: true; source: string } | { ok: false; reason: string } {
  if (assetId.startsWith('bank:')) return { ok: false, reason: 'Template artwork cannot have its background removed. Replace it with your own picture first.' };
  if (assetId.startsWith('data:') || assetId.startsWith('blob:')) return { ok: false, reason: 'Save the design first so this picture is uploaded.' };
  if (/^https?:\/\//i.test(assetId)) {
    try {
      if (new URL(assetId).hostname === 'images.pexels.com') return { ok: true, source: assetId };
    } catch { /* fall through */ }
    return { ok: false, reason: 'Only your own uploads and NowOpen stock photos can have their background removed.' };
  }
  return { ok: true, source: assetId };
}

export async function removalStatus(): Promise<RemovalStatus | null> {
  try {
    const { data, error } = await supabase.functions.invoke(FUNCTION, { method: 'GET' });
    if (error || !data || typeof data !== 'object') return null;
    const d = data as Partial<RemovalStatus>;
    return {
      configured: d.configured === true,
      paused: d.paused === true,
      freePerDay: typeof d.freePerDay === 'number' ? d.freePerDay : 0,
      ...(typeof d.freeLeft === 'number' ? { freeLeft: d.freeLeft } : {}),
    };
  } catch {
    return null;
  }
}

/** Read the body of a non-2xx answer, which supabase-js hands back as an error. */
async function errorBody(error: unknown): Promise<Record<string, unknown> | null> {
  const ctx = (error as { context?: unknown })?.context;
  if (ctx && typeof (ctx as Response).json === 'function') {
    try { return (await (ctx as Response).clone().json()) as Record<string, unknown>; } catch { return null; }
  }
  return null;
}

export async function removeBackground(
  source: string,
  opts: { subject?: 'general' | 'portrait'; reference?: string; signal?: AbortSignal } = {},
): Promise<RemovalResult> {
  const reference = opts.reference ?? newReference();
  try {
    const { data, error } = await supabase.functions.invoke(FUNCTION, {
      body: { source, reference, subject: opts.subject ?? 'general' },
      ...(opts.signal ? { signal: opts.signal } : {}),
    } as Parameters<typeof supabase.functions.invoke>[1]);
    const body = (error ? await errorBody(error) : data) as Record<string, unknown> | null;
    if (body && body.ok === true && typeof body.path === 'string') {
      return {
        ok: true, path: body.path,
        width: typeof body.width === 'number' ? body.width : null,
        height: typeof body.height === 'number' ? body.height : null,
        charged: body.charged === true,
        freeLeft: typeof body.freeLeft === 'number' ? body.freeLeft : null,
      };
    }
    if (body && typeof body.reason === 'string') {
      const detail = typeof body.detail === 'string' ? body.detail : '';
      const message = typeof body.message === 'string' ? body.message : 'The background could not be removed.';
      return { ok: false, reason: body.reason, message: detail && body.reason !== 'provider_error' ? detail : message };
    }
    if (error) return { ok: false, reason: 'network', message: 'Could not reach the background remover. Check your connection.' };
    return { ok: false, reason: 'unknown', message: 'The background could not be removed.' };
  } catch (e) {
    if (opts.signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) {
      return { ok: false, reason: 'cancelled', message: 'Stopped.', cancelled: true };
    }
    return { ok: false, reason: 'network', message: 'Could not reach the background remover. Check your connection.' };
  }
}
