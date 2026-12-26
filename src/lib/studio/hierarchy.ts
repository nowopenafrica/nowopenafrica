import type { DesignObject, DesignPage, GroupObject } from './designDocument';

/**
 * The tree behind the flat object list.
 *
 * Objects keep page coordinates and a `parentId`; groups can sit inside
 * groups. A selection is always leaf ids (things with pixels), so moving,
 * aligning and drawing never have to compose a parent transform. What the
 * tree decides is which leaves a click means, and what a group's hidden,
 * locked and opacity settings do to the things inside it.
 */

export const childrenOf = (page: DesignPage, id: string | null): DesignObject[] =>
  page.objects.filter((o) => (o.parentId ?? null) === id);

/*
 * Asked for every object on every draw, so each list is indexed once. Pages
 * are never changed in place: a new list is a new key, and an old one is let go.
 */
const indexes = new WeakMap<readonly DesignObject[], Map<string, DesignObject>>();
function indexOf(page: DesignPage): Map<string, DesignObject> {
  let found = indexes.get(page.objects);
  if (!found) { found = new Map(page.objects.map((o) => [o.id, o])); indexes.set(page.objects, found); }
  return found;
}

/** The groups around an object, nearest first. Survives a damaged loop. */
export function ancestorsOf(page: DesignPage, id: string): GroupObject[] {
  const byId = indexOf(page);
  const out: GroupObject[] = [];
  let at = byId.get(byId.get(id)?.parentId ?? '');
  while (at && at.type === 'group' && !out.includes(at)) { out.push(at); at = byId.get(at.parentId ?? ''); }
  return out;
}

/** Everything drawable inside an object: itself when it is not a group. */
export function leavesOf(page: DesignPage, id: string): string[] {
  const self = indexOf(page).get(id);
  if (!self) return [];
  if (self.type !== 'group') return [id];
  return page.objects.filter((o) => o.type !== 'group' && (o.id === id || ancestorsOf(page, o.id).some((g) => g.id === id))).map((o) => o.id);
}

/** The object and everything beneath it, groups included. */
export const withDescendants = (page: DesignPage, ids: readonly string[]): DesignObject[] =>
  page.objects.filter((o) => ids.includes(o.id) || ancestorsOf(page, o.id).some((g) => ids.includes(g.id)));

/**
 * What a click on a leaf means: the outermost group round it, or, once a
 * group has been opened (`scope`), the outermost thing inside that group.
 */
export function unitAt(page: DesignPage, leafId: string, scope: string | null = null): string {
  const up = ancestorsOf(page, leafId).map((g) => g.id);
  const inside = scope ? up.indexOf(scope) : up.length;
  if (inside < 0) return up.length ? up[up.length - 1] : leafId;
  return inside === 0 ? leafId : up[inside - 1];
}

/** A leaf selection said as whole things: a group wherever all of it is selected. */
export function unitsOf(page: DesignPage, leafIds: readonly string[]): string[] {
  const chosen = new Set(leafIds);
  const whole = new Map<string, boolean>();
  const isWhole = (id: string) => {
    if (!whole.has(id)) whole.set(id, leavesOf(page, id).every((l) => chosen.has(l)));
    return whole.get(id)!;
  };
  const out = new Set<string>();
  for (const id of leafIds) {
    const groups = ancestorsOf(page, id).filter((g) => isWhole(g.id));
    out.add(groups.length ? groups[groups.length - 1].id : id);
  }
  return [...out];
}

/**
 * The page with every group's settings applied to what is inside it: hidden
 * hides, locked locks, opacity multiplies. For drawing and hit testing only;
 * the stored objects keep their own values, so showing a group again brings
 * its members back exactly as they were.
 */
export function inherited(page: DesignPage): DesignPage {
  const acting = page.objects.some((o) => o.type === 'group' && (!o.visible || o.locked || o.opacity !== 1));
  if (!acting) return page;
  return {
    ...page,
    objects: page.objects.map((o) => {
      const up = ancestorsOf(page, o.id);
      if (!up.length) return o;
      return {
        ...o,
        visible: o.visible && up.every((g) => g.visible),
        locked: o.locked || up.some((g) => g.locked),
        opacity: up.reduce((n, g) => n * g.opacity, o.opacity),
      };
    }),
  };
}
