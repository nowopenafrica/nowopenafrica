/**
 * A spotlight as Brand Social posts. Nothing here publishes: the rows go in
 * as `in_review` and wait for the same approval every brand post gets.
 *
 * One spotlight can become three posts, because a Brand Social row holds one
 * media set and Meta takes a feed image, a story image and a reel video as
 * different things.
 */
import { copyText, factText, offerItems, type SpotlightProject } from './types';

export type SpotlightPostKind = 'feed' | 'story' | 'reel';

export interface BrandSocialDraft {
  kind: SpotlightPostKind;
  content: {
    pillar: 'discovery';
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

/** House voice: plain and warm, no emoji, no hashtags, one action at the end. */
export function spotlightCaption(p: SpotlightProject, channel: 'facebook' | 'instagram', profileUrl: string): string {
  const name = factText(p.facts, 'name') || p.title;
  const offers = offerItems(p.copy).slice(0, 4);
  const parts = [
    copyText(p.copy, 'headline'),
    copyText(p.copy, 'intro'),
    offers.length ? `What they offer: ${joinList(offers)}.` : '',
    copyText(p.copy, 'question'),
    channel === 'facebook'
      ? `See ${name} on NowOpen: ${profileUrl}`
      : `Find ${name} on NowOpen Africa. Search “${name}” at nowopenafrica.com.`,
  ].map((s) => s.trim()).filter(Boolean);
  let text = parts.join('\n\n').replace(/\[|\]/g, '');
  if (text.length > 2000) text = `${text.slice(0, 1990).replace(/\s+\S*$/, '')}…`;
  return text;
}

export function buildBrandSocialPosts(
  p: SpotlightProject,
  media: { feed?: string | null; story?: string | null; reel?: string | null },
  profileUrl: string,
): BrandSocialDraft[] {
  const name = factText(p.facts, 'name') || p.title;
  const fb = spotlightCaption(p, 'facebook', profileUrl);
  const ig = spotlightCaption(p, 'instagram', profileUrl);
  const base = {
    pillar: 'discovery' as const, audience: 'consumers' as const, objective: 'website_visits' as const,
    hook: copyText(p.copy, 'headline') || null,
    cta: copyText(p.copy, 'cta') || `Find ${name} on NowOpen`,
    destination_url: profileUrl,
    evidence: `Spotlight Studio project ${p.id}. Facts confirmed in the workspace; media supplied by or listed by the business.`,
    status: 'in_review' as const,
    media_urls: [] as string[],
  };
  const out: BrandSocialDraft[] = [];
  const add = (kind: SpotlightPostKind, url: string | null | undefined, format: 'post' | 'story' | 'reel') => {
    if (!url) return;
    out.push({
      kind,
      content: { ...base, caption: fb, media_url: url, creative_brief: `NowOpen Spotlight — ${name} (${kind})` },
      variants: [
        { channel: 'facebook', format, caption: fb },
        { channel: 'instagram', format, caption: ig },
      ],
    });
  };
  add('feed', media.feed, 'post');
  add('story', media.story, 'story');
  add('reel', media.reel, 'reel');
  return out;
}
