import { statusOf, type ProvenancedContent } from '../contentProvenance';
import { isStockPlaceholder } from '../stockImage';

/** Is somebody running this page? `user_id` counts because the two can disagree. */
export function isManaged(b: { user_id?: string | null; claim_status?: string | null }): boolean {
  return Boolean(b.user_id) || b.claim_status === 'claimed';
}

export type HeroKind = 'video' | 'photo' | 'plate';

/**
 * What the top of the page is made of.
 *
 * A stock photograph says nothing about the business, so the page shows the
 * name instead.
 */
export function heroKind({ hasVideo, photo }: { hasVideo: boolean; photo?: string | null }): HeroKind {
  if (hasVideo) return 'video';
  if (photo && !isStockPlaceholder(photo)) return 'photo';
  return 'plate';
}

/** Nothing here but category guesses: no owner, no source, no price. */
export function isSuggestedOnly(items: (ProvenancedContent & { price?: string | null })[]): boolean {
  return items.length > 0 && items.every((i) => statusOf(i) === 'suggested' && !String(i.price ?? '').trim());
}

type Addressed = { username?: string | null; id?: string | number | null };

export const profilePath = (b: Addressed) => (b.username ? `/${b.username}` : `/businesses/${b.id}`);

/** The full website view of a listing, opened from its profile page. */
export const digitalWebsitePath = (b: Addressed) => `${profilePath(b)}/website`;

/** NowOpen's own menu, footer and floating buttons step aside on these pages. */
export const isDigitalWebsitePath = (pathname: string) => /^\/(?:businesses\/)?[^/]+\/website\/?$/.test(pathname);

/** The opening line: whole sentences up to a limit, never cut mid-word without saying so. */
export function shortIntro(text: string | null | undefined, max = 210): string {
  const t = String(text ?? '').trim().split(/\n+/)[0] ?? '';
  // "hotel in Abidjan, Ivory Coast" was written by the importer and only repeats
  // the category and place shown beside it.
  if (t.length < 60 && /^[\p{L} &/-]+ in [\p{L} ,'-]+$/u.test(t)) return '';
  if (t.length <= max) return t;
  const sentence = /^[\s\S]*[.!?](?=\s)/.exec(t.slice(0, max))?.[0];
  return sentence ?? `${t.slice(0, max).replace(/\s+\S*$/, '')}…`;
}
