import type { CSSProperties } from 'react';

/**
 * The colour a business page is built around.
 *
 * An owner's own colour wins (`brand_color`, once that column exists). Without
 * one the page takes a colour for the trade. That is a page style, not a claim
 * about the brand, so nothing may call it "your brand colour".
 */
const DEFAULT_COLOUR = '#1d4fd8';

const TRADE_COLOURS: [RegExp, string][] = [
  [/restaurant|food|caf|bakery|suya|grill|shawarma|kebab|caterer|catering|meat|poultry/i, '#a8431c'],
  [/hospital|clinic|dental|pharmacy|health|veterinary|optic|laborator/i, '#0f6f68'],
  [/salon|barber|beauty|spa|cosmetic|fashion|apparel|boutique|tailor|jewel|wedding|event/i, '#96234f'],
  [/agric|farm|produce|fruit|garden|grocery|supermarket|environment/i, '#2f6b2a'],
  [/hotel|lodging|guesthouse|short-let|travel|tourism/i, '#175e80'],
  [/construct|manufactur|automotive|car |spare|repair|logistic|transport|engineer|electric|plumb/i, '#8a4b0f'],
  [/legal|law|account|insurance|financ|bank|consult|government/i, '#2b3f6b'],
  [/bar |lounge|music|night|entertain/i, '#6a2c8f'],
];

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

const toHex = (rgb: Rgb) => `#${rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((n, i) => n + (b[i] - n) * t) as Rgb;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((n) => {
    const s = n / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of white text on this colour. */
export function contrastWithWhite(hex: string): number {
  const rgb = toRgb(hex);
  return rgb ? 1.05 / (luminance(rgb) + 0.05) : 1;
}

/** Darken in small steps until white text on it is readable. */
export function readableUnderWhite(hex: string): string {
  let rgb = toRgb(hex);
  if (!rgb) return DEFAULT_COLOUR;
  while (contrastWithWhite(toHex(rgb)) < 4.6) rgb = mix(rgb, [0, 0, 0], 0.06);
  return toHex(rgb);
}

export function pageColour(business: { brand_color?: string | null; category?: string | null }): string {
  if (business.brand_color && toRgb(business.brand_color)) return readableUnderWhite(business.brand_color);
  const category = `${business.category ?? ''} `;
  return TRADE_COLOURS.find(([re]) => re.test(category))?.[1] ?? DEFAULT_COLOUR;
}

/** The page's CSS variables: fill, readable text on light, readable text on dark, tint, deep. */
export function pageVars(hex: string): CSSProperties {
  const rgb = toRgb(hex) ?? toRgb(DEFAULT_COLOUR)!;
  return {
    '--bp': toHex(rgb),
    '--bp-hover': toHex(mix(rgb, [0, 0, 0], 0.16)),
    '--bp-light': toHex(mix(rgb, [255, 255, 255], 0.55)),
    '--bp-soft': toHex(mix(rgb, [255, 255, 255], 0.93)),
    '--bp-tint': toHex(mix(rgb, [255, 255, 255], 0.84)),
    '--bp-deep': toHex(mix(rgb, [6, 9, 20], 0.86)),
    '--bp-text': toHex(mix(rgb, [0, 0, 0], 0.35)),
  } as CSSProperties;
}
