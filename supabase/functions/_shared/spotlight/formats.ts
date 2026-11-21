/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/spotlight/formats.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/** The six outputs of a spotlight. Sizes are the ones the design doc fixes. */
export type ImageFormat = 'portrait' | 'square' | 'story' | 'landscape';
export type FormatKey = ImageFormat | 'pdf';
export type ExportKind = FormatKey | 'mp4';

export interface FormatSpec { key: FormatKey; label: string; width: number; height: number; note: string }

export const SPOTLIGHT_FORMATS: Record<FormatKey, FormatSpec> = {
  portrait: { key: 'portrait', label: 'Portrait', width: 1080, height: 1350, note: 'Instagram and Facebook feed, 4:5' },
  square: { key: 'square', label: 'Square', width: 1080, height: 1080, note: 'Feed post, 1:1' },
  story: { key: 'story', label: 'Story', width: 1080, height: 1920, note: 'Stories and Reels cover, 9:16' },
  landscape: { key: 'landscape', label: 'Landscape', width: 1920, height: 1080, note: 'Web, YouTube, LinkedIn, 16:9' },
  /** A4 at 300 dpi; two pages. */
  pdf: { key: 'pdf', label: 'PDF (A4)', width: 2480, height: 3508, note: 'Two-page A4 publication, 300 dpi' },
};

export const IMAGE_FORMATS: ImageFormat[] = ['portrait', 'square', 'story', 'landscape'];
export const FORMAT_ORDER: FormatKey[] = ['portrait', 'square', 'story', 'landscape', 'pdf'];

export const VIDEO_SECONDS = [10, 15, 30] as const;
export type VideoSeconds = (typeof VIDEO_SECONDS)[number];

/**
 * nowopen-spotlight-<name>[-<detail>]-<kind>.<ext>. Only the NAME is shortened
 * (to 40 characters): the detail ("story-15s") is never cut, so a long
 * business name cannot turn "-10s" into "-1".
 */
export function exportFileName(slugSource: string, kind: ExportKind, page?: number, detail?: string): string {
  const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const slug = slugify(slugSource || 'business').slice(0, 40).replace(/-+$/, '') || 'business';
  const extra = detail ? `-${slugify(detail)}` : '';
  const ext = kind === 'pdf' ? 'pdf' : kind === 'mp4' ? 'mp4' : 'png';
  return `nowopen-spotlight-${slug}${extra}-${kind}${page != null ? `-p${page + 1}` : ''}.${ext}`;
}
