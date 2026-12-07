// Client for the creative-assets edge function: Magnific (formerly Freepik)
// stock search inside the design editor. Stage 01a is search and preview only;
// nothing here downloads or places a provider file.
//
// The types come from the edge function's own module so the browser and the
// server cannot drift.

import { supabase } from '../supabase';
import type {
  StockAsset, StockColour, StockKind, StockLicenceFilter, StockOrientation, StockPage,
} from '../../../supabase/functions/_shared/magnific';

export type { StockAsset, StockColour, StockKind, StockOrientation, StockPage };
export { STOCK_COLOURS } from '../../../supabase/functions/_shared/magnific';

export interface StockHealth {
  configured: boolean;
  searchEnabled: boolean;
  enabledKinds: StockKind[];
  showPremium: boolean;
  insertEnabled: boolean;
}

export type StockResult =
  | ({ ok: true } & StockPage)
  | { ok: false; reason: string };

export interface StockQuery {
  kind: StockKind;
  term: string;
  page: number;
  orientation?: StockOrientation;
  colour?: StockColour;
  licence: StockLicenceFilter;
}

const FUNCTION = 'creative-assets';

const OFF: StockHealth = { configured: false, searchEnabled: false, enabledKinds: [], showPremium: false, insertEnabled: false };

/** Is stock search available on this deployment? Any failure reads as "no". */
export async function stockHealth(): Promise<StockHealth> {
  try {
    const { data, error } = await supabase.functions.invoke(FUNCTION, { method: 'GET' });
    if (error || !data?.ok) return OFF;
    return {
      configured: data.configured === true,
      searchEnabled: data.searchEnabled === true,
      enabledKinds: Array.isArray(data.enabledKinds) ? data.enabledKinds : [],
      showPremium: data.showPremium === true,
      insertEnabled: false,
    };
  } catch {
    return OFF;
  }
}

export async function searchStock(q: StockQuery): Promise<StockResult> {
  try {
    const { data, error } = await supabase.functions.invoke(FUNCTION, { body: q });
    if (error) {
      // invoke() turns non-2xx into an error; the body still says why.
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        try {
          const body = await ctx.json();
          if (body && typeof body.reason === 'string') return { ok: false, reason: body.reason };
        } catch { /* fall through */ }
      }
      return { ok: false, reason: 'unavailable' };
    }
    if (!data?.ok) return { ok: false, reason: typeof data?.reason === 'string' ? data.reason : 'unavailable' };
    return { ok: true, assets: data.assets ?? [], page: data.page ?? q.page, lastPage: data.lastPage ?? q.page, total: data.total ?? 0 };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Plain-language reason for the panel. Every failure says what to do next. */
export function stockProblem(reason: string): string {
  switch (reason) {
    case 'not_configured': return 'Stock search is not set up on this site yet.';
    case 'disabled': return 'An administrator has switched this kind of search off.';
    case 'auth_required': return 'Sign in to search stock assets.';
    case 'rate_limited': return 'Too many searches in a minute. Wait a moment and try again.';
    case 'quota': return 'The stock provider\'s quota is used up. Try again later.';
    case 'auth': return 'The stock provider refused our key. An administrator needs to check it.';
    case 'bad_request': return 'That search could not be run. Try different words.';
    default: return 'The stock provider is not answering. Try again shortly.';
  }
}

/** "Image by Ada on Freepik": the credit line the provider's free licence asks for. */
export function creditLine(a: Pick<StockAsset, 'creatorName' | 'kind'>): string {
  const noun = a.kind === 'video' ? 'Video' : a.kind === 'icon' ? 'Icon' : 'Image';
  return a.creatorName ? `${noun} by ${a.creatorName} on Freepik` : `${noun} from Freepik`;
}

export const STOCK_TABS: { kind: StockKind; label: string }[] = [
  { kind: 'photo', label: 'Photos' },
  { kind: 'vector', label: 'Vectors' },
  { kind: 'psd', label: 'PSD' },
  { kind: 'icon', label: 'Icons' },
  { kind: 'video', label: 'Videos' },
];

/** Starting points from the brief, shown before the first search. */
export const STOCK_SUGGESTIONS = [
  'Luxury African fashion campaign',
  'Modern corporate business flyer',
  'African city billboard background',
  'Minimalist black and gold branding',
  'Creative studio mockup',
  'Lagos street food',
];
