/**
 * One spotlight to an MP4, the same way everywhere: the export panel, the
 * public page and the Autopilot's bulk download.
 *
 * The cover and end card are drawn by the caller (they are DOM layouts) and
 * passed in as PNGs. The business's own video goes in with its sound: a stored
 * file when there is one, else the Instagram post's file passed through our
 * server for this one export (never stored).
 */
import { supabase } from '../../../lib/supabase';
import type { LiveSource } from '../../../lib/spotlight/liveInstagram';
import { SPOTLIGHT_FORMATS, type ImageFormat, type VideoSeconds } from '../../../lib/spotlight/formats';
import { publicUrl } from '../../../lib/spotlight/store';
import type { MediaItem, SpotlightProject } from '../../../lib/spotlight/types';
import { isVideoFile, newMedia } from '../../../lib/spotlight/media';
import { spotlightToVideo, type SpotlightStills } from '../../../lib/spotlight/video';
import { checkExport, exportVideo } from '../../../lib/studio/videoExport';
import { supportsMp4 } from './exportRun';
import type { MeasuredText } from './measureText';

export interface RenderMp4 {
  project: SpotlightProject;
  format: ImageFormat;
  seconds: VideoSeconds;
  cover: Blob;
  end: Blob;
  /** Storage paths of the cover and end card, when the caller stored them; else they stay in memory. */
  stored?: { cover: string; end: string } | null;
  liveSources?: Record<string, LiveSource>;
  /** The account's other playable Instagram videos, tried when the featured post has no file. */
  alternates?: LiveSource[];
  /** The full spotlight page, held before the outro. Defaults to the cover. */
  details?: Blob | null;
  /** Where the canvas fitted the headline; the animated headline is drawn exactly there. */
  headline?: MeasuredText | null;
  say?: (s: string | null) => void;
  progress?: (fraction: number) => void;
  note?: (message: string) => void;
}

export async function renderSpotlightMp4(o: RenderMp4): Promise<Blob> {
  if (!supportsMp4()) throw new Error('This browser cannot make MP4 files. Use Chrome or Edge.');
  const say = o.say ?? (() => undefined);
  const note = o.note ?? (() => undefined);
  const local: Record<string, string> = {};
  const held: Record<string, Blob> = {};
  try {
    const src = await withBestVideo(o.project, { live: o.liveSources, alternates: o.alternates }, local, held, say, note);
    let stillPaths: SpotlightStills = o.stored ?? { cover: `local:cover-${o.format}`, end: `local:end-${o.format}` };
    if (!o.stored) {
      local[stillPaths.cover] = URL.createObjectURL(o.cover);
      local[stillPaths.end] = URL.createObjectURL(o.end);
    }
    if (o.details) {
      stillPaths = { ...stillPaths, details: `local:details-${o.format}` };
      local[stillPaths.details as string] = URL.createObjectURL(o.details);
    }
    if (o.headline) stillPaths = { ...stillPaths, headline: o.headline };
    const doc = spotlightToVideo(src, o.format, o.seconds, stillPaths);
    const opts = { format: 'mp4' as const, shortSide: 0, fps: 30, quality: 'standard' as const, includeAudio: doc.tracks.some((t) => t.clips.some((c) => c.type === 'media' && doc.assets[c.assetId]?.kind === 'video')) };
    const problems = checkExport(doc, opts, { webCodecs: supportsMp4(), mediaRecorder: typeof MediaRecorder !== 'undefined' });
    if (problems.blocking.length) throw new Error(problems.blocking.join(' '));
    for (const w of problems.warnings) note(w);
    say(`Rendering the ${o.seconds}-second ${SPOTLIGHT_FORMATS[o.format].label.toLowerCase()} video…`);
    const out = await exportVideo(doc, opts, { urlFor: (path) => local[path] ?? publicUrl(path), blobFor: (path) => held[path], onProgress: (fr) => o.progress?.(fr) });
    for (const n of out.notes) note(n);
    return out.blob;
  } finally {
    for (const u of Object.values(local)) URL.revokeObjectURL(u);
  }
}

/** Size and length of a video file, or null when the browser cannot read it. */
function probe(src: string, cors = false) {
  return new Promise<{ w: number; h: number; ms: number } | null>((res) => {
    const v = document.createElement('video');
    if (cors) v.crossOrigin = 'anonymous';
    v.preload = 'metadata'; v.muted = true;
    const t = setTimeout(() => res(null), 15_000);
    v.onloadedmetadata = () => { clearTimeout(t); res(v.videoWidth ? { w: v.videoWidth, h: v.videoHeight, ms: Math.round((v.duration || 0) * 1000) } : null); };
    v.onerror = () => { clearTimeout(t); res(null); };
    v.src = src;
  });
}

/** One Instagram video file through our server (never stored), held for this export. */
async function fetchInstagramVideo(src: string): Promise<Blob | null> {
  const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'video', url: src } });
  if (error || !(data instanceof Blob) || data.size < 1000) return null;
  return new Blob([data], { type: 'video/mp4' });
}

/**
 * The business's own video, put into the MP4 with its sound, from the best
 * source there is:
 *   1. a video file uploaded to this spotlight;
 *   2. a clip the owner put in their NowOpen gallery;
 *   3. the Instagram post the spotlight features;
 *   4. their other recent Instagram videos, most engaging first (Meta withholds
 *      the file of some Reels, and a featured photo post has no video at all);
 * and only then their photos. Instagram files pass through our server for this
 * one export and are never stored.
 */
export async function withBestVideo(
  p: SpotlightProject,
  opts: { live?: Record<string, LiveSource>; alternates?: LiveSource[] },
  local: Record<string, string>, held: Record<string, Blob>, say: (s: string | null) => void,
  note: (message: string) => void = () => undefined,
): Promise<SpotlightProject> {
  if (p.media.some((m) => m.kind === 'video' && !m.embed && (m.storagePath || m.url))) return p; // their own file leads
  const embeds = p.media.filter((m) => m.kind === 'video' && m.embed);
  const withoutEmbeds = { ...p, media: p.media.filter((m) => !(m.kind === 'video' && m.embed)) };
  const place = (item: MediaItem, dims: { w: number; h: number; ms: number }): SpotlightProject => ({
    ...withoutEmbeds,
    media: [{ ...item, width: dims.w || item.width, height: dims.h || item.height, durationMs: dims.ms || item.durationMs }, ...withoutEmbeds.media],
  });

  // 2. The owner's own clip on their NowOpen listing.
  if (p.businessId) {
    say('Looking for the business’s own video…');
    const { data, error } = await supabase.from('business_gallery').select('image_url,content_status')
      .eq('business_id', p.businessId).eq('content_status', 'owner_confirmed').range(0, 59);
    const clip = error ? null : ((data ?? []) as Array<{ image_url: string | null }>).map((r) => r.image_url).find((u): u is string => isVideoFile(u));
    if (clip) {
      const dims = await probe(clip, true);
      if (dims) return place(newMedia({ role: 'video', kind: 'video', provenance: 'listing', url: clip, note: 'Their own video from their NowOpen listing' }), dims);
    }
  }

  // 3 and 4. Instagram: the featured post, then their other playable videos.
  const featured = embeds.map((e) => opts.live?.[e.id]).filter((ls): ls is LiveSource => !!ls && ls.kind === 'video' && !!ls.src);
  const tries = [...featured, ...(opts.alternates ?? []).filter((a) => !featured.some((f) => f.src === a.src))].slice(0, 4);
  for (let i = 0; i < tries.length; i++) {
    say(i === 0 && featured.length ? 'Fetching the video from Instagram…' : 'Trying another of their Instagram videos…');
    const blob = await fetchInstagramVideo(tries[i].src);
    if (!blob) continue;
    const path = `local:video-${i}`;
    local[path] = URL.createObjectURL(blob);
    held[path] = blob;
    const dims = await probe(local[path]);
    if (!dims) continue;
    if (i > 0 || !featured.length) note('The featured post had no video file, so the MP4 uses another of their recent Instagram videos.');
    return place(newMedia({ role: 'video', kind: 'video', provenance: 'platform_link', storagePath: path, note: 'Their Instagram video (for this export only)' }), dims);
  }

  if (embeds.length || tries.length) note('Instagram does not share a video file for their recent posts, so the MP4 uses the photos. Upload the video file to include it.');
  return withoutEmbeds;
}
