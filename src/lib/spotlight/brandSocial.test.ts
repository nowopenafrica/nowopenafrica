import { describe, expect, it } from 'vitest';
import { checkVariant, isBlocked } from '../brandSocial';
import { formatProblem } from '../brandPublish';
import { buildBrandSocialPosts, spotlightCaption } from './brandSocial';
import { readProject, type SpotlightProject } from './types';

const p: SpotlightProject = {
  ...readProject({ id: 'p1', status: 'approved', title: 'MeatClub NG' }),
  facts: { name: { value: 'MeatClub NG', source: 'instagram', confirmed: true } },
  copy: {
    headline: { options: ['More than meat'], chosen: 0, generatedBy: 'ai' },
    intro: { options: ['MeatClub NG delivers premium cuts across Lagos.'], chosen: 0, generatedBy: 'ai' },
    offer: { options: ['Beef\nGoat\nRam'], chosen: 0, generatedBy: 'ai' },
    question: { options: ['What is on your grill this weekend?'], chosen: 0, generatedBy: 'ai' },
  },
};
const url = 'https://www.nowopenafrica.com/meatclub';
const feed = 'https://x.supabase.co/storage/v1/object/public/business-images/spotlight/p1/feed.jpg';
const story = 'https://x.supabase.co/storage/v1/object/public/business-images/spotlight/p1/story.jpg';
const reel = 'https://x.supabase.co/storage/v1/object/public/business-images/spotlight/p1/reel.mp4';

describe('buildBrandSocialPosts', () => {
  it('makes three posts when feed, story and reel exist', () => {
    const posts = buildBrandSocialPosts(p, { feed, story, reel }, url);
    expect(posts.map((x) => x.kind)).toEqual(['feed', 'story', 'reel']);
    expect(posts[2].variants.map((v) => v.format)).toEqual(['reel', 'reel']);
    expect(posts.every((x) => x.content.status === 'in_review')).toBe(true);
  });
  it('makes only the feed post when only the portrait exists', () => {
    expect(buildBrandSocialPosts(p, { feed }, url).map((x) => x.kind)).toEqual(['feed']);
  });
  it('passes the Brand Social checks that block sending', () => {
    for (const post of buildBrandSocialPosts(p, { feed, story, reel }, url)) {
      for (const v of post.variants) {
        expect(isBlocked(checkVariant({ channel: v.channel, caption: v.caption, mediaUrl: post.content.media_url, destinationUrl: url }))).toBe(false);
        expect(formatProblem(v.channel, v.format, [post.content.media_url])).toBeNull();
      }
    }
  });
});

describe('spotlightCaption', () => {
  it('carries the profile link on Facebook and no brackets anywhere', () => {
    const fb = spotlightCaption(p, 'facebook', url);
    expect(fb).toContain(url);
    expect(fb).toContain('What they offer: Beef, Goat and Ram.');
    expect(fb).not.toMatch(/[[\]]/);
  });
  it('does not put an unclickable link in an Instagram caption', () => {
    expect(spotlightCaption(p, 'instagram', url)).not.toContain('https://');
  });
});

describe('house voice', () => {
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  it('Instagram feed: hook first, Link in bio. above the standard hashtags', () => {
    const t = spotlightCaption(p, 'instagram', url, 'feed');
    expect(t.split('\n')[0]).toBe('More than meat.');
    expect(t).toMatch(/Link in bio\.\n\n#NowOpenAfrica #AfricaIsNowOpen #SmallBusiness #ShopLocal$/);
    expect(t).toContain('Tell us in the comments.');
  });
  it('Instagram story is one line with no hashtags', () => {
    const t = spotlightCaption(p, 'instagram', url, 'story');
    expect(t).not.toContain('\n');
    expect(t).not.toContain('#');
  });
  it('Instagram reel carries the follow line', () => {
    expect(spotlightCaption(p, 'instagram', url, 'reel')).toContain('Follow @nowopenafrica on all socials.');
  });
  it('Facebook differs from Instagram and carries a real link', () => {
    const fb = spotlightCaption(p, 'facebook', url, 'feed');
    expect(fb).not.toBe(spotlightCaption(p, 'instagram', url, 'feed'));
    expect(fb).toContain(`See MeatClub NG on NowOpen Africa: ${url}`);
  });
  it('no emoji, the name in full, and the spotlights pillar', () => {
    for (const post of buildBrandSocialPosts(p, { feed, story, reel }, url)) {
      expect(post.content.pillar).toBe('spotlights');
      for (const v of post.variants) {
        expect(v.caption).not.toMatch(emoji);
        expect(v.caption).toContain('NowOpen Africa');
      }
    }
  });
});

describe('profile address in captions', () => {
  it('Instagram names the exact NowOpen address without an unclickable https link', () => {
    const t = spotlightCaption(p, 'instagram', 'https://www.nowopenafrica.com/meatclub', 'feed');
    expect(t).toContain('Find MeatClub NG on NowOpen Africa: nowopenafrica.com/meatclub');
    expect(t).not.toContain('https://');
  });
});
