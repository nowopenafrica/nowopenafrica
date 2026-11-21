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
import type { SpotlightProject } from '../../../lib/spotlight/types';
import { spotlightToVideo } from '../../../lib/spotlight/video';
import { checkExport, exportVideo } from '../../../lib/studio/videoExport';
import { supportsMp4 } from './exportRun';

export interface RenderMp4 {
  project: SpotlightProject;
  format: ImageFormat;
  seconds: VideoSeconds;
  cover: Blob;
  end: Blob;
  /** Storage paths of the cover and end card, when the caller stored them; else they stay in memory. */
  stored?: { cover: string; end: string } | null;
  liveSources?: Record<string, LiveSource>;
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
    const src = await withInstagramVideo(o.project, o.liveSources, local, held, say, note);
    let stillPaths = o.stored ?? null;
    if (!stillPaths) {
      stillPaths = { cover: `local:cover-${o.format}`, end: `local:end-${o.format}` };
      local[stillPaths.cover] = URL.createObjectURL(o.cover);
      local[stillPaths.end] = URL.createObjectURL(o.end);
    }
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

/**
 * The Instagram video shown in the preview, put into the MP4 with its sound.
 *
 * The browser may not read Instagram's files itself, so the spotlight-public
 * function passes the post's own file through (nothing is stored). It lives in
 * memory for this one export. When Instagram does not share a post's file
 * (it withholds some Reels), the MP4 falls back to the photos and says so.
 */
export async function withInstagramVideo(
  p: SpotlightProject, live: Record<string, LiveSource> | undefined,
  local: Record<string, string>, held: Record<string, Blob>, say: (s: string | null) => void,
  note: (message: string) => void = () => undefined,
): Promise<SpotlightProject> {
  if (p.media.some((m) => m.kind === 'video' && !m.embed && m.storagePath)) return p; // their own file leads
  const embed = p.media.find((m) => m.kind === 'video' && m.embed);
  if (!embed) return p;
  const withoutEmbeds = { ...p, media: p.media.filter((m) => !(m.kind === 'video' && m.embed)) };
  const source = live?.[embed.id];
  if (!source || source.kind !== 'video' || !source.src) {
    note('Instagram does not share this post’s video file, so the MP4 uses the photos. Upload the video file to include it.');
    return withoutEmbeds;
  }
  say('Fetching the video from Instagram…');
  const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'video', url: source.src } });
  if (error || !(data instanceof Blob) || data.size < 1000) {
    note(`The video could not be added (${error?.message ?? 'no file'}), so the MP4 uses the photos.`);
    return withoutEmbeds;
  }
  const blob = data.type ? data : new Blob([data], { type: 'video/mp4' });
  const path = `local:video-${embed.id}`;
  local[path] = URL.createObjectURL(blob);
  held[path] = blob;
  const dims = await new Promise<{ w: number; h: number; ms: number } | null>((res) => {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => res({ w: v.videoWidth, h: v.videoHeight, ms: Math.round((v.duration || 0) * 1000) });
    v.onerror = () => res(null);
    v.src = local[path];
  });
  if (!dims) { note('The video file from Instagram could not be read, so the MP4 uses the photos.'); return withoutEmbeds; }
  return {
    ...p,
    media: p.media.map((m) => (m.id === embed.id
      ? { ...m, embed: null, url: null, storagePath: path, width: dims.w || m.width, height: dims.h || m.height, durationMs: dims.ms || m.durationMs }
      : m)),
  };
}

