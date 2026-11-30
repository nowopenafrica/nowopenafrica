// Model catalogue + client for Creative Studio's generate panel.
//
// The request always goes to the `generate-image` edge function, never to a
// provider directly — so the platform's key stays a Supabase secret and no
// provider host has to be added to the CSP.
//
// BRING-YOUR-OWN KEY: someone can pick a model this deployment has no key for
// and supply their own. That key is held in this tab's memory only. It is not
// written to localStorage, because unlike a Pexels search key these unlock paid
// generation, and a key sitting in web storage outlives the intent to use it.
// It does pass through our edge function to reach the provider, which the panel
// says out loud — anything else would be a lie of omission.

import { generationAuthHeader } from './generationAuth';
import { supabase } from './supabase';

export type GenerateKind = 'image' | 'video';

/**
 * One model Studio can offer, read from the `ai_models` registry.
 *
 * Until Stage 1 (2026-11-30) this was a hardcoded list of seven ids, two of
 * which (Cloudflare SDXL) the provider had already retired. The registry lists
 * only models whose test generation passed and that an admin switched on, so
 * nothing offered here is a name without an endpoint behind it.
 */
export interface StudioModel {
  /** Registry id, e.g. "fal:fal-ai/flux/schnell". */
  id: string;
  label: string;
  kind: GenerateKind;
  /** free = a provider's free allowance; standard/premium = paid by the provider call. */
  tier: 'free' | 'standard' | 'premium';
  dailyLimit: number;
  /** Shown under the dropdown so the cost is never a surprise. */
  note: string;
}

interface ModelRegistryRow {
  id: string;
  label: string;
  developer: string | null;
  modality: string;
  access_tier: 'free' | 'standard' | 'premium';
  daily_limit_per_user: number;
  classification: string;
  sort: number;
}

export function noteForModel(row: Pick<ModelRegistryRow, 'developer' | 'access_tier' | 'daily_limit_per_user'>): string {
  const by = row.developer ? `By ${row.developer}. ` : '';
  if (row.access_tier === 'free') {
    return `${by}Runs on a provider's free daily allowance, shared by everyone. Up to ${row.daily_limit_per_user} a day each.`;
  }
  return `${by}A paid model. Included while AI generation is in preview: up to ${row.daily_limit_per_user} a day each.`;
}

const TIER_RANK = { free: 0, standard: 1, premium: 2 } as const;

/** Map registry rows to Studio models: images only, free first, then by sort. */
export function toStudioModels(rows: ModelRegistryRow[]): StudioModel[] {
  return rows
    .filter((r) => r.modality === 'image')
    .sort((a, b) => TIER_RANK[a.access_tier] - TIER_RANK[b.access_tier] || a.sort - b.sort)
    .map((r) => ({
      id: r.id,
      label: r.label,
      kind: 'image' as const,
      tier: r.access_tier,
      dailyLimit: r.daily_limit_per_user,
      note: noteForModel(r),
    }));
}

/**
 * The active image models. RLS lets anyone read active rows, so this works
 * before sign-in. Empty on error: an empty list is shown as "nothing is
 * switched on yet", never as a made-up default.
 */
export async function fetchStudioModels(): Promise<StudioModel[]> {
  const { data, error } = await supabase
    .from('ai_models')
    .select('id, label, developer, modality, access_tier, daily_limit_per_user, classification, sort')
    .eq('lifecycle', 'active');
  if (error) return [];
  return toStudioModels((data ?? []) as ModelRegistryRow[]);
}

export const CUSTOM_MODEL_ID = '__custom__';

export interface GenerateRequest {
  prompt: string;
  width: number;
  height: number;
  seed?: number;
  model?: string;
  apiKey?: string;
  kind?: GenerateKind;
  signal?: AbortSignal;
}

export type GenerateReason =
  | 'no_provider' | 'rate_limited' | 'auth' | 'loading' | 'error'
  /** The provider account has no balance left (HTTP 402). */
  | 'out_of_credit'
  /** Nobody is signed in; the function only serves signed-in people. */
  | 'auth_required'
  /** This person used today's allowance for the model (preview limit). */
  | 'daily_limit'
  /** The named model is not active (or not in the catalogue). */
  | 'model_unavailable';

export type GenerateResult =
  | { ok: true; dataUrl: string; provider: string; model: string; jobId?: string; modelLabel?: string }
  | { ok: false; reason: GenerateReason; detail?: string };

export async function generateMedia(req: GenerateRequest): Promise<GenerateResult> {
  const { signal, ...body } = req;
  try {
    const auth = await generationAuthHeader();
    if (!auth) return { ok: false, reason: 'auth_required' };
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: auth },
      body: JSON.stringify(body),
      signal,
    });
    const out = await res.json().catch(() => null);
    if (!out) return { ok: false, reason: 'error' };
    return out as GenerateResult;
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** Plain-language explanation of a failure, for the panel. */
export function generateMessage(reason: GenerateReason, model: StudioModel | null, hasOwnKey: boolean, detail?: string): string {
  if (reason === 'no_provider') {
    return hasOwnKey
      ? 'That key was not accepted for this model. Check it matches the provider.'
      : 'No AI model is switched on yet. Designed graphics still work.';
  }
  if (reason === 'daily_limit') {
    return detail || `You have used today's ${model?.label ?? 'AI'} allowance. Try again tomorrow, or pick another model.`;
  }
  if (reason === 'model_unavailable') return detail || 'That model is not available right now. Pick another one.';
  if (reason === 'auth_required') return 'Sign in to generate images and clips.';
  if (reason === 'out_of_credit') {
    return hasOwnKey
      ? 'Your provider account has no credit left. Top it up with the provider, then try again.'
      : 'AI generation is paused: our image provider account is out of credit. Designed graphics still work.';
  }
  if (reason === 'auth') return 'The provider rejected the key. Check it and try again.';
  if (reason === 'rate_limited') return 'The provider is rate limiting right now — wait a moment and retry.';
  if (reason === 'loading') return 'The model is warming up (normal on the free tier after it has been idle). Try again in about a minute.';
  return 'Generation failed. Try a different model, or simplify the prompt.';
}

// --- provider status ---------------------------------------------------------

/**
 * The result of the function's last real call, not just which key is set.
 * 'busy' still counts as ok: the key answered and only asked us to wait.
 */
export type ProviderState = 'working' | 'busy' | 'out_of_credit' | 'auth' | 'failing' | 'none';

export interface ProviderStatus {
  /** True when the last real call worked (or was only rate limited / warming up). */
  ok: boolean;
  state: ProviderState;
  /** 'cloudflare' | 'huggingface' | 'replicate' | 'pollinations' | 'none' */
  provider: string;
  model: string | null;
  label: string;
}

/**
 * Ask the edge function whether a model is actually configured.
 *
 * The endpoint has existed since this layer was written and nothing called it,
 * so the only way to discover that no key was set was to write a prompt, wait,
 * and get designed graphics back. That silent fallback is the exact failure
 * this codebase calls "the Pollinations mistake" — the button appears to work
 * and quietly produces nothing.
 *
 * Never throws: an unreachable function is reported as "not configured", which
 * is what it means for the person looking at the panel.
 */
export async function fetchProviderStatus(signal?: AbortSignal): Promise<ProviderStatus> {
  const offline: ProviderStatus = {
    ok: false,
    state: 'none',
    provider: 'none',
    model: null,
    label: 'No image model configured',
  };
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-image`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}` },
      signal,
    });
    if (!res.ok) return offline;
    const body = await res.json().catch(() => null);
    if (!body || typeof body.ok !== 'boolean') return offline;
    const states: ProviderState[] = ['working', 'busy', 'out_of_credit', 'auth', 'failing', 'none'];
    const state = states.includes(body.state) ? body.state as ProviderState : (body.ok ? 'working' : 'none');
    return {
      ok: body.ok,
      state,
      provider: String(body.provider ?? 'none'),
      model: body.model ?? null,
      label: String(body.label ?? offline.label),
    };
  } catch {
    return offline;
  }
}

/** What to show beside the generate controls, given the provider status. */
export function providerStatusMessage(status: ProviderStatus): string {
  if (status.state === 'busy') return `${status.label} is busy right now; generating may take a moment.`;
  if (status.ok) return `Generating with ${status.label}.`;
  if (status.state === 'out_of_credit') {
    return `AI generation is paused: the ${status.label} account is out of credit, so generating will fall back to designed graphics.`;
  }
  if (status.state === 'auth') return `The ${status.label} key was rejected, so generating will fall back to designed graphics.`;
  if (status.state === 'failing') return `${status.label} is not answering right now, so generating will fall back to designed graphics.`;
  return 'No image model is connected, so generating will fall back to designed graphics. '
    + 'Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID for the free tier, or use your own key below.';
}
