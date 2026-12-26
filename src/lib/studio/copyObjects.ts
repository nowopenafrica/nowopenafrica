import type { DesignObject, DesignPage } from './designDocument';
import { objectId } from './designDocument';
import { asBlock } from './layers';
import { withDescendants } from './hierarchy';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * Copies with new ids, still belonging to each other. The same id twice makes
 * selecting one select both, and a member left pointing at the old group
 * falls out of the copy.
 */
export function freshCopies(objects: readonly DesignObject[]): { objects: DesignObject[]; ids: Map<string, string> } {
  const ids = new Map(objects.map((o) => [o.id, objectId(o.type.charAt(0))]));
  return {
    ids,
    objects: objects.map((o) => {
      const c = clone(o);
      c.id = ids.get(o.id)!;
      c.parentId = (o.parentId && ids.get(o.parentId)) || null;
      if (c.type === 'group') c.childIds = c.childIds.map((x) => ids.get(x)).filter((x): x is string => !!x);
      return c;
    }),
  };
}

/** What Copy takes: the units, everything in them, and no tie to a group left behind. */
export function takeCopy(page: DesignPage, units: readonly string[]): DesignObject[] {
  const all = withDescendants(page, units);
  const taken = new Set(all.map((o) => o.id));
  return all.map((o) => ({ ...clone(o), parentId: o.parentId && taken.has(o.parentId) ? o.parentId : null }));
}

/** Put copies on a page, in front, moved by `by`. Returns the new leaf ids to select. */
export function placeCopies(page: DesignPage, objects: readonly DesignObject[], by: { x: number; y: number }, parentId: string | null = null): { page: DesignPage; ids: string[] } {
  if (!objects.length) return { page, ids: [] };
  const top = page.objects.reduce((n, o) => Math.max(n, o.z), 0);
  const low = objects.reduce((n, o) => Math.min(n, o.z), Infinity);
  const inside = parentId && page.objects.some((o) => o.id === parentId) ? parentId : null;
  const made = freshCopies(objects).objects.map((o) => ({ ...o, x: o.x + by.x, y: o.y + by.y, z: o.z - low + top + 1, parentId: o.parentId ?? inside }));
  return { page: asBlock({ ...page, objects: [...page.objects, ...made] }), ids: made.filter((o) => o.type !== 'group').map((o) => o.id) };
}
