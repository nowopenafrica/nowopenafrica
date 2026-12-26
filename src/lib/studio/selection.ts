import type { DesignObject, DesignPage } from './designDocument';
import { keepOnPage, MIN_SIZE, pageAspect, rotateAround } from './editorGeometry';

/**
 * Working on more than one object at a time.
 *
 * ── THE RULE THAT SHAPES ALL OF THIS ─────────────────────────────────────
 *
 * A multi-selection moves as ONE thing. Clamping each object to the page
 * separately is the obvious implementation and it silently deforms the
 * selection: drag three aligned captions towards the edge and the first one
 * stops while the others keep coming, so the user's careful spacing is
 * destroyed by a drag they will simply undo — if they notice. The group's
 * own bounds are clamped, and every object moves by the same amount or none
 * of them do.
 *
 * Alignment uses each object's stored box, not its rotated outline. That is a
 * deliberate simplification: it is predictable, it matches what the X/Y/W/H
 * fields show, and aligning by rotated extents would make the same button do
 * different things to two objects that look identical.
 */

/** Add or remove an id, the way a shift-click is expected to behave. */
export function toggleSelection(ids: readonly string[], id: string, additive: boolean): string[] {
  if (!additive) return [id];
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** The box containing every selected object, or null when nothing is selected. */
export function selectionBounds(
  page: DesignPage,
  ids: readonly string[],
): { x: number; y: number; w: number; h: number } | null {
  const chosen = page.objects.filter((o) => ids.includes(o.id));
  if (chosen.length === 0) return null;
  const left = Math.min(...chosen.map((o) => o.x));
  const top = Math.min(...chosen.map((o) => o.y));
  const right = Math.max(...chosen.map((o) => o.x + o.w));
  const bottom = Math.max(...chosen.map((o) => o.y + o.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/**
 * Move everything selected by the same amount.
 *
 * The delta is trimmed so part of the GROUP stays on the page. See the note
 * above: clamping the objects individually is what pulls a tidy row apart.
 */
export function moveSelection(
  page: DesignPage,
  ids: readonly string[],
  dx: number,
  dy: number,
): DesignPage {
  const bounds = selectionBounds(page, ids);
  if (!bounds || ids.length === 0) return page;

  const limitedX = keepOnPage(bounds.x + dx, bounds.w) - bounds.x;
  const limitedY = keepOnPage(bounds.y + dy, bounds.h) - bounds.y;
  if (limitedX === 0 && limitedY === 0) return page;

  return {
    ...page,
    objects: page.objects.map((o) => (ids.includes(o.id) ? { ...o, x: o.x + limitedX, y: o.y + limitedY } : o)),
  };
}

export type Align = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';

/** Where one object goes when aligned within a box. */
function alignedPosition(o: DesignObject, box: { x: number; y: number; w: number; h: number }, how: Align) {
  switch (how) {
    case 'left': return { x: box.x, y: o.y };
    case 'centre': return { x: box.x + (box.w - o.w) / 2, y: o.y };
    case 'right': return { x: box.x + box.w - o.w, y: o.y };
    case 'top': return { x: o.x, y: box.y };
    case 'middle': return { x: o.x, y: box.y + (box.h - o.h) / 2 };
    default: return { x: o.x, y: box.y + box.h - o.h };
  }
}

/**
 * Align the selection within its own bounds.
 *
 * Within the SELECTION, not the page: aligning two objects left should bring
 * them to the leftmost of the two, not fling them both against the edge of
 * the canvas. With one object selected there is nothing to align it to, so
 * the page is returned unchanged rather than moving it somewhere surprising.
 */
export function alignObjects(page: DesignPage, ids: readonly string[], how: Align): DesignPage {
  if (ids.length < 2) return page;
  const box = selectionBounds(page, ids);
  if (!box) return page;

  let changed = false;
  const objects = page.objects.map((o) => {
    if (!ids.includes(o.id)) return o;
    const at = alignedPosition(o, box, how);
    if (Math.abs(at.x - o.x) < 1e-9 && Math.abs(at.y - o.y) < 1e-9) return o;
    changed = true;
    return { ...o, x: at.x, y: at.y };
  });
  return changed ? { ...page, objects } : page;
}

/**
 * Even gaps between three or more objects.
 *
 * Fewer than three cannot be distributed — with two, the ends are already the
 * ends — so the page comes back untouched instead of the button appearing to
 * do nothing for a reason the user cannot see.
 */
export function distributeObjects(page: DesignPage, ids: readonly string[], axis: 'h' | 'v'): DesignPage {
  if (ids.length < 3) return page;
  const chosen = page.objects.filter((o) => ids.includes(o.id));
  if (chosen.length < 3) return page;

  const key = axis === 'h' ? 'x' : 'y';
  const size = axis === 'h' ? 'w' : 'h';
  const sorted = [...chosen].sort((a, b) => a[key] - b[key]);

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const span = (last[key] + last[size]) - first[key];
  const used = sorted.reduce((total, o) => total + o[size], 0);
  /* Negative when the objects overlap more than the span allows. */
  const gap = (span - used) / (sorted.length - 1);

  const placed = new Map<string, number>();
  let cursor = first[key];
  for (const o of sorted) {
    placed.set(o.id, cursor);
    cursor += o[size] + gap;
  }

  let changed = false;
  const objects = page.objects.map((o) => {
    const to = placed.get(o.id);
    if (to === undefined || Math.abs(to - o[key]) < 1e-9) return o;
    changed = true;
    return { ...o, [key]: to };
  });
  return changed ? { ...page, objects } : page;
}

/**
 * The box round what a selection really covers on the page, tilted things
 * included. This is what the handles sit on.
 */
export function outerBounds(page: DesignPage, ids: readonly string[]): { x: number; y: number; w: number; h: number } | null {
  const a = pageAspect(page);
  const xs: number[] = []; const ys: number[] = [];
  for (const o of page.objects) {
    if (!ids.includes(o.id)) continue;
    const cx = o.x + o.w / 2; const cy = (o.y + o.h / 2) * a;
    for (const [px, py] of [[o.x, o.y], [o.x + o.w, o.y], [o.x, o.y + o.h], [o.x + o.w, o.y + o.h]]) {
      const p = rotateAround(px, py * a, cx, cy, o.rotation || 0);
      xs.push(p.x); ys.push(p.y / a);
    }
  }
  if (!xs.length) return null;
  const x = Math.min(...xs); const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Lengths that are part of how an object looks, grown with it. */
function grow(o: DesignObject, s: number): DesignObject {
  const out = { ...o } as DesignObject;
  if (out.shadow) out.shadow = { ...out.shadow, x: out.shadow.x * s, y: out.shadow.y * s, blur: out.shadow.blur * s };
  if (out.outline) out.outline = { ...out.outline, width: out.outline.width * s };
  if (out.blur) out.blur *= s;
  if (out.type === 'text') { out.size *= s; if (out.shadows) out.shadows = out.shadows.map((x) => ({ ...x, x: x.x * s, y: x.y * s, blur: x.blur * s })); if (out.depth) out.depth = { ...out.depth, x: out.depth.x * s, y: out.depth.y * s }; }
  if (out.type === 'image' && out.cornerRadius) out.cornerRadius *= s;
  if (out.type === 'shape') {
    if (out.cornerRadius) out.cornerRadius *= s;
    if (out.strokeWidth) out.strokeWidth *= s;
  }
  return out;
}

/**
 * Resize everything selected as one thing, by `sx` and `sy` from a fixed
 * point. An even resize takes type, outlines and shadows with it; an uneven
 * one changes boxes only, so words reflow instead of being squashed.
 */
export function scaleSelection(page: DesignPage, ids: readonly string[], sx: number, sy: number, from: { x: number; y: number }): DesignPage {
  if (!(sx > 0) || !(sy > 0) || (sx === 1 && sy === 1)) return page;
  const even = Math.abs(sx - sy) < 1e-6;
  const small = page.objects.some((o) => ids.includes(o.id) && ((sx < 1 && o.w * sx < MIN_SIZE / 4) || (sy < 1 && o.h * sy < MIN_SIZE / 20)));
  if (small) return page;
  return {
    ...page,
    objects: page.objects.map((o) => {
      if (!ids.includes(o.id)) return o;
      const w = o.w * sx; const h = o.h * sy;
      const cx = from.x + (o.x + o.w / 2 - from.x) * sx; const cy = from.y + (o.y + o.h / 2 - from.y) * sy;
      return { ...(even ? grow(o, sx) : o), x: cx - w / 2, y: cy - h / 2, w, h };
    }),
  };
}

/** Turn everything selected about one point, the way one object would turn. */
export function rotateSelection(page: DesignPage, ids: readonly string[], degrees: number, about: { x: number; y: number }): DesignPage {
  if (!degrees) return page;
  const a = pageAspect(page);
  return {
    ...page,
    objects: page.objects.map((o) => {
      if (!ids.includes(o.id)) return o;
      const c = rotateAround(o.x + o.w / 2, (o.y + o.h / 2) * a, about.x, about.y * a, degrees);
      return { ...o, x: c.x - o.w / 2, y: c.y / a - o.h / 2, rotation: (((o.rotation || 0) + degrees) % 360 + 360) % 360 };
    }),
  };
}

/** Mirror a selection across its own middle. Words change place but stay readable. */
export function flipSelection(page: DesignPage, ids: readonly string[], axis: 'x' | 'y'): DesignPage {
  const box = outerBounds(page, ids);
  if (!box) return page;
  return {
    ...page,
    objects: page.objects.map((o) => {
      if (!ids.includes(o.id)) return o;
      const at = axis === 'x' ? { x: 2 * box.x + box.w - o.x - o.w } : { y: 2 * box.y + box.h - o.y - o.h };
      const turn = o.rotation ? { rotation: (360 - o.rotation) % 360 } : {};
      if (o.type === 'text') return { ...o, ...at, ...turn };
      return { ...o, ...at, ...turn, ...(axis === 'x' ? { flipX: !o.flipX || undefined } : { flipY: !o.flipY || undefined }) } as DesignObject;
    }),
  };
}

/** Line the selection up with the page itself, keeping it together. */
export function alignToPage(page: DesignPage, ids: readonly string[], how: Align): DesignPage {
  const b = outerBounds(page, ids);
  if (!b) return page;
  const dx = how === 'left' ? -b.x : how === 'centre' ? 0.5 - b.w / 2 - b.x : how === 'right' ? 1 - b.w - b.x : 0;
  const dy = how === 'top' ? -b.y : how === 'middle' ? 0.5 - b.h / 2 - b.y : how === 'bottom' ? 1 - b.h - b.y : 0;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return page;
  return { ...page, objects: page.objects.map((o) => (ids.includes(o.id) ? { ...o, x: o.x + dx, y: o.y + dy } : o)) };
}

/** Align or space out whole things: a group moves as one and keeps its inside. */
export function arrangeUnits(page: DesignPage, units: readonly { id: string; leaves: string[] }[], arrange: (p: DesignPage, ids: string[]) => DesignPage): DesignPage {
  const boxes = units.map((u) => ({ u, box: selectionBounds(page, u.leaves) })).filter((x) => !!x.box);
  const stand = { ...page, objects: boxes.map(({ u, box }) => ({ ...box!, id: u.id, type: 'shape', name: '', rotation: 0, opacity: 1, visible: true, locked: false, z: 1 }) as DesignObject) };
  const placed = arrange(stand, units.map((u) => u.id));
  if (placed === stand) return page;
  const by = new Map<string, [number, number]>();
  boxes.forEach(({ u, box }) => {
    const to = placed.objects.find((o) => o.id === u.id)!;
    u.leaves.forEach((l) => by.set(l, [to.x - box!.x, to.y - box!.y]));
  });
  return { ...page, objects: page.objects.map((o) => { const d = by.get(o.id); return d ? { ...o, x: o.x + d[0], y: o.y + d[1] } : o; }) };
}
