/** Ready-made titles, caption looks, and backgrounds. All plain clips afterwards: every word, colour and movement stays editable. */

import { videoId, type Clip, type ShapeClip, type TextAnimation, type TextClip, type TextClipStyle, type Transform } from './videoDocument';
import { resolveWeight } from './textStyle';
import type { FontKey } from '../design/typefaces';

export type TitleCategory = 'cinematic' | 'commercial' | 'corporate' | 'social' | 'lower-third' | 'kinetic' | 'cta' | 'credits' | 'sticker';
export const TITLE_CATEGORY_LABELS: Record<TitleCategory, string> = {
  cinematic: 'Cinematic', commercial: 'Commercial', corporate: 'Corporate', social: 'Social', 'lower-third': 'Lower thirds', kinetic: 'Moving words', cta: 'Call to action', credits: 'End credits', sticker: 'Stickers',
};

type Line = { text: string; box: [number, number, number, number]; style: Partial<TextClipStyle> & { size: number }; anim?: TextAnimation; delay?: number };
type Plate = { box: [number, number, number, number]; fill: string; radius?: number; delay?: number; gradient?: ShapeClip['gradient']; shape?: ShapeClip['shape'] };
export interface TitlePreset { key: string; name: string; category: TitleCategory; seconds: number; lines: Line[]; plates?: Plate[] }

const inn = (type: NonNullable<TextAnimation['in']>['type'], ms = 600, out: NonNullable<TextAnimation['out']>['type'] = 'fade'): TextAnimation => ({ in: { type, ms }, out: { type: out, ms: 400 } });

export const TITLE_PRESETS: TitlePreset[] = [
  { key: 'wide-title', name: 'Wide title', category: 'cinematic', seconds: 4, lines: [{ text: 'THE OPENING', box: [0.05, 0.42, 0.9, 0.12], style: { size: 0.075, font: 'condensed', weight: 500, letterSpacing: 0.35 }, anim: inn('blur-in', 1200, 'blur-out') }] },
  { key: 'film-title', name: 'Film title', category: 'cinematic', seconds: 5, lines: [
    { text: 'A story from Lagos', box: [0.1, 0.38, 0.8, 0.05], style: { size: 0.032, font: 'sans', weight: 400, letterSpacing: 0.12 }, anim: inn('fade', 900) },
    { text: 'First Light', box: [0.05, 0.43, 0.9, 0.14], style: { size: 0.13, font: 'serif', weight: 700 }, anim: inn('letters-fade', 1400), delay: 400 }] },
  { key: 'gold-title', name: 'Gold title', category: 'cinematic', seconds: 4, lines: [{ text: 'GRAND FINALE', box: [0.05, 0.42, 0.9, 0.14], style: { size: 0.11, font: 'serif', weight: 700, color: '#fff3c4', gradient: { to: '#b7791f', angle: 90 }, shadow: { color: '#000000', x: 0, y: 0.05, blur: 0.25 } }, anim: inn('zoom', 1000) }] },
  { key: 'big-offer', name: 'Big offer', category: 'commercial', seconds: 3, lines: [
    { text: '50% OFF', box: [0.03, 0.34, 0.94, 0.2], style: { size: 0.2, font: 'sans', weight: 800, color: '#facc15', shadow: { color: '#000000', x: 0.02, y: 0.04, blur: 0.1 } }, anim: inn('pop', 500) },
    { text: 'This week only', box: [0.1, 0.54, 0.8, 0.07], style: { size: 0.055, font: 'sans', weight: 700 }, anim: inn('rise', 500), delay: 300 }] },
  { key: 'price-tag', name: 'Price tag', category: 'commercial', seconds: 3, plates: [{ box: [0.22, 0.43, 0.56, 0.12], fill: '#16a34a', radius: 0.5 }], lines: [{ text: '₦15,000', box: [0.22, 0.43, 0.56, 0.12], style: { size: 0.095, font: 'sans', weight: 800 }, anim: inn('pop', 450) }] },
  { key: 'new-in', name: 'New in', category: 'commercial', seconds: 3, lines: [{ text: 'NEW IN', box: [0.1, 0.44, 0.8, 0.12], style: { size: 0.13, font: 'condensed', weight: 700, stroke: { color: '#000000', width: 0.08 } }, anim: inn('bounce', 700) }] },
  { key: 'clean-head', name: 'Clean headline', category: 'corporate', seconds: 4, lines: [
    { text: 'Built for your business', box: [0.08, 0.4, 0.84, 0.12], style: { size: 0.072, font: 'sans', weight: 700, align: 'left' }, anim: inn('rise', 600) },
    { text: 'Everything in one place', box: [0.08, 0.52, 0.84, 0.05], style: { size: 0.036, font: 'sans', weight: 400, align: 'left' }, anim: inn('fade', 600), delay: 300 }] },
  { key: 'section', name: 'Section card', category: 'corporate', seconds: 3, plates: [{ box: [0.08, 0.405, 0.14, 0.006], fill: '#22c55e' }], lines: [{ text: 'What we do', box: [0.08, 0.42, 0.84, 0.1], style: { size: 0.08, font: 'sans', weight: 600, align: 'left' }, anim: inn('slide-left', 600) }] },
  { key: 'hook', name: 'Hook box', category: 'social', seconds: 3, lines: [{ text: 'You need to see this', box: [0.08, 0.16, 0.84, 0.12], style: { size: 0.065, font: 'sans', weight: 800, color: '#111111', background: { color: '#ffffff', opacity: 1, padding: 0.35, radius: 0.25 } }, anim: inn('pop', 400) }] },
  { key: 'sticker-title', name: 'Sticker words', category: 'social', seconds: 3, lines: [{ text: 'So good!', box: [0.1, 0.3, 0.8, 0.14], style: { size: 0.12, font: 'sans', weight: 800, color: '#fde047', stroke: { color: '#111111', width: 0.16 } }, anim: { in: { type: 'pop', ms: 400 }, loop: 'wiggle' } }] },
  { key: 'arch', name: 'Arched words', category: 'social', seconds: 3, lines: [{ text: 'MADE IN AFRICA', box: [0.1, 0.2, 0.8, 0.2], style: { size: 0.075, font: 'sans', weight: 800, curve: 0.5 }, anim: inn('fade', 500) }] },
  { key: 'name-bar', name: 'Name and role', category: 'lower-third', seconds: 4, plates: [{ box: [0.06, 0.765, 0.012, 0.1], fill: '#22c55e' }], lines: [
    { text: 'Ada Example', box: [0.1, 0.765, 0.8, 0.055], style: { size: 0.05, font: 'sans', weight: 700, align: 'left', shadow: { color: '#000000', x: 0, y: 0.04, blur: 0.2 } }, anim: inn('slide-left', 500) },
    { text: 'Founder', box: [0.1, 0.82, 0.8, 0.04], style: { size: 0.032, font: 'sans', weight: 500, align: 'left', shadow: { color: '#000000', x: 0, y: 0.04, blur: 0.2 } }, anim: inn('slide-left', 500), delay: 150 }] },
  { key: 'location', name: 'Location', category: 'lower-third', seconds: 3, plates: [{ box: [0.06, 0.8, 0.6, 0.06], fill: '#111827', radius: 0.5 }], lines: [{ text: 'Accra, Ghana', box: [0.08, 0.8, 0.56, 0.06], style: { size: 0.036, font: 'sans', weight: 600 }, anim: inn('fade', 400) }] },
  { key: 'type-on', name: 'Typed out', category: 'kinetic', seconds: 4, lines: [{ text: 'Every order, on time.', box: [0.08, 0.42, 0.84, 0.14], style: { size: 0.075, font: 'mono', weight: 600 }, anim: { in: { type: 'typewriter', ms: 1600 } } }] },
  { key: 'wave-in', name: 'Wave', category: 'kinetic', seconds: 3, lines: [{ text: 'Feel the rhythm', box: [0.05, 0.42, 0.9, 0.14], style: { size: 0.095, font: 'sans', weight: 800 }, anim: inn('wave', 1200) }] },
  { key: 'word-stack', name: 'Word stack', category: 'kinetic', seconds: 3, lines: ['FRESH', 'FAST', 'YOURS'].map((text, i): Line => ({ text, box: [0.05, 0.3 + i * 0.13, 0.9, 0.13], style: { size: 0.15, font: 'condensed', weight: 700, color: i === 1 ? '#facc15' : '#ffffff' }, anim: inn('letters-rise', 450), delay: i * 350 })) },
  { key: 'button', name: 'Button', category: 'cta', seconds: 4, plates: [{ box: [0.18, 0.74, 0.64, 0.08], fill: '#16a34a', radius: 0.5 }], lines: [{ text: 'Order now', box: [0.18, 0.74, 0.64, 0.08], style: { size: 0.05, font: 'sans', weight: 700 }, anim: { in: { type: 'pop', ms: 450 }, loop: 'pulse' } }] },
  { key: 'visit', name: 'Visit us', category: 'cta', seconds: 4, lines: [
    { text: 'Visit us today', box: [0.05, 0.4, 0.9, 0.1], style: { size: 0.085, font: 'sans', weight: 800 }, anim: inn('rise', 500) },
    { text: 'Your address here', box: [0.05, 0.5, 0.9, 0.05], style: { size: 0.04, font: 'sans', weight: 500 }, anim: inn('fade', 500), delay: 300 }] },
  { key: 'credits', name: 'End credits', category: 'credits', seconds: 5, lines: [{ text: 'Directed by\nYour name\n\nMusic\nNowOpen sound library', box: [0.1, 0.28, 0.8, 0.44], style: { size: 0.04, font: 'serif', weight: 400, lineHeight: 1.5 }, anim: inn('fade', 900) }] },
  ...([['sale', 'SALE', 'burst', '#dc2626', '#ffffff'], ['new', 'NEW', 'burst', '#facc15', '#111111'], ['open', 'NOW OPEN', 'rect', '#16a34a', '#ffffff'], ['wow', 'WOW!', 'speech', '#ffffff', '#111111'], ['love', 'Love it', 'heart', '#e11d48', '#ffffff'], ['star', 'No. 1', 'star', '#f59e0b', '#111111']] as const).map(([key, text, shape, fill, color]): TitlePreset => ({
    key: `sticker-${key}`, name: text, category: 'sticker', seconds: 3, plates: [{ box: [0.55, 0.12, 0.36, shape === 'rect' ? 0.08 : 0.2], fill, shape, radius: 0.5 }],
    lines: [{ text, box: [0.55, 0.12, 0.36, shape === 'rect' ? 0.08 : 0.2], style: { size: shape === 'burst' ? 0.075 : 0.055, font: 'sans', weight: 800, color }, anim: { in: { type: 'pop', ms: 400 }, loop: 'wiggle' } }],
  })),
];

const BASE: TextClipStyle = { font: 'sans', size: 0.08, weight: 700, color: '#ffffff', align: 'center', letterSpacing: 0, lineHeight: 1.1 };
export const boxOf = ([x, y, w, h]: [number, number, number, number]): Transform => ({ x, y, w, h, rotation: 0, opacity: 1 });
export const textStyle = (p: Partial<TextClipStyle>): TextClipStyle => { const s = { ...BASE, ...p }; return { ...s, weight: resolveWeight(s.font as FontKey, s.weight) }; };

/**
 * A preset as clips, bottom first. Sizes are fractions of the frame WIDTH, so
 * on a wide frame they are scaled to keep the height they have on a phone.
 */
export function titleClips(p: TitlePreset, startMs: number, frame: { width: number; height: number }, brand?: { accent?: string }): Clip[] {
  const groupId = p.lines.length + (p.plates?.length ?? 0) > 1 ? videoId('g') : undefined;
  const wide = Math.min(1, (frame.height / frame.width) * 0.95);
  const end = startMs + p.seconds * 1000;
  const at = (d = 0) => Math.round(startMs + d);
  /* A wide frame keeps the design in a centred column as wide as the type was scaled. */
  const box = (b: Line['box']): Transform => boxOf(wide < 1 && b[0] > 0.3 ? b : wide < 1 ? [0.5 + (b[0] - 0.5) * Math.min(1, wide * 1.5), b[1], b[2] * Math.min(1, wide * 1.5), b[3]] : b);
  return [
    ...(p.plates ?? []).map((s): ShapeClip => ({
      id: videoId('c'), type: 'shape', shape: s.shape ?? 'rect', startMs: at(s.delay), durationMs: end - at(s.delay), transform: box(s.box), fill: brand?.accent && s.fill === '#16a34a' ? brand.accent : s.fill,
      radius: s.radius, gradient: s.gradient, transitionIn: { type: 'fade', ms: 300 }, transitionOut: { type: 'fade', ms: 300 }, groupId,
    })),
    ...p.lines.map((l): TextClip => ({
      id: videoId('c'), type: 'text', text: l.text, startMs: at(l.delay), durationMs: end - at(l.delay), transform: box(l.box), style: textStyle({ ...l.style, size: l.style.size * wide }), animation: l.anim, groupId,
    })),
  ];
}

export const CAPTION_LOOKS: { key: string; name: string; style: Partial<TextClipStyle> & { size: number }; y: number }[] = [
  { key: 'pop', name: 'Word by word', y: 0.68, style: { size: 0.07, weight: 800, highlight: '#facc15', stroke: { color: '#000000', width: 0.12 } } },
  { key: 'box', name: 'Boxed', y: 0.74, style: { size: 0.05, weight: 600, background: { color: '#000000', opacity: 0.7, padding: 0.35, radius: 0.2 } } },
  { key: 'brand', name: 'Green box', y: 0.72, style: { size: 0.055, weight: 700, highlight: '#111827', background: { color: '#16a34a', opacity: 1, padding: 0.35, radius: 0.25 } } },
  { key: 'plain', name: 'Subtitle', y: 0.82, style: { size: 0.042, weight: 500, shadow: { color: '#000000', x: 0, y: 0.05, blur: 0.25 } } },
  { key: 'loud', name: 'Loud', y: 0.5, style: { size: 0.11, weight: 800, uppercase: true, highlight: '#4ade80', stroke: { color: '#000000', width: 0.14 } } },
];

export const BACKGROUNDS: { name: string; fill: string; to?: string; angle?: number }[] = [
  { name: 'Black', fill: '#000000' }, { name: 'White', fill: '#ffffff' }, { name: 'NowOpen green', fill: '#16a34a' }, { name: 'Charcoal', fill: '#111827' },
  { name: 'Sunrise', fill: '#f97316', to: '#facc15', angle: 90 }, { name: 'Deep sea', fill: '#0f172a', to: '#0e7490', angle: 90 }, { name: 'Forest', fill: '#052e16', to: '#16a34a', angle: 60 },
  { name: 'Clay', fill: '#7c2d12', to: '#ea580c', angle: 45 }, { name: 'Night', fill: '#1e1b4b', to: '#7e22ce', angle: 60 }, { name: 'Rose', fill: '#be123c', to: '#fb7185', angle: 90 }, { name: 'Sand', fill: '#fef3c7', to: '#d6a86a', angle: 90 }, { name: 'Sky', fill: '#38bdf8', to: '#e0f2fe', angle: 90 },
];
