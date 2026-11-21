import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));

import { linkedVideo } from './media';
import { matchLiveSources, shortcodeOf } from './liveInstagram';

describe('live Instagram sources', () => {
  it('reads the shortcode from post and Reel links', () => {
    expect(shortcodeOf('https://www.instagram.com/reel/DerMGR5MmrL/?igsh=x')).toBe('DerMGR5MmrL');
    expect(shortcodeOf('https://instagram.com/p/C9abc_-1/')).toBe('C9abc_-1');
    expect(shortcodeOf('https://www.instagram.com/meatclubng/')).toBeNull();
  });
  it('matches embeds to the brand’s own posts, video or photo', () => {
    const reel = linkedVideo('https://www.instagram.com/reel/DerMGR5MmrL/')!;
    const other = linkedVideo('https://www.instagram.com/reel/SOMEONEELSE1/')!;
    const out = matchLiveSources([reel, other], [
      { permalink: 'https://www.instagram.com/reel/DerMGR5MmrL/', mediaType: 'VIDEO', mediaUrl: 'https://scontent.cdninstagram.com/v.mp4', thumbnailUrl: 'https://scontent.cdninstagram.com/t.jpg' },
      { permalink: 'https://www.instagram.com/p/PHOTO123/', mediaType: 'IMAGE', mediaUrl: 'https://scontent.cdninstagram.com/i.jpg' },
    ]);
    expect(out[reel.id]).toEqual({ src: 'https://scontent.cdninstagram.com/v.mp4', kind: 'video', poster: 'https://scontent.cdninstagram.com/t.jpg' });
    expect(out[other.id]).toBeUndefined();
  });
  it('ignores posts with neither a file nor a cover', () => {
    const reel = linkedVideo('https://www.instagram.com/reel/DerMGR5MmrL/')!;
    expect(matchLiveSources([reel], [{ permalink: 'https://www.instagram.com/reel/DerMGR5MmrL/', mediaType: 'VIDEO' }])).toEqual({});
  });
  it('shows the cover when Meta withholds a Reel’s file', () => {
    const reel = linkedVideo('https://www.instagram.com/reel/DerMGR5MmrL/')!;
    const out = matchLiveSources([reel], [{ permalink: 'https://www.instagram.com/reel/DerMGR5MmrL/', mediaType: 'VIDEO', thumbnailUrl: 'https://x.cdninstagram.com/t.jpg' }]);
    expect(out[reel.id]).toEqual({ src: 'https://x.cdninstagram.com/t.jpg', kind: 'image', poster: null });
  });
});

describe('TikTok', () => {
  it('uses TikTok’s embed player with every control switched off', () => {
    const v = linkedVideo('https://www.tiktok.com/@shop/video/7301234567890123456')!;
    expect(v.embed?.embedUrl).toMatch(/^https:\/\/www\.tiktok\.com\/player\/v1\/7301234567890123456\?/);
    for (const p of ['controls=0', 'progress_bar=0', 'play_button=0', 'volume_control=0', 'fullscreen_button=0', 'autoplay=1', 'loop=1']) {
      expect(v.embed?.embedUrl).toContain(p);
    }
  });
});

describe('playableVideos', () => {
  it('lists only videos with a file, most engaging first', async () => {
    const { playableVideos } = await import('./liveInstagram');
    const out = playableVideos([
      { permalink: 'a', mediaType: 'VIDEO', mediaUrl: 'https://v/a.mp4', likeCount: 5, commentsCount: 0 },
      { permalink: 'b', mediaType: 'VIDEO', mediaUrl: null, thumbnailUrl: 'https://t/b.jpg', likeCount: 900 },
      { permalink: 'c', mediaType: 'IMAGE', mediaUrl: 'https://i/c.jpg', likeCount: 999 },
      { permalink: 'd', mediaType: 'VIDEO', mediaUrl: 'https://v/d.mp4', likeCount: 2, commentsCount: 10, thumbnailUrl: 'https://t/d.jpg' },
    ]);
    expect(out.map((x) => x.src)).toEqual(['https://v/d.mp4', 'https://v/a.mp4']);
    expect(out[0]).toEqual({ src: 'https://v/d.mp4', kind: 'video', poster: 'https://t/d.jpg' });
  });
});
