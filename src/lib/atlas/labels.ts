/**
 * How Atlas facts are said to a customer. Wording only; no taxonomy here.
 */
import type { Medium, SpecPreset, SpecStatus } from './types';

export const MEDIUM_LABEL: Record<Medium, string> = {
  screen: 'Digital',
  document: 'Document',
  print: 'Print',
  'large-format': 'Large format',
  spatial: 'Signage & spaces',
  packaging: 'Packaging',
  textile: 'Apparel',
  motion: 'Animated',
  video: 'Video',
  photo: 'Photography',
  audio: 'Audio',
  '3d': '3D',
  strategy: 'Campaign plan',
};

/** The trust label on every size: never present a common size as official. */
export const STATUS_LABEL: Record<SpecStatus, { label: string; explain: string }> = {
  'iso-standard': { label: 'Standard size', explain: 'Defined by a published standard.' },
  'platform-common': { label: 'Platform size', explain: 'What the platform commonly uses. Platforms change sizes without notice.' },
  'industry-common': { label: 'Common size', explain: 'A usual trade size. Printers vary, so check with yours.' },
  'market-common': { label: 'Local market size', explain: 'Common in this market. Confirm the exact size with the site owner.' },
  supplier: { label: 'Supplier size', explain: 'Given by the supplier or media owner. Confirm before artwork.' },
};

/** "NG" → "Nigeria". Falls back to the code where the browser has no names. */
export function marketName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/** "1080 × 1350 px", "85 × 55 mm", or null when the spec has no size. */
export function sizeText(s: SpecPreset): string | null {
  if (!s.w || !s.h) return null;
  return `${num(s.w)} × ${num(s.h)} ${s.unit ?? ''}`.trim();
}

/** The production facts of a spec, in reading order, skipping what is not set. */
export function specFacts(s: SpecPreset): string[] {
  const out: string[] = [];
  if (s.colour) out.push(s.colour === 'CMYK' ? 'CMYK for print' : s.colour === 'RGB' ? 'RGB for screens' : 'RGB and CMYK');
  if (s.dpi) out.push(`${s.dpi} dpi`);
  if (s.bleedMm) out.push(`${s.bleedMm} mm bleed`);
  if (s.safeMm) out.push(`${s.safeMm} mm safe area`);
  if (s.fps) out.push(`${s.fps} fps`);
  if (s.durationSec?.length) out.push(`${s.durationSec.join(' / ')} s`);
  if (s.codec) out.push(s.codec);
  if (s.formats?.length) out.push(s.formats.join(', '));
  if (s.maxFileMb) out.push(`max ${s.maxFileMb} MB`);
  if (s.market) out.push(marketName(s.market));
  return out;
}
