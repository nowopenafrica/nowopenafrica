// Browser-side playback and export for motion templates.
//
// Export records the canvas in real time with MediaRecorder, so a 10-second
// template takes about 10 seconds to export and the tab must stay visible
// (browsers slow down timers in background tabs). The output container is
// whatever this browser can record: MP4 (H.264) where supported, otherwise WebM.
import { type MotionTemplate, withDefaults } from './engine.ts';

export type Images = Record<string, CanvasImageSource | null>;

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Could not read that image.'));
    im.src = url;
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
  tpl.render({ ctx, w: tpl.width, h: tpl.height, t: Math.max(0, Math.min(tpl.duration, t)), d: tpl.duration, v: withDefaults(tpl, values), img });
  ctx.restore();
}

export interface VideoFormat {
  mime: string;
  ext: 'mp4' | 'webm';
  label: string;
}

const CANDIDATES: VideoFormat[] = [
  { mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4', label: 'MP4 (H.264)' },
  { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4', label: 'MP4 (H.264)' },
  { mime: 'video/mp4', ext: 'mp4', label: 'MP4' },
  { mime: 'video/webm;codecs=vp9', ext: 'webm', label: 'WebM (VP9)' },
  { mime: 'video/webm;codecs=vp8', ext: 'webm', label: 'WebM (VP8)' },
  { mime: 'video/webm', ext: 'webm', label: 'WebM' },
];

/** The best video format this browser can record, or null if it cannot. */
export function videoFormat(): VideoFormat | null {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  if (!('captureStream' in HTMLCanvasElement.prototype)) return null;
  return CANDIDATES.find((c) => MediaRecorder.isTypeSupported(c.mime)) ?? null;
}

export async function recordVideo(
  tpl: MotionTemplate,
  values: Record<string, string>,
  img: Images,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<{ blob: Blob; format: VideoFormat }> {
  const format = videoFormat();
  if (!format) throw new Error('This browser cannot record video. Try a recent Chrome, Edge, Firefox or Safari.');
  const canvas = document.createElement('canvas');
  canvas.width = tpl.width;
  canvas.height = tpl.height;
  drawFrame(canvas, tpl, values, img, 0);

  const stream = canvas.captureStream(tpl.fps);
  const pixels = tpl.width * tpl.height;
  const recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: pixels >= 1920 * 1080 ? 12_000_000 : 8_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  return new Promise((resolve, reject) => {
    let raf = 0;
    let start = 0;
    const finish = () => {
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((tr) => tr.stop());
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
      drawFrame(canvas, tpl, values, img, t);
      onProgress(Math.min(1, t / tpl.duration));
      // Hold the final frame briefly so the last moment is not cut off.
      if (t >= tpl.duration + 0.15) {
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
