/**
 * Bringing an SVG in as editable objects.
 *
 * ── WHAT COMES IN EDITABLE, AND WHAT DOES NOT ────────────────────────────
 *
 *   - `<text>` becomes a text object; upright rectangles, ellipses and level
 *     lines become shapes; every path, polygon and tilted shape becomes a
 *     vector object with its own colours. `<g>` becomes a group.
 *   - Embedded pictures, patterns, filters, clipping and masks have no
 *     equivalent and are left out, and the import says how many.
 *
 * A drawing in more than MAX_PIECES pieces arrives as one vector object whose
 * colours can be changed and which can be broken apart, because sixty loose
 * outlines in the layers list help nobody.
 *
 * ── WHY THE FILE IS SANITISED FIRST ──────────────────────────────────────
 *
 * An SVG is a document, not an image: it can carry <script>, event handler
 * attributes, <foreignObject> with arbitrary HTML, and external references
 * that fetch on render. Any of those, rendered inside this app, runs with the
 * app's own origin and the signed-in user's session. Everything below is
 * removed before the file is parsed for content or shown on a canvas.
 */

import type { DesignObject, DesignPage } from './designDocument';
import { walkSvg } from './importSvgWalk';
import { DANGEROUS_TAGS, isUnsafeAttribute } from './svgSanitise.mjs';

export interface SvgImport {
  /** The sanitised artwork, safe to render. */
  artwork: string;
  width: number;
  height: number;
  objects: DesignObject[];
  /** Elements that became editable objects. */
  editable: number;
  /** Elements that could not be brought in. */
  skipped: number;
  /** What was removed for safety, so it can be said out loud. */
  removed: string[];
}

/* DANGEROUS_TAGS and isUnsafeAttribute live in svgSanitise.mjs, shared with the asset intake script. */

const num = (v: string | null, fallback = 0): number => {
  const n = Number.parseFloat(v ?? '');
  return Number.isFinite(n) ? n : fallback;
};

/**
 * Strip everything that could execute or fetch.
 *
 * Returns what it removed so the UI can say so — a file quietly altered is a
 * file somebody will wonder about later.
 */
export function sanitiseSvg(doc: Document): string[] {
  const removed: string[] = [];
  const root = doc.documentElement;

  /*
   * Matched by NAME, not by selector.
   *
   * An SVG is parsed as XML, where selectors are case-sensitive — so
   * `querySelectorAll('foreignobject')` matches nothing at all, because the
   * element is spelled `foreignObject`. The sanitiser looked like it worked
   * and silently left the most dangerous element in the file. Comparing
   * lowercased node names cannot miss a capital letter.
   */
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (DANGEROUS_TAGS.includes(el.nodeName.toLowerCase()) && el !== root) {
      removed.push(el.nodeName.toLowerCase());
      el.remove();
    }
  }

  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      /* Event handlers, and any reference that would fetch from elsewhere. */
      if (isUnsafeAttribute(name, attr.value)) {
        removed.push(name);
        el.removeAttribute(attr.name);
      }
    }
  }

  return [...new Set(removed)];
}

/** The artboard an SVG declares, from viewBox or width/height. */
export function svgSize(root: Element): { width: number; height: number } {
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (box.length === 4 && box.every((n) => Number.isFinite(n)) && box[2] > 0 && box[3] > 0) {
    return { width: box[2], height: box[3] };
  }
  const width = num(root.getAttribute('width'), 0);
  const height = num(root.getAttribute('height'), 0);
  if (width > 0 && height > 0) return { width, height };
  /* A file with no stated size still has to land on a canvas. */
  return { width: 1080, height: 1080 };
}

/**
 * Read an SVG file into a document's worth of objects.
 *
 * `parse` is injected so this can be tested without a browser; in the app it
 * is `new DOMParser().parseFromString`.
 */
export function importSvg(
  source: string,
  parse: (text: string) => Document,
): SvgImport | { error: string } {
  let doc: Document;
  try {
    doc = parse(source);
  } catch {
    return { error: 'That file could not be read as an SVG.' };
  }

  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    return { error: 'That file is not an SVG, or it is damaged.' };
  }

  const removed = sanitiseSvg(doc);
  const { width, height } = svgSize(root);

  return { artwork: new XMLSerializer().serializeToString(doc), width, height, removed, ...walkSvg(root, { width, height }) };
}

/** Put imported objects on a page at their own proportions, `share` of it at most, centred. */
export function fitImport(result: Pick<SvgImport, 'objects' | 'width' | 'height'>, page: Pick<DesignPage, 'width' | 'height'>, share = 0.7): DesignObject[] {
  const s = Math.min((page.width * share) / result.width, (page.height * share) / result.height);
  const [w, h] = [(result.width * s) / page.width, (result.height * s) / page.height];
  const [x, y] = [(1 - w) / 2, (1 - h) / 2];
  return result.objects.map((o) => {
    const out = { ...o, x: x + o.x * w, y: y + o.y * h, w: o.w * w, h: o.h * h } as DesignObject;
    if (out.type === 'text') out.size *= w;
    if (out.type === 'shape') { if (out.cornerRadius) out.cornerRadius *= w; if (out.strokeWidth) out.strokeWidth *= w; }
    return out;
  });
}

/** What to tell the user about what they just imported. */
export function importSummary(result: SvgImport): string {
  const parts: string[] = [];
  parts.push(result.editable === 1 ? '1 element is editable' : `${result.editable} elements are editable`);
  if (result.skipped > 0) parts.push(`${result.skipped} could not be brought in (pictures, patterns or effects inside the file)`);
  if (result.removed.length > 0) parts.push('scripts and external references were removed');
  return `${parts.join(', ')}.`;
}
