/**
 * Quick Edit: files and a few answers in, a finished, fully editable first
 * cut out. Rules, not a model (founder decision, 2026-12-20), so it is instant,
 * free and the same every time. The result is an ordinary project.
 */

import { addSound } from './videoAssistant';
import { joinAll, placeClips } from './videoArrange';
import { applyMotion } from './videoKeyframes';
import { SOUNDS } from './soundLibrary';
import { TITLE_PRESETS, titleClips } from './videoTitles';
import { captionClips, timeScript } from './videoCaptions';
import { blankTrack, blankVideoDocument, videoDurationMs, videoId, type Clip, type MediaClip, type TransitionType, type VideoAsset, type VideoDocument } from './videoDocument';

export type QuickPurpose = 'reel' | 'tiktok' | 'short' | 'ad' | 'product' | 'intro' | 'event' | 'promo';
export type QuickStyle = 'clean' | 'bold' | 'cinematic' | 'afro' | 'warm';
export const QUICK_PURPOSES: Record<QuickPurpose, { label: string; seconds: number; w: number; h: number; pace: number }> = {
  reel: { label: 'Instagram Reel', seconds: 20, w: 1080, h: 1920, pace: 2400 },
  tiktok: { label: 'TikTok', seconds: 15, w: 1080, h: 1920, pace: 1800 },
  short: { label: 'YouTube Short', seconds: 30, w: 1080, h: 1920, pace: 2600 },
  ad: { label: 'Business ad', seconds: 30, w: 1080, h: 1920, pace: 3000 },
  product: { label: 'Product showcase', seconds: 20, w: 1080, h: 1350, pace: 3200 },
  intro: { label: 'Brand intro', seconds: 8, w: 1920, h: 1080, pace: 2200 },
  event: { label: 'Event highlights', seconds: 30, w: 1080, h: 1920, pace: 2000 },
  promo: { label: 'Promo campaign', seconds: 15, w: 1080, h: 1920, pace: 2200 },
};
export const QUICK_STYLES: Record<QuickStyle, { label: string; note: string; filter?: string; join: TransitionType; ms: number; music: string; title: string; motion: string[]; sfx: string; caption: string }> = {
  clean: { label: 'Clean', note: 'Dissolves, calm music, clear type', filter: 'product', join: 'dissolve', ms: 500, music: 'music:clean-steps', title: 'clean-head', motion: ['push-in', 'pull-out'], sfx: 'sfx:whoosh-soft', caption: 'box' },
  bold: { label: 'Bold', note: 'Fast whips, big words, fast music', join: 'whip', ms: 350, music: 'music:go-time', title: 'big-offer', motion: ['push-in', 'pan'], sfx: 'sfx:whoosh-fast', caption: 'loud' },
  cinematic: { label: 'Cinematic', note: 'Film colour, slow camera, wide titles', filter: 'cinema', join: 'dip-black', ms: 700, music: 'music:wide-shot', title: 'film-title', motion: ['push-in', 'pan', 'pull-out'], sfx: 'sfx:impact-soft', caption: 'plain' },
  afro: { label: 'Afro groove', note: 'Pushes on a groove, warm colour', filter: 'sunset', join: 'push-left', ms: 350, music: 'music:market-day', title: 'new-in', motion: ['push-in', 'pull-out'], sfx: 'sfx:whoosh-fast', caption: 'pop' },
  warm: { label: 'Warm', note: 'Light leaks, hopeful music', filter: 'harmattan', join: 'light-leak', ms: 600, music: 'music:first-light', title: 'clean-head', motion: ['pull-out', 'push-in'], sfx: 'sfx:whoosh-soft', caption: 'box' },
};

export interface QuickMedia { assetId: string; asset: VideoAsset }
export interface QuickAnswers {
  purpose: QuickPurpose; style: QuickStyle; width: number; height: number; seconds: number;
  headline: string; support: string; cta: string; script: string; title: string;
  accent?: string; logo?: QuickMedia; music: boolean; clipSound: boolean;
}

/**
 * How the time is shared. Footage never plays past its own end; what one short
 * clip cannot fill goes to the others. With little material the pictures come
 * round again, each time from a different part of the clip.
 */
export function shareTime(media: QuickMedia[], totalMs: number, paceMs: number): { m: QuickMedia; ms: number; inMs: number }[] {
  if (!media.length) return [];
  const shots = Math.max(media.length, Math.min(40, Math.round(totalMs / paceMs)));
  const used = new Map<string, number>();
  const out: { m: QuickMedia; ms: number; inMs: number }[] = [];
  let left = totalMs;
  for (let i = 0; i < shots * 3 && left >= 100; i++) {
    const m = media[i % media.length];
    const len = m.asset.kind === 'video' ? m.asset.durationMs ?? 5000 : Infinity;
    const fair = Math.round(left / Math.max(1, shots - i));
    const from = used.get(m.assetId) ?? 0;
    const inMs = Number.isFinite(len) ? (from + 600 > len ? 0 : from) : 0;
    let ms = Math.min(fair, Number.isFinite(len) ? len - inMs : fair, left);
    /* No sliver at the end. */
    if (left - ms < 600 && (len === Infinity || len - inMs >= left)) ms = left;
    if (ms < 100) continue;
    used.set(m.assetId, inMs + ms);
    out.push({ m, ms, inMs });
    left -= ms;
  }
  return out;
}

export function buildQuickEdit(media: QuickMedia[], a: QuickAnswers): VideoDocument {
  const st = QUICK_STYLES[a.style];
  const total = a.seconds * 1000;
  const doc0 = blankVideoDocument(a.width, a.height, 30, a.title || a.headline || QUICK_PURPOSES[a.purpose].label);
  const video = { ...blankTrack('video', 'Video 1') };
  let doc: VideoDocument = { ...doc0, tracks: [video], assets: Object.fromEntries([...media, ...(a.logo ? [a.logo] : [])].map((m) => [m.assetId, m.asset])) };

  let at = 0;
  const wide = a.width > a.height;
  const clips: Clip[] = shareTime(media, total, QUICK_PURPOSES[a.purpose].pace).map(({ m, ms, inMs }): MediaClip => {
    const c: MediaClip = {
      id: videoId('c'), type: 'media', assetId: m.assetId, startMs: at, durationMs: ms, inMs, transform: { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 },
      volume: a.clipSound ? 1 : 0, effects: st.filter ? { preset: st.filter } : undefined,
      /* A wide picture in a tall frame (or the reverse) is shown whole over its own blur, not cropped to a strip. */
      fit: m.asset.width && m.asset.height && (m.asset.width > m.asset.height * 1.15) !== wide && Math.abs(a.width - a.height) > 10 && m.asset.width !== m.asset.height ? 'blur-fill' : undefined,
    };
    at += ms;
    return c;
  });
  doc = { ...doc, tracks: [{ ...video, clips }] };
  clips.forEach((c, i) => { if (c.type === 'media' && c.fit !== 'blur-fill' && doc.assets[c.assetId].kind === 'image') doc = applyMotion(doc, c.id, st.motion[i % st.motion.length], { direction: i % 2 ? 'right' : 'left' }); });
  doc = joinAll(doc, video.id, st.join, st.ms);
  const end = videoDurationMs(doc) || total;

  const put = (key: string, words: string[], from: number, len: number) => {
    const p = TITLE_PRESETS.find((x) => x.key === key)!;
    const [first] = p.lines;
    /* A one-line title still shows the smaller line, under it. */
    const all = p.lines.length > 1 || !words[1] ? p.lines : [first, { ...first, box: [first.box[0], first.box[1] + first.box[3], first.box[2], first.box[3] * 0.7] as typeof first.box, style: { ...first.style, size: first.style.size * 0.5 }, delay: (first.delay ?? 0) + 300 }];
    const lines = all.slice(0, Math.max(1, words.filter(Boolean).length)).map((l, i) => ({ ...l, text: words[i] || l.text }));
    const made = titleClips({ ...p, lines, seconds: len / 1000 }, from, doc, { accent: a.accent });
    doc = placeClips(placeClips(doc, made.filter((c) => c.type === 'shape')), made.filter((c) => c.type === 'text'));
  };
  const ctaMs = a.cta ? Math.min(4000, Math.round(end * 0.25)) : 0;
  if (a.headline) {
    /* The film title puts its small line first. */
    const small = st.title === 'film-title';
    put(st.title, small ? [a.support || ' ', a.headline] : [a.headline, a.support], Math.min(300, end / 10), Math.min(4000, Math.round((end - ctaMs) * 0.6)));
  }
  if (a.cta) put('button', [a.cta], end - ctaMs, ctaMs);
  if (a.script.trim()) doc = placeClips(doc, captionClips(timeScript(a.script, Math.round(end * 0.12), end - ctaMs), st.caption, doc), { kind: 'caption', trackName: 'Captions' });
  if (a.logo) {
    const { width: lw = 1, height: lh = 1 } = a.logo.asset;
    const w = wide ? 0.12 : 0.2;
    const h = Math.min(0.2, (w * a.width * lh) / lw / a.height);
    const logo: MediaClip = { id: videoId('c'), type: 'media', name: 'Logo', assetId: a.logo.assetId, startMs: 0, durationMs: end, inMs: 0, fit: 'contain', transform: { x: 0.95 - w, y: 0.05, w, h, rotation: 0, opacity: 1 }, volume: 0 };
    doc = applyMotion(placeClips(doc, [logo], { kind: 'overlay', trackName: 'Logo' }), logo.id, 'logo-reveal');
  }
  if (a.music) {
    doc = addSound(doc, SOUNDS.find((s) => s.id === st.music)!, 0, end, a.clipSound ? 0.35 : 0.8, 'music');
    const sfx = SOUNDS.find((s) => s.id === st.sfx)!;
    for (const c of clips.slice(1, 9)) doc = addSound(doc, sfx, Math.max(0, c.startMs - Math.round(sfx.seconds * 450)), end, 0.45, 'sfx');
  }
  return doc;
}
