/**
 * Creative request classifier (brief §6, §11, §14).
 *
 * Deterministic and explainable, like create/intent.ts: it reads the Atlas
 * (names, synonyms, request examples, industries) and nothing else, so it can
 * only answer with a type that exists. It never invents a category: a request
 * it cannot place comes back `unmatched`, to be logged as a search miss for
 * admins (creative_atlas_search_misses) rather than guessed.
 *
 * A model can later rank or rephrase, but must choose from `candidates`.
 */
import { TYPES, TYPE_BY_SLUG, breadcrumb } from './atlas';
import { INDUSTRIES } from './industries';
import type { Medium, ResolvedType } from './types';

const STOP = new Set(('a an the i we our my me us you your for of to in on at and or with need want would like ' +
  'can could please make create design designing designed get some something do does one new this that it its is are be ' +
  'help looking look version good nice professional also both from by as about will'). split(' '));

export const normalise = (s: string): string =>
  ` ${s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;

const words = (s: string) => normalise(s).trim().split(' ').filter((w) => w && !STOP.has(w));
const stem = (w: string) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const stems = (s: string) => new Set(words(s).map(stem));

interface Entry { type: ResolvedType; phrases: string[]; examples: Set<string>[]; vocab: Set<string> }

const INDEX: Entry[] = TYPES.filter((t) => t.status === 'published').map((t) => ({
  type: t,
  phrases: [t.name, ...t.aka].map(normalise).map((p) => p.trim()).filter(Boolean),
  examples: t.examples.map(stems),
  vocab: stems([t.name, ...t.aka].join(' ')),
}));

/** Words that turn a static thing into an animated one ("an animated version of my logo"). Nouns like "video" are not here: "thumbnail for my video" is still a thumbnail. */
const MOTION_WORDS = ['animated', 'animation', 'animate', 'moving', 'motion', 'move', 'gif'];
const VIDEO_WORDS = ['video', 'videos', 'reel', 'film', 'commercial', 'tv'];
const PRINT_WORDS = ['print', 'printed', 'printing', 'paper', 'hand out', 'distribute'];
const ONLINE_WORDS = ['online', 'social media', 'instagram', 'facebook', 'whatsapp', 'tiktok', 'website', 'internet'];
const STREET_WORDS = ['street', 'streets', 'road', 'outdoor', 'outside', 'roadside', 'billboard'];
const has = (q: string, list: string[]) => list.some((w) => q.includes(` ${w} `));

export interface Candidate { type: ResolvedType; score: number; why: string[] }

export interface Classification {
  status: 'matched' | 'ambiguous' | 'package' | 'unmatched';
  query: string;
  best: Candidate | null;
  candidates: Candidate[];
  industry: string | null;
  /** When ambiguous: the one question that separates the candidates. */
  question?: string;
  options?: { slug: string; label: string; path: string }[];
  /** When the request spans channels: a suggested set, never an automatic order. */
  package?: { campaign: ResolvedType | null; items: ResolvedType[] };
}

export function detectIndustry(query: string): string | null {
  const q = normalise(query);
  let best: { key: string; len: number } | null = null;
  for (const i of INDUSTRIES) for (const w of i.words) {
    if (q.includes(` ${w} `) && (!best || w.length > best.len)) best = { key: i.key, len: w.length };
  }
  return best?.key ?? null;
}

/**
 * The thing asked for usually comes before "for"; what follows is purpose or
 * context ("a 3D render of the estate for our billboard"). Matches in that tail
 * count half.
 */
function splitPurpose(q: string): [string, string] {
  const i = q.indexOf(' for ');
  return i < 0 ? [q, ' '] : [`${q.slice(0, i)} `, ` ${q.slice(i + 5)}`];
}

function lexical(e: Entry, q: string, why: string[]): number {
  let s = 0;
  for (const p of e.phrases) {
    if (q.includes(` ${p} `)) {
      s += 10 * p.split(' ').length;
      why.push(`says "${p}"`);
    }
  }
  for (const w of stems(q)) if (e.vocab.has(w)) s += 3;
  return s;
}

function score(e: Entry, q: string, qStems: Set<string>, motion: boolean, physical: boolean, industry: string | null = null): Candidate {
  const why: string[] = [];
  const [head, tail] = splitPurpose(q);
  let s = lexical(e, head, why) + 0.5 * lexical(e, tail, why);
  let bestEx = 0;
  for (const ex of e.examples) {
    if (ex.size === 0) continue;
    let hit = 0;
    for (const w of ex) if (qStems.has(w)) hit++;
    const overlap = hit / Math.max(ex.size, qStems.size);
    bestEx = Math.max(bestEx, overlap);
  }
  if (bestEx >= 0.5) { s += 25 * bestEx; why.push('matches a known request'); }
  if (industry && e.type.industries.includes(industry)) s *= 1.3;

  const m: Medium = e.type.medium;
  if (motion) s *= m === 'motion' || m === 'video' ? 1.6 : 0.6;
  if (physical) s *= ['print', 'large-format', 'spatial', 'packaging', 'textile'].includes(m) ? 1.3 : 0.8;
  return { type: e.type, score: Math.round(s * 10) / 10, why };
}

const MIN_SCORE = 8;

export function classify(query: string, limit = 8): Classification {
  const q = normalise(query);
  const qStems = stems(query);
  const motion = has(q, MOTION_WORDS);
  const physical = has(q, PRINT_WORDS);
  const industry = detectIndustry(query);

  const ranked = INDEX.map((e) => score(e, q, qStems, motion, physical, industry))
    .filter((c) => c.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.type.name.localeCompare(b.type.name));
  const candidates = ranked.slice(0, limit);
  const best = candidates[0] ?? null;
  const base = { query, candidates, best, industry };

  if (!best) return { ...base, status: 'unmatched' };

  // A request across channels ("on the streets and online") or one that names a
  // campaign is a package: offer the related deliverables, do not order them.
  const channels = [has(q, STREET_WORDS) || physical, has(q, ONLINE_WORDS), motion || has(q, VIDEO_WORDS)].filter(Boolean).length;
  const campaign = candidates.find((c) => c.type.familyId === 'campaigns')?.type ?? null;
  if (channels >= 2 || (campaign && best.type.familyId === 'campaigns')) {
    const lead = campaign ?? (best.type.familyId === 'campaigns' ? best.type : null);
    const fromCampaign = lead ? lead.related.map((s) => TYPE_BY_SLUG.get(s)).filter((x): x is ResolvedType => !!x) : [];
    const items = [...new Map([...fromCampaign, ...candidates.map((c) => c.type).filter((t) => t.familyId !== 'campaigns')].map((t) => [t.slug, t])).values()].slice(0, 8);
    if (items.length >= 2) return { ...base, status: 'package', package: { campaign: lead, items } };
  }

  // A bare product word ("banner", "card", "sign") names many products: ask,
  // offering one per subcategory, the shortest (most canonical) name first.
  const named = qStems.size === 1 ? namedBy([...qStems][0]) : [];
  const namedSubs = new Set(named.map((t) => t.subcategoryId));
  // Ambiguous: the runner-up is close and lives in a different subcategory.
  const close = candidates.filter((c) => c.score >= best.score * 0.8);
  const distinctSubs = new Set(close.map((c) => c.type.subcategoryId));
  if (namedSubs.size >= 3 || (close.length > 1 && distinctSubs.size > 1)) {
    const pool = namedSubs.size >= 3 ? named : close.map((c) => c.type);
    const bySub = new Map<string, ResolvedType>();
    for (const t of pool) if (!bySub.has(t.subcategoryId)) bySub.set(t.subcategoryId, t);
    const opts = [...bySub.values()].slice(0, 8);
    return {
      ...base,
      status: 'ambiguous',
      question: questionFor(opts),
      options: opts.map((t) => ({ slug: t.slug, label: t.name, path: breadcrumb(t) })),
    };
  }
  return { ...base, status: 'matched' };
}

/** Published types whose own name contains the word, shortest name first. */
function namedBy(word: string): ResolvedType[] {
  return INDEX.map((e) => e.type)
    .filter((t) => words(t.name).map(stem).includes(word))
    .sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name));
}

function questionFor(types: ResolvedType[]): string {
  const media = new Set(types.map((t) => t.medium));
  if (media.size > 1 && [...media].some((m) => m === 'screen') && [...media].some((m) => m !== 'screen')) {
    return 'Is this for a screen (online), or something printed or installed?';
  }
  if (new Set(types.map((t) => t.familyId)).size > 1) return 'Where will it be used?';
  return 'Which of these is closest?';
}

/** Search for autocomplete and the catalogue search box. */
export function searchAtlas(query: string, limit = 12): ResolvedType[] {
  if (normalise(query).trim().length < 2) return [];
  const q = normalise(query);
  const prefix = q.trim();
  const ranked = INDEX.map((e) => {
    const c = score(e, q, stems(query), false, false);
    // Autocomplete: a phrase that starts with what was typed counts.
    const starts = e.phrases.some((p) => p.startsWith(prefix) || p.includes(` ${prefix}`));
    return { t: e.type, s: c.score + (starts ? 12 : 0) };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.t.name.localeCompare(b.t.name));
  return ranked.slice(0, limit).map((x) => x.t);
}
