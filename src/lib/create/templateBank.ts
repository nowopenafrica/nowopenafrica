/**
 * The Template Bank: the founder's Claude Design boards, shown on Create
 * exactly as they were designed.
 *
 * ── WHAT IT IS, AND WHY IT IS NOT design_templates ───────────────────────
 *
 * 744 designs across 14 batches of the Creative Atlas, drawn in Claude
 * Design on two canvases (directions A–E and F–H), each for a fictional demo
 * brand marked DEMO BRAND. The upload table holds the house slot layout,
 * which re-draws a design in a house look: right for a layout, wrong for a
 * finished piece the founder wants shown as drawn.
 *
 * So each board is rendered in a real browser (scripts/template-bank) into:
 *   preview/<id>.webp  the board itself: what a card on Create shows
 *   doc/<id>.json      a Studio document: every run of words as editable
 *                      text and every plain box as a shape, on a locked
 *                      artwork layer holding what the editor cannot (SVG
 *                      marks, patterns, photo slots)
 *   art/<id>.webp      that artwork layer
 *
 * The files live in the `template-bank` Storage bucket, never in git: 654
 * designs of pictures would put a hundred megabytes into every clone. The
 * catalogue that names them (templateBankData.ts) is small and is code, so
 * it is reviewed and tested like the rest of Create.
 */

/**
 * Where the bank's files are served from.
 *
 * Production: the public `template-bank` bucket. The dev server serves the
 * converter's own output from public/template-bank/ (git-ignored), so a new
 * batch can be checked before anything is uploaded. VITE_TEMPLATE_BANK_BASE
 * overrides both.
 */
export function templateBankBase(): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
  const local = env.VITE_TEMPLATE_BANK_BASE ?? (env.DEV ? '/template-bank/' : undefined);
  if (local) return local.endsWith('/') ? local : `${local}/`;
  const supabase = env.VITE_SUPABASE_URL ?? '';
  return `${supabase.replace(/\/$/, '')}/storage/v1/object/public/template-bank/`;
}

/** A file in the bank, e.g. `preview/ig-mamapot.webp`. Never a path outside it. */
export function templateBankUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  if (!/^(preview|art|doc)\/[a-z0-9-]+\.(webp|json)$/.test(clean)) {
    throw new Error(`Not a Template Bank file: ${path}`);
  }
  return templateBankBase() + clean;
}

/** One design in the bank, as the catalogue lists it. */
export interface BankDesign {
  /** The board's file name, lower-cased without `.dc.html`. Stable: it is the URL. */
  id: string;
  /** The title as it reads on the canvas, e.g. "IG post · E · Weekly deal (Mama Pot)". */
  title: string;
  /** What the design is, in plain words: "Weekly deal". */
  name: string;
  /** The fictional demo brand it is drawn for. */
  brand: string;
  /** Design direction letter on the canvas, A–H. */
  direction: string;
  /** Batch on the canvas, e.g. "01–04 Core set". */
  batch: string;
  /** Atlas placement: the creative type's slug (src/lib/atlas). */
  atlasType: string;
  /** Pixel size the board was drawn at. */
  width: number;
  height: number;
  /** Two-sided or multi-panel pieces: the other boards of the same piece, in order. */
  sides?: string[];
  /** Page names when they are not Front and Back (a tri-fold's Outside and Inside). */
  pageNames?: string[];
}

export const bankPreview = (id: string) => templateBankUrl(`preview/${id}.webp`);
export const bankDocument = (id: string) => templateBankUrl(`doc/${id}.json`);
