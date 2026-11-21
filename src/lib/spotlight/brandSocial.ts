/**
 * A spotlight as Brand Social posts. Nothing here publishes: the rows go in
 * as `in_review` and wait for the same approval every brand post gets.
 *
 * One spotlight can become three posts, because a Brand Social row holds one
 * media set and Meta takes a feed image, a story image and a reel video as
 * different things.
 */
import { displayHeadline, displayIntro, displayOffers } from './display';
import { copyText, factText, type SpotlightProject } from './types';

export type SpotlightPostKind = 'feed' | 'story' | 'reel';

export interface BrandSocialDraft {
  kind: SpotlightPostKind;
  content: {
    pillar: 'spotlights';
    audience: 'consumers';
    objective: 'website_visits';
    hook: string | null;
    caption: string;
    creative_brief: string;
    media_url: string;
    media_urls: string[];
    cta: string;
    destination_url: string;
    evidence: string;
    status: 'in_review';
  };
  variants: Array<{ channel: 'facebook' | 'instagram'; format: 'post' | 'story' | 'reel'; caption: string }>;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Where each picture came from, in words, for the post's evidence line. */
function mediaSources(p: SpotlightProject): string {
  const label: Record<string, string> = {
    business_supplied: 'supplied by the business', listing: 'the owner’s NowOpen listing', direct_url: 'imported from a link',
    instagram_logo_copy: 'logo copied from the business’s Instagram', platform_link: 'shown from the business’s own public post (not copied)',
  };
  const seen = [...new Set(p.media.map((m) => label[m.provenance]).filter(Boolean))];
  return seen.length ? seen.join('; ') : 'none';
}

const IG_TAGS = '#NowOpenAfrica #AfricaIsNowOpen #SmallBusiness #ShopLocal';
const REEL_TAGS = '#AfricaIsNowOpen #NowOpenAfrica #SmallBusiness #ShopLocal';
const FB_TAGS = '#NowOpenAfrica #ShopLocal';

const firstSentence = (t: string) => (t.match(/^.+?[.!?](\s|$)/)?.[0] ?? t).trim();
const sentence = (t: string) => (t && !/[.!?]$/.test(t) ? `${t}.` : t);

/**
 * Captions in the NowOpen Africa house voice (the nowopen-style rules): a hook
 * line that stands alone, one or two concrete lines, a real question, one
 * action. No emoji, no hype, the name in full, and the platform's own format:
 * "Link in bio." above the hashtags on Instagram, a real link on Facebook,
 * one line on a story.
 */
export function spotlightCaption(
  p: SpotlightProject, channel: 'facebook' | 'instagram', profileUrl: string, kind: SpotlightPostKind = 'feed',
): string {
  const name = factText(p.facts, 'name') || p.title;
  const hook = sentence(displayHeadline(p) || `Meet ${name}`);
  const intro = firstSentence(displayIntro(p));
  const offers = displayOffers(p).slice(0, 4);
  const question = copyText(p.copy, 'question');
  const offerLine = offers.length ? `What they offer: ${joinList(offers)}.` : '';
  const ask = question ? `${sentence(question)} Tell us in the comments.` : '';
  const host = profileUrl.replace(/^https?:\/\//, '');

  let parts: string[];
  if (kind === 'story') {
    parts = [channel === 'facebook' ? `${hook} See ${name} on NowOpen Africa: ${profileUrl}` : `${hook} See ${name} on NowOpen Africa.`];
  } else if (kind === 'reel' && channel === 'instagram') {
    parts = [
      hook,
      [intro, offerLine].filter(Boolean).join('\n'),
      `See ${name} on NowOpen Africa → ${host} (link in bio)\nFollow @nowopenafrica on all socials. Businesses must follow to be considered for a feature.`,
      REEL_TAGS,
    ];
  } else if (channel === 'instagram') {
    parts = [
      hook,
      [intro, offerLine].filter(Boolean).join('\n'),
      ask,
      `Find ${name} on NowOpen Africa: ${host.replace(/^www\./, '')}`,
      'Link in bio.',
      IG_TAGS,
    ];
  } else {
    parts = [
      hook,
      [intro, offerLine].filter(Boolean).join('\n'),
      ask,
      `See ${name} on NowOpen Africa: ${profileUrl}`,
      FB_TAGS,
    ];
  }
  let text = parts.map((x) => x.trim()).filter(Boolean).join('\n\n').replace(/\[|\]/g, '');
  if (text.length > 2000) text = `${text.slice(0, 1990).replace(/\s+\S*$/, '')}…`;
  return text;
}

export function buildBrandSocialPosts(
  p: SpotlightProject,
  media: { feed?: string | null; story?: string | null; reel?: string | null },
  profileUrl: string,
): BrandSocialDraft[] {
  const name = factText(p.facts, 'name') || p.title;
  const base = {
    pillar: 'spotlights' as const, audience: 'consumers' as const, objective: 'website_visits' as const,
    hook: displayHeadline(p) || null,
    cta: copyText(p.copy, 'cta') || `Find ${name} on NowOpen Africa`,
    destination_url: profileUrl,
    evidence: `Spotlight Studio project ${p.id}. Facts confirmed in the workspace. Media: ${mediaSources(p)}.`,
    status: 'in_review' as const,
    media_urls: [] as string[],
  };
  const out: BrandSocialDraft[] = [];
  const add = (kind: SpotlightPostKind, url: string | null | undefined, format: 'post' | 'story' | 'reel') => {
    if (!url) return;
    out.push({
      kind,
      content: { ...base, caption: spotlightCaption(p, 'facebook', profileUrl, kind), media_url: url, creative_brief: `NowOpen Africa spotlight: ${name} (${kind})` },
      variants: [
        { channel: 'facebook', format, caption: spotlightCaption(p, 'facebook', profileUrl, kind) },
        { channel: 'instagram', format, caption: spotlightCaption(p, 'instagram', profileUrl, kind) },
      ],
    });
  };
  add('feed', media.feed, 'post');
  add('story', media.story, 'story');
  add('reel', media.reel, 'reel');
  return out;
}
