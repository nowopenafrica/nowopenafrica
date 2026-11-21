/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/spotlight/writer.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/**
 * Copy for a spotlight: a plain rules writer that always works, a parser for
 * the model's JSON, and the guards that run on whatever the model said.
 *
 * The guards are the point. A model asked to "write a compelling story" will
 * happily add a phone number, a branch in Abuja or a service the business
 * never offered. Anything checkable is checked against the confirmed facts and
 * removed when it does not match, and the removals are reported to the admin
 * rather than hidden.
 */
import { cleanOfferItems } from './display.ts';
import { phoneKey } from './facts.ts';
import { COPY_KEYS, type CopyKey, type CopySection, type SpotlightCopy, type SpotlightFacts } from './types.ts';

const t = (v: string | undefined | null) => (v ?? '').replace(/\s+/g, ' ').trim();

function section(options: string[], generatedBy: CopySection['generatedBy']): CopySection | undefined {
  const opts = [...new Set(options.map((o) => o.trim()).filter(Boolean))];
  return opts.length ? { options: opts, chosen: 0, generatedBy } : undefined;
}

function firstSentence(s: string): string {
  const m = s.match(/^(.+?[.!?])(\s|$)/);
  return (m ? m[1] : s).trim();
}

/** Deterministic copy from facts alone. Plain, accurate, never empty when a name exists. */
export function rulesCopy(facts: SpotlightFacts): SpotlightCopy {
  const name = t(facts.name?.value) || 'This business';
  const category = t(facts.category?.value);
  const city = t(facts.city?.value);
  const bio = t(facts.bio?.value);
  const offers = cleanOfferItems([...(facts.services?.value ?? []), ...(facts.products?.value ?? [])], 6);
  const where = city ? ` in ${city}` : '';

  const headlines = [
    `Meet ${name}`,
    category ? `${name}: ${category}${where}` : `${name}${where}`,
    city ? `${city}, meet ${name}` : `Say hello to ${name}`,
  ];
  const intro = bio
    ? bio
    : `${name} is ${category ? `a ${category.toLowerCase()} business` : 'a business'}${where}, open on NowOpen Africa.`;
  const out: SpotlightCopy = {};
  const put = (k: CopyKey, s: CopySection | undefined) => { if (s) out[k] = s; };
  put('headline', section(headlines, 'rules'));
  put('dek', section([category ? `${category}${where}` : (city ? `Open${where}` : '')], 'rules'));
  put('intro', section([intro], 'rules'));
  put('about', section([bio ? firstSentence(bio) : ''], 'rules'));
  put('offer', section([offers.join('\n')], 'rules'));
  put('question', section([`Have you tried ${name} yet?`], 'rules'));
  put('cta', section([`Find ${name} on NowOpen Africa`], 'rules'));
  return out;
}

type Parsed = { ok: true; copy: SpotlightCopy } | { ok: false; reason: string };

const asList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' ? [v] : [];

/** The model's JSON, optionally inside a ```json fence. Anything else is refused with a reason. */
export function parseWriterOutput(text: string): Parsed {
  const raw = (text ?? '').trim();
  if (!raw) return { ok: false, reason: 'The model returned nothing.' };
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'The model did not return readable JSON.' };
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'The model returned the wrong shape.' };

  const out: SpotlightCopy = {};
  const put = (k: CopyKey, opts: string[]) => { const s = section(opts, 'ai'); if (s) out[k] = s; };
  put('headline', asList(data.headlines ?? data.headline).slice(0, 5));
  put('dek', asList(data.dek));
  put('intro', asList(data.intros ?? data.intro).slice(0, 3));
  put('about', asList(data.about));
  const offer = asList(data.offer).map((s) => s.trim()).filter(Boolean).slice(0, 8);
  if (offer.length) out.offer = { options: [offer.join('\n')], chosen: 0, generatedBy: 'ai' };
  put('question', asList(data.question));
  put('cta', asList(data.cta));
  if (!Object.keys(out).length) return { ok: false, reason: 'The model returned none of the sections asked for.' };
  return { ok: true, copy: out };
}

const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|ng|co|africa|net|org|io|shop|store)(?:\/\S*)?\b/gi;
const HANDLE_RE = /(^|\s)@([A-Za-z0-9._]{2,30})\b/g;

const host = (u: string) => u.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];

function allowedSets(facts: SpotlightFacts) {
  const phones = new Set<string>();
  for (const k of ['phone', 'whatsapp'] as const) {
    const v = facts[k]?.confirmed ? facts[k]?.value ?? '' : '';
    for (const m of v.match(PHONE_RE) ?? []) phones.add(phoneKey(m));
    if (/^\+?\d{9,}$/.test(v.replace(/\D/g, ''))) phones.add(phoneKey(v));
  }
  const emails = new Set<string>();
  if (facts.email?.confirmed) emails.add(facts.email.value.toLowerCase());
  const hosts = new Set<string>(['nowopenafrica.com']);
  if (facts.website?.confirmed) hosts.add(host(facts.website.value));
  const handles = new Set<string>(['nowopenafrica']);
  if (facts.instagram?.confirmed) handles.add(facts.instagram.value.replace(/^@/, '').toLowerCase());
  return { phones, emails, hosts, handles };
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'(])/).map((s) => s.trim()).filter(Boolean);
}

/** What in this sentence is a contact detail the facts do not vouch for, if anything. */
function unvouched(s: string, allowed: ReturnType<typeof allowedSets>): string | null {
  for (const m of s.match(PHONE_RE) ?? []) {
    const digits = m.replace(/\D/g, '');
    if (digits.length >= 9 && !allowed.phones.has(phoneKey(m))) return m.trim();
  }
  for (const m of s.match(EMAIL_RE) ?? []) if (!allowed.emails.has(m.toLowerCase())) return m;
  const noEmails = s.replace(EMAIL_RE, ' ');
  for (const m of noEmails.match(URL_RE) ?? []) if (!allowed.hosts.has(host(m))) return m;
  for (const m of s.matchAll(HANDLE_RE)) if (!allowed.handles.has(m[2].toLowerCase())) return `@${m[2]}`;
  return null;
}

const STOP = new Set(['and', 'the', 'for', 'with', 'our', 'your', 'all', 'of', 'a', 'an', 'to', 'in', 'on']);
const stem = (w: string) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map(stem));

/**
 * An offer may be printed only when every word in it comes from one confirmed
 * service or product. "Goat" passes against "Goat meat"; "Free delivery to
 * Abuja" fails against "Delivery", because "free" and "Abuja" are claims.
 */
function offerAllowed(item: string, offers: string[]): boolean {
  const w = words(item);
  if (!w.size) return false;
  return offers.some((o) => {
    const ow = words(o);
    for (const x of w) if (!ow.has(x)) return false;
    return true;
  });
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Strip from the copy anything checkable that the confirmed facts do not
 * support. Returns what was removed, in words an admin can act on.
 */
export function guardCopy(copy: SpotlightCopy, facts: SpotlightFacts): { copy: SpotlightCopy; removed: string[] } {
  const allowed = allowedSets(facts);
  const offers = [
    ...(facts.services?.confirmed ? facts.services.value : []),
    ...(facts.products?.confirmed ? facts.products.value : []),
  ];
  const removed: string[] = [];
  const seen = new Set<string>();
  const out: SpotlightCopy = {};

  for (const key of COPY_KEYS) {
    const sec = copy[key];
    if (!sec) continue;
    if (key === 'offer') {
      const kept = sec.options.map((opt) => opt.split('\n').map((l) => l.trim()).filter(Boolean).filter((item) => {
        const clean = item.replace(/^[\s•\-*·]+/, '').trim();
        if (offerAllowed(clean, offers)) return true;
        removed.push(`Offer “${clean}” is not in the confirmed services or products.`);
        return false;
      }).join('\n')).filter(Boolean);
      if (kept.length) out.offer = { ...sec, options: kept, chosen: Math.min(sec.chosen, kept.length - 1) };
      continue;
    }
    const options = sec.options.map((opt, i) => {
      const keep = sentences(opt).filter((s) => {
        const bad = unvouched(s, allowed);
        if (bad) { removed.push(`${key}: removed “${bad}”, which is not a confirmed contact detail.`); return false; }
        const n = norm(s);
        if (n.length > 20 && i === sec.chosen) {
          if (seen.has(n)) { removed.push(`${key}: removed a sentence repeated from another section.`); return false; }
          seen.add(n);
        }
        return true;
      });
      return keep.join(' ');
    });
    const kept = options.filter((o) => o.trim());
    if (!kept.length) continue;
    const chosenText = options[sec.chosen]?.trim() ? options[sec.chosen] : kept[0];
    out[key] = { ...sec, options: kept, chosen: Math.max(0, kept.indexOf(chosenText)), edited: sec.edited };
  }
  return { copy: out, removed };
}

/** Replace one section with freshly generated options, keeping every other section as it was. */
export function mergeSection(copy: SpotlightCopy, key: CopyKey, incoming: SpotlightCopy): SpotlightCopy {
  const next = incoming[key];
  if (!next) return copy;
  return { ...copy, [key]: { ...next, chosen: 0, edited: null } };
}

/** What the writer function is given: confirmed facts only, flattened. */
export function writerBrief(facts: SpotlightFacts): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, f] of Object.entries(facts)) {
    if (!f || !f.confirmed) continue;
    out[k] = f.value as string | string[];
  }
  return out;
}
