/**
 * Instagram posts played as their own files in the preview, so they autoplay
 * with no player chrome. Meta's file addresses are signed and expire within
 * days, and its terms do not allow storing them: they are fetched fresh when a
 * spotlight opens, held in memory only, and never written to the project.
 * Only the brand's own recent posts (the ones its handle returns) resolve;
 * anything else keeps Instagram's embedded player.
 */
import { supabase } from '../supabase';
import type { MediaItem } from './types';

export interface LiveSource { src: string; kind: 'video' | 'image'; poster: string | null }

/** The shortcode in an Instagram post or Reel link. */
export function shortcodeOf(url: string | null | undefined): string | null {
  const m = String(url ?? '').match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : null;
}

/** Map Instagram embed items to playable files from the brand's recent posts. */
export function matchLiveSources(
  media: MediaItem[],
  posts: Array<{ permalink: string | null; mediaType?: string | null; mediaUrl?: string | null; thumbnailUrl?: string | null }>,
): Record<string, LiveSource> {
  const byCode = new Map<string, LiveSource>();
  for (const post of posts) {
    const code = shortcodeOf(post.permalink);
    if (!code) continue;
    const video = (post.mediaType ?? '').toUpperCase() === 'VIDEO';
    if (post.mediaUrl) byCode.set(code, { src: post.mediaUrl, kind: video ? 'video' : 'image', poster: post.thumbnailUrl ?? null });
    // Meta withholds the file of some Reels (licensed music): show their own cover cleanly instead of a player.
    else if (post.thumbnailUrl) byCode.set(code, { src: post.thumbnailUrl, kind: 'image', poster: null });
  }
  const out: Record<string, LiveSource> = {};
  for (const m of media) {
    if (m.embed?.platform !== 'instagram') continue;
    const hit = byCode.get(m.embed.id) ?? byCode.get(shortcodeOf(m.embed.originalUrl) ?? '');
    if (hit) out[m.id] = hit;
  }
  return out;
}

export async function resolveLiveInstagram(handle: string, media: MediaItem[]): Promise<Record<string, LiveSource>> {
  if (!media.some((m) => m.embed?.platform === 'instagram')) return {};
  const { data, error } = await supabase.functions.invoke('extract-instagram', { body: { handle, mediaLimit: 25, liveMedia: true } });
  if (error || !data?.ok) return {};
  return matchLiveSources(media, (data.profile?.media ?? []) as Parameters<typeof matchLiveSources>[1]);
}
