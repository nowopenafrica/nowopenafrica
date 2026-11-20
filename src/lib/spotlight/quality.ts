/**
 * Quality score for one spotlight. Blocking issues stop approval unless a
 * person writes an override note; warnings are shown and cost points.
 */
import { phoneKey } from './facts';
import { SPOTLIGHT_FORMATS, type FormatKey } from './formats';
import { copyText, COPY_KEYS, factText, heroOf, type SpotlightProject } from './types';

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

/** How wide the main photo is drawn in each layout, in output pixels. Mirrors SpotlightCanvas. */
export function heroBoxWidth(f: FormatKey): number {
  const spec = SPOTLIGHT_FORMATS[f];
  if (f === 'landscape') return Math.round(spec.width * 0.55);
  if (f === 'pdf') return Math.round(spec.width * 0.86);
  return Math.round(spec.width * 0.88);
}

export function scoreSpotlight(p: SpotlightProject, ctx: QualityContext): QualityReport {
  const blocking: Issue[] = [];
  const warnings: Issue[] = [];
  const block = (code: string, message: string) => blocking.push({ code, message });
  const warn = (code: string, message: string) => warnings.push({ code, message });

  const name = factText(p.facts, 'name');
  if (!name) block('no_name', 'There is no business name.');
  else if (!p.facts.name?.confirmed) block('name_unconfirmed', 'The business name is not confirmed. Tick it in Facts once checked.');

  if (!copyText(p.copy, 'headline')) block('no_headline', 'The headline is empty.');
  if (!copyText(p.copy, 'intro')) block('no_intro', 'The introduction is empty.');
  if (name && !`${copyText(p.copy, 'headline')} ${copyText(p.copy, 'intro')}`.toLowerCase().includes(name.toLowerCase().split(' ')[0])) {
    warn('name_absent', 'The business name appears in neither the headline nor the introduction.');
  }

  const hero = heroOf(p.media);
  if (!hero) block('no_hero', 'There is no main photo. Add the business’s own photo.');
  else if (hero.width && hero.height) {
    for (const f of ctx.formats ?? ['portrait']) {
      const need = Math.round(heroBoxWidth(f) * 0.8);
      if (hero.width < need) {
        block('hero_low_res', `The main photo is ${hero.width} px wide; the ${SPOTLIGHT_FORMATS[f].label.toLowerCase()} layout needs at least ${need} px.`);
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
