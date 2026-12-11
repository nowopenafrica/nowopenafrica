// Browser-side playback and export for motion templates.
//
// Export records the canvas in real time with MediaRecorder, so a 10-second
// template takes about 10 seconds to export and the tab must stay visible
// (browsers slow down timers in background tabs). The output container is
// whatever this browser can record: MP4 (H.264) where supported, otherwise WebM.
//
// Video templates draw the customer's own clip. The clip is an HTMLVideoElement
// kept in step with the template clock: while paused or scrubbing it is seeked
// to the exact moment, while playing it runs natively and is corrected if it
// drifts. Its sound can be recorded into the export.
import { type MotionTemplate, durationOf, shapeOf, withDefaults } from './engine.ts';

export type Images = Record<string, CanvasImageSource | null>;

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Could not read that image.'));
    im.src = url;
  });
}

export function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.loop = false;
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('Could not play that video. Try an MP4 (H.264) file.'));
    v.src = url;
  });
}

/** Paint frame `t` at the canvas' size (the template is scaled to fit). */
export function drawFrame(canvas: HTMLCanvasElement, tpl: MotionTemplate, values: Record<string, string>, img: Images, t: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const sx = canvas.width / tpl.width;
  const sy = canvas.height / tpl.height;
  ctx.setTransform(sx, 0, 0, sy, 0, 0);
  ctx.clearRect(0, 0, tpl.width, tpl.height);
  ctx.save();
  const d = durationOf(tpl, values);
  tpl.render({ ctx, w: tpl.width, h: tpl.height, t: Math.max(0, Math.min(d, t)), d, shape: shapeOf(tpl.width, tpl.height), v: withDefaults(tpl, values), img });
  ctx.restore();
}

/** Where a clip should be at template time `t`: from its start point, looping if shorter. */
function clipTime(v: HTMLVideoElement, start: number, t: number) {
  const len = Math.max(0.1, (v.duration || 0) - start);
  return Number.isFinite(len) && v.duration ? start + (t % len) : start + t;
}

const clipStart = (values: Record<string, string>, key: string) => Math.max(0, parseFloat(values[`${key}Start`] ?? '') || 0);

/** Keep every video field's clip in step with template time `t`. */
export function syncClips(tpl: MotionTemplate, values: Record<string, string>, media: Images, t: number, playing: boolean) {
  for (const f of tpl.fields) {
    if (f.type !== 'video') continue;
    const v = media[f.key] as HTMLVideoElement | null;
    if (!v || !(v instanceof HTMLVideoElement)) continue;
    const local = tpl.clipTime ? tpl.clipTime(f.key, t, durationOf(tpl, values)) : t;
    const target = clipTime(v, clipStart(values, f.key), Math.max(0, local));
    if (playing && local >= 0) {
      if (Math.abs(v.currentTime - target) > 0.3) v.currentTime = target;
      if (v.paused) v.play().catch(() => undefined);
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - target) > 0.04) v.currentTime = target;
    }
  }
}

export function pauseClips(media: Images) {
  for (const m of Object.values(media)) if (m instanceof HTMLVideoElement && !m.paused) m.pause();
}

export interface VideoFormat {
  mime: string;
  ext: 'mp4' | 'webm';
  label: string;
  audio: boolean;
}

const CANDIDATES: VideoFormat[] = [
  { mime: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 + AAC)', audio: true },
  // Chrome without an AAC encoder records H.264 with Opus sound in MP4.
  { mime: 'video/mp4;codecs=avc1.640028,opus', ext: 'mp4', label: 'MP4 (H.264 + Opus)', audio: true },
  { mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4', label: 'MP4 (H.264)', audio: false },
  { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4', label: 'MP4 (H.264)', audio: false },
  { mime: 'video/mp4', ext: 'mp4', label: 'MP4', audio: true },
  { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 + Opus)', audio: true },
  { mime: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM (VP9)', audio: false },
  { mime: 'video/webm;codecs=vp8', ext: 'webm', label: 'WebM (VP8)', audio: false },
  { mime: 'video/webm', ext: 'webm', label: 'WebM', audio: true },
];

/** The best video format this browser can record, or null if it cannot. */
export function videoFormat(withAudio = false): VideoFormat | null {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  if (!('captureStream' in HTMLCanvasElement.prototype)) return null;
  const ok = CANDIDATES.filter((c) => MediaRecorder.isTypeSupported(c.mime));
  return (withAudio ? ok.find((c) => c.audio) : null) ?? ok.find((c) => !c.audio) ?? ok[0] ?? null;
}

/** The first video clip whose sound should go into the export, if any. */
export function soundClip(tpl: MotionTemplate, values: Record<string, string>, media: Images) {
  const choice = values.sound ?? tpl.fields.find((f) => f.key === 'sound')?.default ?? '';
  if (choice === 'Silent') return null;
  // Multi-clip templates name the clip: "Sound from clip 2".
  const n = /clip (\d+)/i.exec(choice)?.[1];
  if (n && media[`clip${n}`] instanceof HTMLVideoElement) return media[`clip${n}`] as HTMLVideoElement;
  const f = tpl.fields.find((x) => x.type === 'video' && media[x.key] instanceof HTMLVideoElement);
  return f ? (media[f.key] as HTMLVideoElement) : null;
}

const audioRoutes = new WeakMap<HTMLVideoElement, { ctx: AudioContext; dest: MediaStreamAudioDestinationNode }>();

export async function recordVideo(
  tpl: MotionTemplate,
  values: Record<string, string>,
  img: Images,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<{ blob: Blob; format: VideoFormat }> {
  const clipWithSound = soundClip(tpl, values, img);
  const format = videoFormat(!!clipWithSound);
  if (!format) throw new Error('This browser cannot record video. Try a recent Chrome, Edge, Firefox or Safari.');
  const d = durationOf(tpl, values);
  const canvas = document.createElement('canvas');
  canvas.width = tpl.width;
  canvas.height = tpl.height;

  // Put every clip at its start before recording begins.
  syncClips(tpl, values, img, 0, false);
  await Promise.all(
    Object.values(img).map((m) =>
      m instanceof HTMLVideoElement && m.seeking ? new Promise((r) => m.addEventListener('seeked', r, { once: true })) : null,
    ),
  );
  drawFrame(canvas, tpl, values, img, 0);

  const stream = canvas.captureStream(tpl.fps);
  if (clipWithSound && format.audio) {
    // Route the clip's sound into the recording only (not to the speakers).
    let route = audioRoutes.get(clipWithSound);
    if (!route) {
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaElementSource(clipWithSound).connect(dest);
      route = { ctx, dest };
      audioRoutes.set(clipWithSound, route);
    }
    await route.ctx.resume();
    clipWithSound.muted = false;
    route.dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
  }
  const pixels = tpl.width * tpl.height;
  const recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: pixels >= 1920 * 1080 ? 12_000_000 : 8_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  return new Promise((resolve, reject) => {
    let raf = 0;
    let start = 0;
    const finish = () => {
      cancelAnimationFrame(raf);
      stream.getVideoTracks().forEach((tr) => tr.stop());
      pauseClips(img);
      if (clipWithSound) clipWithSound.muted = true;
    };
    recorder.onstop = () => {
      finish();
      if (signal?.aborted) return reject(new DOMException('Export cancelled', 'AbortError'));
      resolve({ blob: new Blob(chunks, { type: format.mime.split(';')[0] }), format });
    };
    recorder.onerror = (e) => {
      finish();
      reject((e as unknown as { error?: Error }).error ?? new Error('Recording failed'));
    };
    signal?.addEventListener('abort', () => recorder.state !== 'inactive' && recorder.stop());

    const tick = (now: number) => {
      if (!start) start = now;
      const t = (now - start) / 1000;
      syncClips(tpl, values, img, Math.min(t, d), true);
      drawFrame(canvas, tpl, values, img, t);
      onProgress(Math.min(1, t / d));
      // Hold the final frame briefly so the last moment is not cut off.
      if (t >= d + 0.15) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    recorder.start(250);
    raf = requestAnimationFrame(tick);
  });
}

export function stillImage(tpl: MotionTemplate, values: Record<string, string>, img: Images, t: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = tpl.width;
  canvas.height = tpl.height;
  drawFrame(canvas, tpl, values, img, t);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png'));
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
