// Classifies a plain-language creative request against the Motion Graphics Bible.
//
// Deterministic and dependency-free, so it runs in the browser, in Node tests
// and (copied by the chatbot as data) on the server. It only ever returns
// deliverables that exist in the catalogue — it cannot invent categories.

import { catalogue, type DeliverableRec } from '../data/motion/catalogue.ts';
import { FORM_FIELDS, REQUEST_FORMS, SPEC_PRESETS, type SpecPreset } from '../data/motion/dimensions.ts';
import { MOTION_SIGNALS, STATIC_SIGNALS, TERM_SYNONYMS } from '../data/motion/taxonomy.ts';

export interface Candidate {
  deliverable: DeliverableRec;
  score: number;
  why: string[];
}

export interface Classification {
  status: 'classified' | 'needs_clarification' | 'static_request' | 'no_match';
  /** Best match, when there is one. */
  top: Candidate | null;
  /** 0–1. Below ~0.45 the UI should show alternatives prominently. */
  confidence: number;
  alternatives: Candidate[];
  /** One concise question when the output type can't be decided. */
  clarification: { question: string; options: string[] } | null;
  /** Facts read from the request. */
  detected: { durationSec?: number; platform?: string; location?: string; timing?: string };
  /** Required brief fields not yet answered by the request. */
  missing: { id: string; label: string }[];
  specs: SpecPreset[];
}

// ---------------------------------------------------------------------------
// Text normalisation
// ---------------------------------------------------------------------------

const STOP = new Set(('i me my we us our you your a an the for of to in on at by with and or some any want wants need needs needed ' +
  'please make made create get give would like looking look can could should will just new this that these those it its is are be ' +
  'have has do does from about into very really quick quickly asap something thing one professional nice good great best our').split(' '));

// Words too common in deliverable names to tell them apart.
const WEAK = new Set(['animated', 'animation', 'video', 'digital', 'motion', 'graphic', 'design']);

const STEM: Record<string, string> = {
  advertisement: 'advert', advertising: 'advert', ad: 'advert', ads: 'advert', advertise: 'advert',
  commercials: 'commercial', television: 'tv', telly: 'tv', vid: 'video', videos: 'video',
  insta: 'instagram', ig: 'instagram', yt: 'youtube', fb: 'facebook', twitter: 'x', tweet: 'x',
  stories: 'story', status: 'status', lamp: 'lamppost', lampposts: 'lamppost', streetlight: 'lamppost',
  intro: 'intro', introduction: 'intro', opener: 'intro', opening: 'intro', outro: 'outro', closing: 'outro',
  sec: 'second', secs: 'second', seconds: 'second',
  colour: 'color', colours: 'color', animate: 'animated', animations: 'animation', moving: 'animated',
};

export function normalise(text: string): string {
  return ` ${text.toLowerCase()
    .replace(/(\d+)\s*[x×]\s*(\d+)/g, '$1x$2')
    .replace(/(\d+)\s*-?\s*(seconds?|secs?|s)\b/g, '$1 second')
    .replace(/[^a-z0-9x/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

function tokens(text: string): string[] {
  return normalise(text).trim().split(' ')
    .map((w) => STEM[w] ?? w)
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .filter((w) => w && !STOP.has(w));
}

const has = (hay: string, phrase: string) => hay.includes(` ${normalise(phrase).trim()} `);

// ---------------------------------------------------------------------------
// Index (built once)
// ---------------------------------------------------------------------------

interface Indexed { d: DeliverableRec; nameTokens: string[]; phrases: string[]; ctxPhrases: string[]; ctxTokens: Set<string> }
let INDEX: { items: Indexed[]; idf: Map<string, number> } | null = null;

function index() {
  if (INDEX) return INDEX;
  const items = catalogue().deliverables.filter((d) => d.customerFacing).map((d) => {
    const shortName = d.name.replace(/^Animated\s+/i, '');
    return {
      d,
      // Lengths ("30-Second") are matched separately, so leave them out here.
      nameTokens: [...new Set(tokens(d.name))].filter((t) => !/^\d+$/.test(t) && t !== 'second'),
      phrases: [d.name, shortName, ...d.synonyms].filter((p) => p.length > 2),
      ctxPhrases: d.contextSynonyms,
      ctxTokens: new Set(tokens(d.path.slice(1, -1).join(' '))),
    };
  });
  const df = new Map<string, number>();
  for (const it of items) for (const t of it.nameTokens) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = new Map<string, number>();
  for (const [t, n] of df) idf.set(t, Math.log(1 + items.length / n));
  INDEX = { items, idf };
  return INDEX;
}

// ---------------------------------------------------------------------------
// Detection helpers
// ---------------------------------------------------------------------------

const PLATFORMS: [string, string[], string][] = [
  ['Instagram', ['instagram', 'insta', 'ig', 'reel', 'reels'], 'social.instagram'],
  ['TikTok', ['tiktok', 'tik tok'], 'social.tiktok'],
  ['YouTube', ['youtube', 'yt', 'shorts'], 'social.youtube'],
  ['Facebook', ['facebook', 'fb'], 'social.facebook'],
  ['LinkedIn', ['linkedin'], 'social.linkedin'],
  ['WhatsApp', ['whatsapp', 'status'], 'social.whatsapp-and-messaging-platforms'],
  ['X', ['twitter', 'tweet'], 'social.x-and-other-social-platforms'],
];

const FAMILY_CUES: [string[], string, number][] = [
  [['story', 'stories', 'reel', 'reels', 'status', 'post', 'carousel', 'feed'], 'social', 3],
  [['tv', 'television', 'broadcast', 'channel', 'station', 'tvc'], 'broadcast', 4],
  [['billboard', 'lamppost', 'lamp post', 'bus shelter', 'street pole', 'smart pole', 'dooh', 'roadside', 'highway', 'matatu', 'danfo', 'trotro', 'airport', 'mall'], 'outdoor', 4],
  [['church', 'sermon', 'worship', 'ministry', 'scripture', 'mosque', 'ramadan', 'eid'], 'faith', 4],
  [['conference', 'summit', 'stage', 'led wall', 'concert', 'wedding', 'birthday', 'event', 'expo', 'exhibition'], 'events', 3],
  [['film', 'movie', 'cinema', 'documentary', 'trailer'], 'film', 3],
  [['website', 'web banner', 'landing page', 'display ad', 'email', 'newsletter'], 'digital', 3],
  [['chart', 'statistic', 'statistics', 'data', 'infographic', 'map', 'timeline'], 'data', 3],
  [['property', 'real estate', 'estate', 'apartment', 'house', 'architect'], 'property', 3],
  [['app', 'software', 'saas', 'dashboard', 'platform demo'], 'tech', 3],
  [['explainer', 'tutorial', 'course', 'lesson', 'training', 'how to'], 'education', 3],
  [['logo', 'ident', 'brand identity', 'company profile', 'pitch deck', 'investor', 'presentation', 'corporate'], 'corporate', 3],
  [['awareness', 'public health', 'government', 'ministry of', 'ngo', 'campaign against', 'road safety'], 'public', 3],
  [['slideshow', 'montage', 'photos', 'pictures'], 'photo', 3],
  [['restaurant', 'food', 'hotel', 'fashion', 'beauty', 'salon', 'travel', 'tourism'], 'lifestyle', 2],
];

const FORMATS = ['story', 'reel', 'status', 'post', 'carousel', 'banner', 'billboard', 'trailer', 'slideshow', 'flyer', 'poster', 'ticker', 'ident', 'sting', 'countdown', 'menu'];

const CITIES = ['lagos', 'abuja', 'port harcourt', 'ibadan', 'kano', 'accra', 'kumasi', 'nairobi', 'mombasa', 'kampala', 'kigali', 'dar es salaam', 'addis ababa', 'johannesburg', 'cape town', 'durban', 'pretoria', 'cairo', 'casablanca', 'dakar', 'abidjan', 'lusaka', 'harare', 'luanda', 'kinshasa', 'douala', 'yaounde', 'lome', 'cotonou', 'freetown', 'monrovia', 'tunis', 'algiers', 'windhoek', 'gaborone', 'maputo'];
const TIMING = ['today', 'tomorrow', 'tonight', 'this weekend', 'next week', 'this week', 'next month', 'asap', 'urgent', 'by friday', 'by monday'];

function detect(text: string) {
  const n = normalise(text);
  const out: Classification['detected'] = {};
  const dur = n.match(/ (\d{1,3}) second /);
  if (dur) out.durationSec = Number(dur[1]);
  const p = PLATFORMS.find(([, words]) => words.some((w) => has(n, w)));
  if (p) out.platform = p[0];
  const city = CITIES.find((c) => has(n, c));
  if (city) out.location = city.replace(/\b\w/g, (m) => m.toUpperCase());
  const timing = TIMING.find((t) => has(n, t));
  if (timing) out.timing = timing;
  return out;
}

// ---------------------------------------------------------------------------
// Classify
// ---------------------------------------------------------------------------

export function classifyMotionRequest(text: string): Classification {
  const { items, idf } = index();
  const n = normalise(text);
  const toks = new Set(tokens(text));
  const detected = detect(text);
  const platform = PLATFORMS.find(([name]) => name === detected.platform);

  // Expand industry synonyms into extra phrases the request "also says".
  const alsoSays = new Set<string>();
  for (const group of TERM_SYNONYMS) if (group.some((t) => has(n, t))) group.forEach((t) => alsoSays.add(t));

  const familyBoost = new Map<string, number>();
  for (const [words, fam, w] of FAMILY_CUES) if (words.some((x) => has(n, x))) familyBoost.set(fam, Math.max(familyBoost.get(fam) ?? 0, w));

  const wantsPackage = /\b(package|everything|full set|all the|whole campaign|graphics for the screens|screens at|kit)\b/.test(n)
    || /graphics for/.test(n) && /screens/.test(n);

  const raw = items.map(({ d, nameTokens, phrases, ctxPhrases, ctxTokens }) => {
    let score = 0;
    let distinct = 0;
    const why: string[] = [];

    const phraseHit = phrases.filter((p) => has(n, p)).sort((a, b) => b.length - a.length)[0];
    if (phraseHit) {
      // A phrase made only of its own category's words ("Instagram Story" under
      // Instagram → Stories) says little; distinctive words say more.
      const info = tokens(phraseHit).filter((t) => !WEAK.has(t) && !ctxTokens.has(t)).length;
      const words = tokens(phraseHit).length;
      score += 7 + Math.min(6, info * 2) + (words >= 3 && info >= 2 ? 3 : 0);
      distinct += info;
      why.push(`mentions “${phraseHit}”`);
    }
    else {
      const viaSyn = phrases.find((p) => alsoSays.has(normalise(p).trim()));
      if (viaSyn) { score += 4; why.push(`same as “${viaSyn}”`); }
    }
    const ctx = ctxPhrases.find((p) => has(n, p));
    if (ctx) { score += 1.5; why.push(`category term “${ctx}”`); }

    let overlap = 0;
    const inPhrase = new Set(phraseHit ? tokens(phraseHit) : []);
    for (const t of nameTokens) {
      if (!toks.has(t) || inPhrase.has(t)) continue;
      const ctxWord = ctxTokens.has(t);
      overlap += (WEAK.has(t) ? 0.3 : ctxWord ? 0.6 : 1) * (idf.get(t) ?? 1);
      if (!WEAK.has(t) && !ctxWord) distinct++;
    }
    // A format the request names (story, banner…) that this deliverable isn't.
    const named = FORMATS.filter((f) => toks.has(f));
    if (named.length && !named.some((f) => nameTokens.includes(f) || ctxTokens.has(f))) score -= 3;
    if (overlap) { score += overlap; }
    // Penalise names whose distinctive words the request never mentions.
    const unmatched = nameTokens.filter((t) => !WEAK.has(t) && !toks.has(t)).length;
    score -= unmatched * 0.35;

    const fb = familyBoost.get(d.familyId);
    if (fb) score += fb;

    if (platform) {
      if (d.categoryId.startsWith(platform[2])) { score += 5; why.push(`on ${platform[0]}`); }
      else if (d.familyId === 'social') score -= 4;
      else score -= 3;
    }
    if (detected.durationSec && d.durationSec) {
      if (d.durationSec === detected.durationSec) { score += 7; why.push(`${d.durationSec}-second length`); }
      else score -= 3;
    }
    if (d.mode === 'package') score += wantsPackage ? 4 : -2;

    return { deliverable: d, score, why, distinct, generic: nameTokens.every((t) => WEAK.has(t) || ctxTokens.has(t)) };
  });
  // A generic entry ("Animated Instagram Story") gives way to a sibling that
  // matches something specific in the request ("…for my new product").
  const specificIn = new Set(raw.filter((c) => c.distinct > 0).map((c) => c.deliverable.subcategoryId ?? c.deliverable.categoryId));
  const scored: Candidate[] = raw.map(({ deliverable, score, why, generic }) => ({
    deliverable, why,
    score: generic && specificIn.has(deliverable.subcategoryId ?? deliverable.categoryId) ? score - 4 : score,
  })).filter((c) => c.score > 2).sort((a, b) => b.score - a.score || a.deliverable.name.length - b.deliverable.name.length);

  const isMotion = MOTION_SIGNALS.some((w) => has(n, w)) || Boolean(detected.durationSec);
  const isStatic = STATIC_SIGNALS.some((w) => has(n, w));
  const top = scored[0] ?? null;
  const alternatives = scored.slice(1).filter((c) => top && c.score >= top.score * 0.6).slice(0, 4);

  const base: Classification = {
    status: 'no_match', top: null, confidence: 0, alternatives: [], clarification: null, detected, missing: [], specs: [],
  };

  // A clearly static request is not motion content: hand it to static design.
  if (isStatic && !isMotion) return { ...base, status: 'static_request', alternatives: scored.slice(0, 3) };
  if (!top) return base;

  const second = scored[1]?.score ?? 0;
  const confidence = Math.max(0.05, Math.min(0.98, 1 / (1 + Math.exp(-(top.score - 9) / 3)) * (0.6 + 0.4 * Math.min(1, (top.score - second) / 4 + 0.25))));

  const form = REQUEST_FORMS.find((f) => f.id === top.deliverable.form);
  const answered = new Set<string>();
  if (detected.durationSec) { answered.add('duration'); answered.add('exact_duration'); }
  if (detected.platform) answered.add('platform');
  if (detected.location) answered.add('location');
  const missing = (form?.required ?? []).filter((f) => !answered.has(f))
    .map((id) => ({ id, label: FORM_FIELDS.find((f) => f.id === id)?.label ?? id }));
  const specs = top.deliverable.specs.map((id) => SPEC_PRESETS.find((s) => s.id === id)).filter((s): s is SpecPreset => Boolean(s));

  const result: Classification = { ...base, status: 'classified', top, confidence, alternatives, missing, specs };

  // Ambiguous: the words also describe a static product, and nothing says motion.
  if (!isMotion && top.deliverable.relatedStatic.length) {
    return {
      ...result,
      status: 'needs_clarification',
      confidence: Math.min(confidence, 0.4),
      clarification: {
        question: `Do you need printed or static artwork, or an animated version for a digital screen or online?`,
        options: [`Animated: ${top.deliverable.name}`, `Static: ${top.deliverable.relatedStatic[0]}`],
      },
    };
  }
  return result;
}
