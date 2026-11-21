/**
 * The business's own video file, uploaded with their permission. It goes into
 * the MP4 with its sound, plays in the preview, and — when the spotlight has
 * no still yet — gives one: a frame is captured from it and saved as the main
 * photo, so the PNG and PDF work from the same single upload.
 */
import { supabase } from '../../../lib/supabase';
import { checkMediaFile, probeMedia } from '../../../lib/studio/videoAssets';
import { newMedia } from '../../../lib/spotlight/media';
import { logEvent, publicUrl, uploadSpotlightFile } from '../../../lib/spotlight/store';
import type { MediaItem } from '../../../lib/spotlight/types';

/** A JPEG of the frame about a second in (or a third of the way, for short clips). Null when it cannot be read. */
export function captureFrame(url: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.preload = 'auto';
    v.playsInline = true;
    const done = (b: Blob | null) => { v.removeAttribute('src'); v.load(); resolve(b); };
    const timer = setTimeout(() => done(null), 20_000);
    v.onerror = () => { clearTimeout(timer); done(null); };
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 3) / 3); };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        c.width = v.videoWidth; c.height = v.videoHeight;
        const g = c.getContext('2d');
        if (!g || !c.width) { clearTimeout(timer); done(null); return; }
        g.drawImage(v, 0, 0);
        c.toBlob((b) => { clearTimeout(timer); done(b); }, 'image/jpeg', 0.92);
      } catch {
        clearTimeout(timer); done(null);
      }
    };
    v.src = url;
  });
}

export interface VideoUpload { video: MediaItem; still: MediaItem | null; error: string | null }

export async function uploadBusinessVideo(projectId: string, file: File, wantStill: boolean, note?: string | null): Promise<VideoUpload | { error: string }> {
  const check = checkMediaFile(file);
  if (!check.ok) return { error: check.reason };
  if (check.kind !== 'video') return { error: 'Choose a video file (MP4, MOV or WebM).' };
  const facts = await probeMedia(file, 'video').catch(() => ({} as { width?: number; height?: number; durationMs?: number }));
  const up = await uploadSpotlightFile(projectId, file, file.name, file.type);
  if (up.error || !up.path) return { error: `Upload failed: ${up.error?.message ?? 'unknown error'}` };
  const { data: who, error: whoErr } = await supabase.auth.getUser();
  const addedBy = whoErr ? null : who?.user?.id ?? null;
  const video = newMedia({
    role: 'video', kind: 'video', provenance: 'business_supplied', storagePath: up.path,
    width: facts.width ?? null, height: facts.height ?? null, durationMs: facts.durationMs ?? null,
    note: note?.trim() || 'Video file supplied by the business', addedBy,
  });
  let still: MediaItem | null = null;
  let error: string | null = null;
  if (wantStill) {
    const frame = await captureFrame(publicUrl(up.path));
    if (frame) {
      const s = await uploadSpotlightFile(projectId, frame, 'frame.jpg', 'image/jpeg');
      if (s.path) {
        still = newMedia({
          role: 'hero', kind: 'image', provenance: 'business_supplied', storagePath: s.path,
          width: facts.width ?? null, height: facts.height ?? null, posterOf: video.id, note: 'Frame from the business’s video', addedBy,
        });
      } else error = `The video was added, but its frame could not be saved: ${s.error?.message ?? 'unknown error'}`;
    } else error = 'The video was added, but a frame could not be taken from it. Add a photo for the image files.';
  }
  const ev = await logEvent(projectId, 'media_added', { kind: 'video', path: up.path, provenance: 'business_supplied', still: !!still });
  if (ev.error) error = error ? `${error} (Activity log: ${ev.error.message})` : `Activity log: ${ev.error.message}`;
  return { video, still, error };
}
