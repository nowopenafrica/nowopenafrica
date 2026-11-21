/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/spotlight/display.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/**
 * What a spotlight actually prints for its headline, introduction and offers.
 *
 * Written copy wins. Where a section has not been written yet, the confirmed
 * facts stand in, so a spotlight whose facts are ticked never shows empty
 * boxes: the business name as the headline, its own description as the
 * introduction, its confirmed services and products as "What they offer".
 */
import { copyText, factText, offerItems, type SpotlightProject } from './types.ts';

const HEADER = /^(price ?list|prices?|also available|available( now)?|menu|our menu|services|our services|products|our products|offers?|order now|dm (us )?to order|new)[:!.]*$/i;
const PRICE = /(₦|\bngn|\bn(?=\s?\d)|\bnaira|\$|£|€)\s?[\d.,]+\s?(k|m)?|\b\d{1,3}(,\d{3})+\b|\b\d+(\.\d+)?\s?(k|m)\b|\b\d{4,}\b/gi;

/**
 * An offer list fit to print. Caption scraps come with list headers
 * ("PRICELIST", "ALSO AVAILABLE*"), decoration (asterisks, bullets, emoji) and
 * prices. Prices are dropped on purpose: a caption's price was true the week
 * it was posted and misleading after.
 */
export function cleanOfferItems(items: string[], max = 8): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    let t = String(raw ?? '')
      .replace(/️/g, '')
      .replace(/[*•·✅✔⭐\u{1F300}-\u{1FAFF}]/gu, ' ')
      .replace(PRICE, ' ')
      .replace(/\(\s*\)/g, ' ')
      .replace(/\s*[-–:|@]+\s*$/g, '')
      .replace(/^\s*[-–:|]+\s*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!t || HEADER.test(t) || t.length < 2 || !/[a-z]/i.test(t)) continue;
    // ALL-CAPS one-word labels are headers; keep real names like "BBQ".
    if (/^[A-Z\s]{5,}$/.test(t) && t.split(' ').length <= 3) continue;
    if (t.length > 48) t = `${t.slice(0, 46).replace(/\s+\S*$/, '')}…`;
    t = t.charAt(0).toUpperCase() + t.slice(1);
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

export function displayHeadline(p: SpotlightProject): string {
  return copyText(p.copy, 'headline') || factText(p.facts, 'name') || p.title;
}

export function displayIntro(p: SpotlightProject): string {
  const written = copyText(p.copy, 'intro') || copyText(p.copy, 'about');
  if (written) return written;
  return p.facts.bio?.confirmed ? factText(p.facts, 'bio') : '';
}

export function displayOffers(p: SpotlightProject): string[] {
  const written = offerItems(p.copy);
  if (written.length) return written;
  return cleanOfferItems([
    ...(p.facts.services?.confirmed ? p.facts.services.value : []),
    ...(p.facts.products?.confirmed ? p.facts.products.value : []),
  ]);
}
