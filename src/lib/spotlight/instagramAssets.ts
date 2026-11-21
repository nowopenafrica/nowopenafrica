/**
 * A business's own Instagram pictures, made ready for the image files and MP4.
 *
 * The browser may not read Instagram's servers (CSP), and the image downloads
 * need pictures they can draw. So the spotlight-public function passes the
 * file through (never stored) and it is held here as a data: image for this
 * session only. Used by the public page and by the Autopilot's bulk download.
 */
import { supabase } from '../supabase';
import { matchLiveSources, playableVideos, type LiveSource } from './liveInstagram';
import { newMedia, setHero } from './media';
import type { MediaItem, SpotlightProject } from './types';

/** An Instagram image as a data: URL, through our server. */
export async function instagramImage(url: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'image', url } });
  if (error || !(data instanceof Blob) || data.size < 200) return null;
  const typed = data.type.startsWith('image/') ? data : new Blob([data], { type: 'image/jpeg' });
  return new Promise<string | null>((res) => {
    const r = new FileReader();
    r.onload = () => res(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => res(null);
    r.readAsDataURL(typed);
  });
}

export const imageSize = (src: string) => new Promise<{ w: number; h: number } | null>((res) => {
  const i = new Image();
  i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
  i.onerror = () => res(null);
  i.src = src;
});

const STORAGE_LOGO = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\//i;

/** The listing's uploaded logo, else the Instagram profile picture. */
export async function brandLogo(listingLogo: string | null | undefined, profilePictureUrl: string | null | undefined): Promise<MediaItem | null> {
  if (listingLogo && STORAGE_LOGO.test(listingLogo)) {
    return newMedia({ role: 'logo', kind: 'image', provenance: 'listing', url: listingLogo, note: 'Logo from their NowOpen listing' });
  }
  if (!profilePictureUrl) return null;
  const url = await instagramImage(profilePictureUrl);
  return url ? newMedia({ role: 'logo', kind: 'image', provenance: 'platform_link', url, width: 320, height: 320, note: 'Their Instagram profile picture' }) : null;
}

/** The post's cover frame as the still for the image files, when the spotlight has no photo. */
export async function coverStill(media: MediaItem[], live: Record<string, LiveSource>): Promise<MediaItem[]> {
  if (media.some((m) => m.role === 'hero' && m.kind === 'image')) return media;
  const embed = media.find((m) => m.kind === 'video' && m.embed?.platform === 'instagram');
  if (!embed) return media;
  const ls = live[embed.id];
  const frame = ls ? (ls.kind === 'video' ? ls.poster : ls.src) : null;
  const data = frame ? await instagramImage(frame) : null;
  if (!data) return media;
  const size = await imageSize(data);
  const still = newMedia({ role: 'hero', kind: 'image', provenance: 'platform_link', url: data, width: size?.w ?? null, height: size?.h ?? null, posterOf: embed.id, note: 'Cover frame of their Instagram post' });
  return setHero([...media, still], still.id);
}

/**
 * An Autopilot spotlight made ready to export: the live Instagram files behind
 * its post, its logo, and the cover-frame still. One Instagram look-up.
 */
export async function readyForExport(p: SpotlightProject, listingLogo: string | null): Promise<{ project: SpotlightProject; live: Record<string, LiveSource>; alternates: LiveSource[] }> {
  let live: Record<string, LiveSource> = {};
  let alternates: LiveSource[] = [];
  let picture: string | null = null;
  if (p.instagramHandle) {
    const { data, error } = await supabase.functions.invoke('extract-instagram', { body: { handle: p.instagramHandle, mediaLimit: 25, liveMedia: true } });
    if (!error && data?.ok) {
      live = matchLiveSources(p.media, (data.profile?.media ?? []) as Parameters<typeof matchLiveSources>[1]);
      alternates = playableVideos((data.profile?.media ?? []) as Parameters<typeof playableVideos>[0]);
      picture = (data.profile?.profilePictureUrl as string | undefined) ?? null;
    }
  }
  let media = p.media;
  if (!media.some((m) => m.role === 'logo')) {
    const logo = await brandLogo(listingLogo, picture);
    if (logo) media = [...media, logo];
  }
  media = await coverStill(media, live);
  return { project: { ...p, media }, live, alternates };
}
