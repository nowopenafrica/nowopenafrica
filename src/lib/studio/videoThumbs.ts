/** Waveforms and filmstrips for the timeline. Made once per file, one file at a time, in the background. */

import { useEffect, useState } from 'react';
import { decodeMono, peaks, sampleFrames } from './videoAnalysis';
import { localBlob } from './videoLocalStore';
import { soundBlob } from './soundLibrary';
import type { VideoAsset } from './videoDocument';

export const PEAK_MS = 20;
export interface Strip { canvas: HTMLCanvasElement; stepMs: number; count: number; w: number; h: number; done: number }

const waves = new Map<string, Float32Array | null>();
const strips = new Map<string, Strip | null>();
const waiting = new Set<string>();
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
let queue: Promise<unknown> = Promise.resolve();
const later = (key: string, job: () => Promise<void>) => {
  if (waiting.has(key)) return;
  waiting.add(key);
  queue = queue.then(job).catch(() => undefined).then(() => { waiting.delete(key); tell(); });
};

/** The bytes of a file: from memory when we hold it, else from storage. */
export async function assetBytes(a: VideoAsset, urlFor: (path: string) => string): Promise<ArrayBuffer | null> {
  const held = a.builtin ? soundBlob(a.builtin) : a.path ? localBlob(a.path) : null;
  if (held) return held.arrayBuffer();
  if (!a.path) return null;
  const r = await fetch(urlFor(a.path));
  return r.ok ? r.arrayBuffer() : null;
}

const keyOf = (a: VideoAsset | undefined) => a?.builtin ?? a?.path ?? '';

function useTick() { const [, set] = useState(0); useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []); }

export function useWaveform(a: VideoAsset | undefined, urlFor: (path: string) => string, on = true): Float32Array | null {
  useTick();
  const key = keyOf(a);
  useEffect(() => {
    if (!on || !a || !key || a.kind === 'image' || waves.has(key)) return;
    later(`w:${key}`, async () => {
      waves.set(key, null);
      const bytes = await assetBytes(a, urlFor);
      const d = bytes && await decodeMono(bytes);
      if (d) waves.set(key, peaks(d.samples, d.rate, PEAK_MS));
    });
  }, [a, key, on, urlFor]);
  return waves.get(key) ?? null;
}

export function useFilmstrip(a: VideoAsset | undefined, urlFor: (path: string) => string): Strip | null {
  useTick();
  const key = keyOf(a);
  useEffect(() => {
    if (!a || !key || a.kind === 'audio' || a.link && !a.path || strips.has(key)) return;
    later(`s:${key}`, async () => {
      strips.set(key, null);
      const h = 54;
      const w = Math.max(24, Math.min(110, Math.round((h * (a.width ?? 16)) / (a.height ?? 9))));
      const dur = a.kind === 'image' ? 0 : a.durationMs ?? 0;
      const count = a.kind === 'image' ? 1 : Math.max(1, Math.min(40, Math.ceil(dur / 1000)));
      const canvas = document.createElement('canvas');
      canvas.width = w * count;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      const strip: Strip = { canvas, stepMs: count > 1 ? dur / count : Infinity, count, w, h, done: 0 };
      const url = urlFor(a.path!);
      if (a.kind === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = url; });
        const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        ctx.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
        strip.done = 1;
        strips.set(key, strip);
        return;
      }
      await sampleFrames(url, Array.from({ length: count }, (_, i) => i * strip.stepMs + Math.min(100, strip.stepMs / 2)), w, h, {
        onFrame: (c, _ms, i) => { ctx.drawImage(c, i * w, 0); strip.done = i + 1; strips.set(key, strip); if (i % 4 === 0) tell(); },
      });
    });
  }, [a, key, urlFor]);
  return strips.get(key) ?? null;
}
