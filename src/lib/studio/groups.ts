import type { DesignObject, DesignPage, GroupObject } from './designDocument';
import { objectId } from './designDocument';
import { ancestorsOf, childrenOf, leavesOf, unitAt, unitsOf } from './hierarchy';
import { asBlock } from './layers';
import { selectionBounds } from './selection';

/**
 * Groups.
 *
 * ── WHAT A GROUP IS HERE ─────────────────────────────────────────────────
 *
 * A named set, not a container with its own coordinates. Members stay where
 * they are in the page's object list and point back through `parentId`; a
 * group can be a member of another group.
 *
 * Nesting objects inside a parent transform is the other way to do it, and it
 * makes every coordinate relative to something: hit testing, snapping,
 * alignment, the properties panel and the exporter would all have to compose
 * transforms. Moving, scaling and turning a group is done to its members
 * together instead (selection.ts), and its hidden, locked and opacity
 * settings reach them through hierarchy.ts.
 *
 * ── BOUNDS ARE DERIVED, NEVER TRUSTED ────────────────────────────────────
 *
 * A group's own x/y/w/h exist because the schema gives every object them, and
 * they go stale the moment a child moves. `syncGroups` recomputes them after
 * every change, so nothing reads a remembered rectangle.
 */

/** The group an object belongs to, if any. */
export const groupOf = (page: DesignPage, id: string): GroupObject | null => ancestorsOf(page, id)[0] ?? null;

/** The objects directly inside a group. */
export const membersOf = (page: DesignPage, groupId: string): DesignObject[] => childrenOf(page, groupId);

/**
 * Everything that must be selected when these ids are clicked.
 *
 * Clicking one member selects the whole group; inside an opened group
 * (`scope`) it selects only that member, or the group nested there.
 */
export const expandSelection = (page: DesignPage, ids: readonly string[], scope: string | null = null): string[] =>
  [...new Set(ids.flatMap((id) => leavesOf(page, unitAt(page, id, scope))))];

/** Objects that are not inside a group. */
export const topLevel = (page: DesignPage): DesignObject[] => childrenOf(page, null);

/**
 * Make a group from a selection. A group that is wholly selected goes in as
 * itself, so groups nest.
 *
 * Refuses fewer than two, and refuses to take objects out of a group they are
 * already in: silently stealing children would break the group the user made
 * first. The members are brought together in the stack, at the front one's
 * place, or something unrelated would be caught between them.
 */
export function groupObjects(page: DesignPage, ids: readonly string[], name = 'Group'): DesignPage {
  const leaves = page.objects.filter((o) => ids.includes(o.id) && o.type !== 'group').map((o) => o.id);
  const units = unitsOf(page, leaves);
  if (units.length < 2) return page;
  const parents = new Set(units.map((u) => page.objects.find((o) => o.id === u)?.parentId ?? null));
  const bounds = selectionBounds(page, leaves);
  if (parents.size > 1 || !bounds) return page;

  const id = objectId('g');
  const top = Math.max(...page.objects.filter((o) => leaves.includes(o.id)).map((o) => o.z));
  const group: GroupObject = {
    id, type: 'group', name, ...bounds,
    rotation: 0, opacity: 1, visible: true, locked: false, z: top,
    parentId: [...parents][0], childIds: units,
  };
  return asBlock({ ...page, objects: [...page.objects.map((o) => (units.includes(o.id) ? { ...o, parentId: id } : o)), group] });
}

/** What a member keeps of its group's settings when the group goes. */
const freed = (o: DesignObject, g: GroupObject): DesignObject => ({
  ...o,
  parentId: g.parentId ?? null,
  visible: o.visible && g.visible,
  locked: o.locked || g.locked,
  opacity: o.opacity * g.opacity,
});

/** Take a group apart, leaving everything in it exactly as it looks. */
export function ungroup(page: DesignPage, groupId: string): DesignPage {
  const group = page.objects.find((o) => o.id === groupId);
  if (!group || group.type !== 'group') return page;
  return {
    ...page,
    objects: page.objects.filter((o) => o.id !== groupId).map((o) => (o.parentId === groupId ? freed(o, group) : o)),
  };
}

/**
 * Put every group back in step with its children. Run after any change:
 * recomputes bounds, dissolves a group left with fewer than two members (a
 * "group" of one only stops normal selection), and frees children whose group
 * no longer exists. Returns the same page when everything already agrees.
 */
export function syncGroups(page: DesignPage): DesignPage {
  const groupIds = new Set(page.objects.filter((o) => o.type === 'group').map((o) => o.id));
  let now = page.objects.some((o) => o.parentId && !groupIds.has(o.parentId))
    ? { ...page, objects: page.objects.map((o) => (o.parentId && !groupIds.has(o.parentId) ? { ...o, parentId: null } : o)) }
    : page;

  for (;;) {
    const small = now.objects.find((o) => o.type === 'group' && childrenOf(now, o.id).length < 2);
    if (!small) break;
    now = ungroup(now, small.id);
  }

  const objects = now.objects.map((o) => {
    if (o.type !== 'group') return o;
    const bounds = selectionBounds(now, leavesOf(now, o.id));
    const childIds = childrenOf(now, o.id).map((m) => m.id);
    const same = childIds.length === o.childIds.length && childIds.every((c, i) => o.childIds[i] === c);
    if (!bounds || (same && o.x === bounds.x && o.y === bounds.y && o.w === bounds.w && o.h === bounds.h)) return o;
    return { ...o, ...bounds, childIds };
  });
  return objects.some((o, i) => o !== now.objects[i]) ? { ...now, objects } : now;
}
