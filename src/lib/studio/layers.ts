import type { DesignObject, DesignPage } from './designDocument';
import { inPaintOrder } from './designDocument';
import { ancestorsOf, leavesOf } from './hierarchy';

/**
 * Stacking, hiding and locking.
 *
 * ── WHY z IS RENUMBERED RATHER THAN NUDGED ───────────────────────────────
 *
 * The obvious implementation of "bring forward" is `z + 1`. It works until
 * two objects share a z — which they do, because templates convert whole
 * slots at once — and then the swap moves nothing, or moves two things at
 * once, depending on how the sort happens to break the tie that day.
 *
 * So every reorder renumbers the page: take the current paint order, swap two
 * neighbours in that list, and write z back as 1..n. The result is independent
 * of whatever the z values were before, and ties cannot survive it.
 *
 * ── WHY A NO-OP RETURNS THE SAME PAGE ────────────────────────────────────
 *
 * "Bring forward" on the topmost object changes nothing. Returning a new page
 * anyway would record an undo entry that restores an identical document — a
 * press of undo that visibly does nothing, which is the exact complaint this
 * editor already had once. Identity is how the caller knows not to record it.
 */

/** Objects top-first, which is how a layers list reads. */
export const layerList = (page: DesignPage): DesignObject[] => [...inPaintOrder(page)].reverse();

export type LayerMove = 'up' | 'down' | 'top' | 'bottom';

/**
 * Things with the same parent, back to front. A group stands where its
 * frontmost member is.
 */
export function siblings(page: DesignPage, parentId: string | null): DesignObject[] {
  const rank = new Map(inPaintOrder(page).map((o, i) => [o.id, i]));
  const at = (o: DesignObject) => (o.type === 'group' ? Math.max(rank.get(o.id)!, ...leavesOf(page, o.id).map((l) => rank.get(l)!)) : rank.get(o.id)!);
  return page.objects.filter((o) => (o.parentId ?? null) === parentId).map((o) => ({ o, at: at(o) })).sort((a, b) => a.at - b.at).map((x) => x.o);
}

/** Renumber 1..n from the tree, so every group is one unbroken run. */
function renumber(page: DesignPage, parentId: string | null, order: DesignObject[], under = (id: string | null) => siblings(page, id)): DesignPage {
  const out: string[] = [];
  const walk = (list: DesignObject[]) => list.forEach((o) => {
    out.push(o.id);
    if (o.type === 'group') walk(o.id === parentId ? order : under(o.id));
  });
  walk(parentId === null ? order : under(null));
  const depth = new Map(out.map((id, i) => [id, i + 1]));
  return { ...page, objects: page.objects.map((o) => ({ ...o, z: depth.get(o.id) ?? o.z })) };
}
export const asBlock = (page: DesignPage): DesignPage => renumber(page, null, siblings(page, null));

/**
 * Move one object, or a whole group, past its neighbours. `up` means towards
 * the viewer. Something inside a group moves among that group's members.
 * Returns the SAME page when it is already as far as it goes.
 */
export function moveLayer(page: DesignPage, id: string, move: LayerMove): DesignPage {
  const parentId = page.objects.find((o) => o.id === id)?.parentId ?? null;
  const order = siblings(page, parentId);
  const from = order.findIndex((o) => o.id === id);
  if (from < 0) return page;
  const to = move === 'up' ? from + 1 : move === 'down' ? from - 1 : move === 'top' ? order.length - 1 : 0;
  if (to === from || to < 0 || to >= order.length) return page;
  const next = [...order];
  next.splice(to, 0, ...next.splice(from, 1));
  return renumber(page, parentId, next);
}

/** True when the move would do nothing, so a button can say so. */
export function canMove(page: DesignPage, id: string, move: LayerMove): boolean {
  return moveLayer(page, id, move) !== page;
}

function setField<K extends 'visible' | 'locked'>(
  page: DesignPage, id: string, field: K, value: boolean,
): DesignPage {
  const current = page.objects.find((o) => o.id === id);
  if (!current || current[field] === value) return page;
  return { ...page, objects: page.objects.map((o) => (o.id === id ? { ...o, [field]: value } : o)) };
}

/**
 * Hide or show.
 *
 * A hidden object stays in the document and in this list — it is the only way
 * back, since nothing on the canvas can be clicked to reach it.
 */
export const setVisible = (page: DesignPage, id: string, visible: boolean): DesignPage =>
  setField(page, id, 'visible', visible);

/**
 * Lock or unlock.
 *
 * A locked object cannot be hit by a click or dragged, which is the point.
 * It must therefore remain selectable FROM THIS LIST, or locking something
 * would be irreversible.
 */
export const setLocked = (page: DesignPage, id: string, locked: boolean): DesignPage =>
  setField(page, id, 'locked', locked);

/** The longest name worth storing; the panel shows far less. */
export const MAX_LAYER_NAME = 60;

export function renameLayer(page: DesignPage, id: string, name: string): DesignPage {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_LAYER_NAME);
  const current = page.objects.find((o) => o.id === id);
  if (!current || !clean || clean === current.name) return page;
  return { ...page, objects: page.objects.map((o) => (o.id === id ? { ...o, name: clean } : o)) };
}

/**
 * What to call a layer that has no name worth showing.
 *
 * Falls back to the object's own words before its type, because "Opening
 * Saturday" identifies a layer and "Text" does not.
 */
export function layerLabel(object: DesignObject): string {
  if (object.name?.trim()) return object.name.trim();
  if (object.type === 'text') {
    const text = (object as { text?: string }).text?.replace(/\s+/g, ' ').trim();
    if (text) return text.slice(0, 40);
  }
  return object.type.charAt(0).toUpperCase() + object.type.slice(1);
}

/**
 * Drag and drop in the layers list: put a layer directly above or below
 * another one, or `inside` a group, in front of what is there.
 *
 * It joins whatever the target belongs to, so a row dropped between two rows
 * of an open group becomes a member, and one dropped beside the group itself
 * stays outside. A group travels whole and can never land inside itself. Same
 * page back when the drop changes nothing.
 */
export function moveLayerTo(page: DesignPage, id: string, targetId: string, place: 'above' | 'below' | 'inside'): DesignPage {
  const moving = page.objects.find((o) => o.id === id);
  const target = page.objects.find((o) => o.id === targetId);
  if (!moving || !target || id === targetId || ancestorsOf(page, targetId).some((g) => g.id === id)) return page;
  if (place === 'inside' && target.type !== 'group') return page;

  const parentId = place === 'inside' ? targetId : target.parentId ?? null;
  const before = siblings(page, parentId);
  const rest = before.filter((o) => o.id !== id);
  const spot = rest.findIndex((o) => o.id === targetId);
  /* "above" in the list means painted later, so after the target. */
  const next = place === 'inside' ? [...rest, moving] : [...rest.slice(0, place === 'above' ? spot + 1 : spot), moving, ...rest.slice(place === 'above' ? spot + 1 : spot)];
  if ((moving.parentId ?? null) === parentId && next.every((o, i) => o.id === before[i]?.id)) return page;
  const joined = (moving.parentId ?? null) === parentId ? page : { ...page, objects: page.objects.map((o) => (o.id === id ? { ...o, parentId } : o)) };
  /* Everything else keeps the order it had before the layer joined, or its new group would jump to its height. */
  return renumber(joined, parentId, next, (at) => siblings(page, at).filter((o) => o.id !== id));
}
