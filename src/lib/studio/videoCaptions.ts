/** Captions: reading and writing subtitle files, and timing a script by hand. */

import { MIN_CLIP_MS, videoId, type TextClip } from './videoDocument';
import { CAPTION_LOOKS, textStyle } from './videoTitles';

export interface Cue { startMs: number; endMs: number; text: string; words?: { text: string; startMs: number; endMs: number }[] }

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
const ms = (h: string | undefined, m: string, s: string, f: string) => (Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s)) * 1000 + Number(f.padEnd(3, '0'));

/** SRT or WebVTT. Damaged blocks are skipped; styling tags are dropped. */
export function parseSubtitles(raw: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => TIME.test(l));
    if (at < 0) continue;
    const m = TIME.exec(lines[at])!;
    const startMs = ms(m[1], m[2], m[3], m[4]);
    const endMs = ms(m[5], m[6], m[7], m[8]);
    const text = lines.slice(at + 1).join('\n').replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim();
    if (text && endMs > startMs) cues.push({ startMs, endMs, text });
  }
  return cues.sort((a, b) => a.startMs - b.startMs);
}

const two = (n: number, l = 2) => String(Math.floor(n)).padStart(l, '0');
const stamp = (t: number) => `${two(t / 3_600_000)}:${two((t / 60_000) % 60)}:${two((t / 1000) % 60)},${two(t % 1000, 3)}`;
export const toSrt = (cues: Cue[]): string => cues.map((c, i) => `${i + 1}\n${stamp(c.startMs)} --> ${stamp(c.endMs)}\n${c.text}\n`).join('\n');

/** Break a script into short cues: at sentence ends and pauses first, else every `maxWords`. */
export function breakScript(script: string, maxWords = 5): string[] {
  const out: string[] = [];
  for (const part of script.replace(/\s+/g, ' ').trim().split(/(?<=[.!?…;:,])\s+/)) {
    const words = part.split(' ').filter(Boolean);
    /* Even pieces: 6 words at 5 a line is 3 + 3, never 5 + 1. */
    const n = Math.max(1, Math.ceil(words.length / maxWords));
    for (let i = 0; i < n; i++) out.push(words.slice(Math.round((i * words.length) / n), Math.round(((i + 1) * words.length) / n)).join(' '));
  }
  return out.filter(Boolean);
}

/** Time a script across a stretch: longer words take longer, a full stop takes a breath. */
export function timeScript(script: string, startMs: number, endMs: number, maxWords = 5): Cue[] {
  const lines = breakScript(script, maxWords);
  if (!lines.length || endMs - startMs < lines.length * MIN_CLIP_MS) return [];
  const weigh = (w: string) => w.length + 2 + (/[.!?…]$/.test(w) ? 5 : /[,;:]$/.test(w) ? 2 : 0);
  const total = lines.join(' ').split(' ').reduce((a, w) => a + weigh(w), 0);
  const per = (endMs - startMs) / total;
  let at = startMs;
  return lines.map((text) => {
    const from = Math.round(at);
    const words = text.split(' ').map((w) => { const s = Math.round(at); at += weigh(w) * per; return { text: w, startMs: s, endMs: Math.round(at) }; });
    return { startMs: from, endMs: Math.round(at), text, words };
  });
}

/** Cues as caption clips. Overlaps are trimmed, so the track stays legal. */
export function captionClips(cues: Cue[], lookKey = 'pop', frame = { width: 1080, height: 1920 }): TextClip[] {
  const look = CAPTION_LOOKS.find((l) => l.key === lookKey) ?? CAPTION_LOOKS[0];
  const wide = Math.min(1, (frame.height / frame.width) * 0.95);
  const out: TextClip[] = [];
  let last = 0;
  cues.forEach((c, i) => {
    const start = Math.max(last, Math.round(c.startMs));
    const end = Math.min(Math.round(c.endMs), cues[i + 1] ? Math.max(Math.round(cues[i + 1].startMs), start + MIN_CLIP_MS) : Infinity);
    if (end - start < MIN_CLIP_MS) return;
    last = end;
    out.push({
      id: videoId('c'), type: 'text', text: c.text, startMs: start, durationMs: end - start,
      transform: { x: 0.06, y: look.y, w: 0.88, h: 0.14, rotation: 0, opacity: 1 }, style: textStyle({ ...look.style, size: look.style.size * wide }),
      words: c.words?.map((w) => ({ text: w.text, startMs: Math.max(0, Math.round(w.startMs - start)), endMs: Math.max(0, Math.round(w.endMs - start)) })),
    });
  });
  return out;
}
