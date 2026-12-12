/**
 * The words as the browser actually draws them.
 *
 * The house checks estimate a line's width from a per-font advance, and the
 * fitter reads the slot's own font, while TemplateSurface draws the look's
 * typeface. Under a wide display face a headline the estimate calls one line
 * wraps to two and runs into whatever is below. This measures the drawn
 * lines instead. Run in a page served by the dev server, after rendering a
 * template with TemplateSurface into `root`.
 *
 *   problems = auditDrawn(root, template, width, height)
 */
import { shapeGeometry, type DesignTemplate } from '../../src/lib/designTemplates';

interface Box { x: number; y: number; w: number; h: number }

/** The line boxes of every piece of text, grouped by the root child (slot or list row) it belongs to. */
function lineBoxes(root: HTMLElement): { group: Element; label: string; boxes: Box[] }[] {
  const origin = root.getBoundingClientRect();
  const out = new Map<Element, { label: string; boxes: Box[] }>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim()) continue;
    let group: Element | null = n.parentElement;
    while (group && group.parentElement && group.parentElement !== root && group.parentElement.parentElement !== root) {
      group = group.parentElement;
    }
    if (!group) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const entry = out.get(group) ?? { label: '', boxes: [] };
    entry.label = (entry.label + ' ' + n.textContent.trim()).trim().slice(0, 40);
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      entry.boxes.push({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height });
    }
    out.set(group, entry);
  }
  return [...out].map(([group, v]) => ({ group, ...v }));
}

const intersect = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Ink, not the line box: a line's half-leading may touch its neighbour's. */
const ink = (b: Box): Box => ({ x: b.x, y: b.y + b.h * 0.18, w: b.w, h: b.h * 0.64 });
/* Against a shape, ascenders and descenders count: a "g" dipping into a bar is crowding. */
const glyphs = (b: Box): Box => ({ x: b.x, y: b.y + b.h * 0.04, w: b.w, h: b.h * 0.92 });

export function auditDrawn(root: HTMLElement, tpl: DesignTemplate, width: number, height: number): string[] {
  const problems: string[] = [];
  const groups = lineBoxes(root);

  /* Words cut off: an element that clips its own content. */
  root.querySelectorAll<HTMLElement>('*').forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis' || cs.overflowX === 'hidden') {
      if (el.scrollWidth > el.clientWidth + 1 && el.textContent?.trim()) problems.push(`cut off: "${el.textContent.trim().slice(0, 30)}"`);
    }
  });

  /* Off the canvas. */
  for (const g of groups) for (const b of g.boxes.map(ink)) {
    if (b.x < -1 || b.y < -1 || b.x + b.w > width + 1 || b.y + b.h > height + 1) problems.push(`off the canvas: "${g.label}"`);
  }

  /* Two pieces of text on top of each other. */
  for (let i = 0; i < groups.length; i += 1) {
    for (let j = i + 1; j < groups.length; j += 1) {
      const hit = groups[i].boxes.some((a) => groups[j].boxes.some((b) => intersect(ink(a), ink(b)) > 4));
      if (hit) problems.push(`overlap: "${groups[i].label}" / "${groups[j].label}"`);
    }
  }

  /* Words across a shape's edge: some of the ink on it, some off. */
  const shapes = (tpl.shapes ?? []).filter((s) => s.kind !== 'ring').map((s) => shapeGeometry(s, width, height));
  const inside = (x: number, y: number, g: (typeof shapes)[number]) =>
    g.kind === 'circle' ? (x - g.cx) ** 2 + (y - g.cy) ** 2 <= g.r ** 2
      : g.kind === 'rect' ? x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h : false;
  for (const g of groups) {
    for (const b of g.boxes.map(glyphs)) {
      for (const s of shapes) {
        let partial = false;
        if (s.kind === 'rect') {
          /* Exact: some of the glyph box on the rect and some off it. */
          const a = intersect(b, { x: s.x, y: s.y, w: s.w, h: s.h });
          partial = a > 2 && a < b.w * b.h - 2;
        } else {
          let on = 0; let n = 0;
          for (let iy = 0; iy < 6; iy += 1) for (let ix = 0; ix < 12; ix += 1) {
            n += 1;
            if (inside(b.x + (b.w * (ix + 0.5)) / 12, b.y + (b.h * (iy + 0.5)) / 6, s)) on += 1;
          }
          partial = on > 0 && on < n;
        }
        if (partial) { problems.push(`across a shape edge: "${g.label}"`); break; }
      }
    }
  }
  return [...new Set(problems)];
}
