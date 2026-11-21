/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/spotlight/quality.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/**
 * Quality score for one spotlight. Blocking issues stop approval unless a
 * person writes an override note; warnings are shown and cost points.
 */
import { phoneKey } from './facts.ts';
import { SPOTLIGHT_FORMATS, type FormatKey } from './formats.ts';
import { displayIntro } from './display.ts';
import { featuredVisual, fitFor, orientationOf, type Orientation } from './media.ts';
import { copyText, COPY_KEYS, factText, heroOf, videoOf, type SpotlightProject } from './types.ts';

export interface Issue { code: string; message: string }
export interface QualityReport { score: number; blocking: Issue[]; warnings: Issue[] }

export interface QualityContext {
  /** Text blocks that hit their minimum size, per format: "portrait: headline". */
  overflow: string[];
  /** Media that failed to load in the preview. */
  mediaErrors: string[];
  /** A live, listable NowOpen profile exists for the QR and the link. */
  profileLive: boolean;
  /** The Instagram account's name differs from the matched listing's. */
  nameMismatch: boolean;
  /** Formats checked for hero resolution. */
  formats?: FormatKey[];
}

const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;

/**
 * The frame the main picture is drawn in, per format and picture shape, in
 * output pixels. Mirrors the layouts in SpotlightCanvas (which rearrange for
 * tall or wide pictures).
 */
export function heroBox(f: FormatKey, shape: Orientation | null): { w: number; h: number } {
  switch (f) {
    case 'portrait':
      if (shape === 'portrait') return { w: 452, h: 660 };
      if (shape === 'square') return { w: 560, h: 660 };
      return { w: 952, h: 452 };
    case 'square':
      return shape === 'portrait' || shape === 'square' ? { w: 480, h: 560 } : { w: 960, h: 418 };
    case 'story':
      if (shape === 'portrait') return { w: 1080, h: 1920 };
      return shape === 'landscape' ? { w: 1080, h: 560 } : { w: 1080, h: 760 };
    case 'landscape':
      return shape === 'landscape' ? { w: 1056, h: 594 } : { w: 1056, h: 952 };
    default:
      return { w: 2094, h: 1286 };
  }
}

/**
 * How many source pixels wide the picture must be to look sharp in its frame:
 * 80% of the width it is actually drawn at. A filled frame draws it at the
 * frame's width (or wider, when cropping); a picture shown whole is drawn at
 * the width its shape allows.
 */
export function neededWidth(f: FormatKey, aspect: number, shape: Orientation | null): number {
  const box = heroBox(f, shape);
  const drawn = fitFor(aspect, box.w / box.h) === 'cover'
    ? Math.max(box.w, box.h * aspect)
    : Math.min(box.w, box.h * aspect);
  return Math.round(drawn * 0.8);
}

export function scoreSpotlight(p: SpotlightProject, ctx: QualityContext): QualityReport {
  const blocking: Issue[] = [];
  const warnings: Issue[] = [];
  const block = (code: string, message: string) => blocking.push({ code, message });
  const warn = (code: string, message: string) => warnings.push({ code, message });

  const name = factText(p.facts, 'name');
  if (!name) block('no_name', 'There is no business name.');
  else if (!p.facts.name?.confirmed) block('name_unconfirmed', 'The business name is not confirmed. Tick it in Facts once checked.');

  if (!copyText(p.copy, 'headline') && !name) block('no_headline', 'The headline is empty.');
  if (!displayIntro(p)) block('no_intro', 'The introduction is empty: write the copy, or tick the business description in Facts.');
  if (name && !`${copyText(p.copy, 'headline')} ${copyText(p.copy, 'intro')}`.toLowerCase().includes(name.toLowerCase().split(' ')[0])) {
    warn('name_absent', 'The business name appears in neither the headline nor the introduction.');
  }

  const hero = heroOf(p.media);
  if (!hero) {
    block('no_hero', videoOf(p.media)
      ? 'The video plays in the preview, but the image files, PDF and MP4 need a still: add the business’s photo, or use a frame from an uploaded video.'
      : 'There is no main photo. Add the business’s own photo or video.');
  }
  else if (hero.width && hero.height) {
    const shape = orientationOf(featuredVisual(p.media));
    for (const f of ctx.formats ?? ['portrait']) {
      const need = neededWidth(f, hero.width / hero.height, shape);
      if (hero.width < need) {
        block('hero_low_res', `The main photo is ${hero.width} px wide; the ${SPOTLIGHT_FORMATS[f].label} layout needs at least ${need} px.`);
        break;
      }
    }
  }

  const confirmedPhones = new Set(
    (['phone', 'whatsapp'] as const).filter((k) => p.facts[k]?.confirmed).map((k) => phoneKey(p.facts[k]!.value)),
  );
  const allCopy = COPY_KEYS.map((k) => copyText(p.copy, k)).join(' \n ');
  for (const m of allCopy.match(PHONE_RE) ?? []) {
    if (m.replace(/\D/g, '').length >= 9 && !confirmedPhones.has(phoneKey(m))) {
      block('contact_mismatch', `The copy contains ${m.trim()}, which is not a confirmed phone number.`);
    }
  }

  for (const o of ctx.overflow) block('overflow', `Text is too long to fit: ${o}. Shorten it.`);
  for (const e of ctx.mediaErrors) block('media_error', `Media did not load: ${e}.`);
  if (!ctx.profileLive) block('no_profile', 'There is no live NowOpen profile for the QR code and link yet. Approve the listing in the Review queue first.');

  const usedUnconfirmed = (['phone', 'email', 'whatsapp', 'address', 'website', 'hours'] as const)
    .filter((k) => p.facts[k] && !p.facts[k]!.confirmed);
  if (usedUnconfirmed.length) warn('unconfirmed', `Not shown until confirmed: ${usedUnconfirmed.join(', ')}.`);
  if (ctx.nameMismatch) warn('name_mismatch', 'The Instagram name and the NowOpen listing name differ. Check this is the same business.');

  const seen = new Set<string>();
  for (const k of COPY_KEYS) {
    for (const s of copyText(p.copy, k).split(/(?<=[.!?])\s+/)) {
      const n = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (n.length < 24) continue;
      if (seen.has(n)) { warn('duplicate', `A sentence repeats: “${s.slice(0, 60)}”.`); break; }
      seen.add(n);
    }
  }

  const score = Math.max(0, Math.min(100, 100 - blocking.length * 25 - warnings.length * 5));
  return { score, blocking, warnings };
}
