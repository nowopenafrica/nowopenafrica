/**
 * Places for a picture.
 *
 * A template marks where a photo belongs with a plain shape (`slotRole`
 * 'picture') and a note saying what goes there ('picture-note'). The shape
 * can be recoloured and moved like any other; giving it a picture swaps it
 * for one with the same place, corners and shape, and puts the note away.
 */
import { objectId, type DesignObject, type DesignPage, type ImageObject, type ShapeObject } from './designDocument';
import { clampDim } from './pageBackground';
import { replacePicture } from './appearance';

export const PICTURE_PLACE = 'picture';
export const PICTURE_NOTE = 'picture-note';

export const isPicturePlace = (o: DesignObject | null | undefined): o is ShapeObject => o?.type === 'shape' && o.slotRole === PICTURE_PLACE;

/** The place a note belongs to: the one in its own group. */
export function placeFor(page: DesignPage, o: DesignObject | null): ShapeObject | null {
  if (isPicturePlace(o)) return o;
  if (!o || o.slotRole !== PICTURE_NOTE || !o.parentId) return null;
  return page.objects.find((x): x is ShapeObject => isPicturePlace(x) && x.parentId === o.parentId) ?? null;
}

/** A picture put where `id` is: swapped into a picture, or filling a place. */
export function putPicture(page: DesignPage, id: string, assetId: string, name = 'Picture'): DesignPage {
  const at = page.objects.find((o) => o.id === id);
  if (at?.type === 'image') return { ...page, objects: page.objects.map((o) => (o.id === id ? replacePicture(at, assetId) : o)) };
  if (at?.type !== 'shape') return page;
  const { type: _type, shape, fill: _fill, stroke, strokeWidth, points, slotRole: _role, radius, ...rest } = at;
  void _type; void _fill; void _role;
  const mask = shape === 'polygon' && points?.length ? { shape: 'custom' as const, d: `M${points.map(([x, y]) => `${x * 100} ${y * 100}`).join('L')}Z` } : undefined;
  const picture: ImageObject = {
    ...rest, type: 'image', name, assetId, fit: 'cover',
    ...(shape === 'ellipse' ? { radius: 0.5 } : radius ? { radius } : {}),
    ...(stroke && strokeWidth ? { outline: { colour: stroke, width: strokeWidth } } : {}),
    ...(mask ? { mask } : {}),
  };
  return {
    ...page,
    objects: page.objects.map((o) => {
      if (o.id === id) return picture;
      return at.parentId && o.parentId === at.parentId && o.slotRole === PICTURE_NOTE ? { ...o, visible: false } : o;
    }),
  };
}

/** The page's background photo as an ordinary picture at the bottom of the layers, its darkening as a shape over it. */
export function backgroundToLayer(page: DesignPage): DesignPage {
  const media = page.backgroundMedia;
  if (!media?.assetId || media.kind !== 'image') return page;
  const base = { x: 0, y: 0, w: 1, h: 1, rotation: 0, visible: true, locked: false };
  const dim = clampDim(media.dim ?? 0);
  const under: DesignObject[] = [{ ...base, id: objectId('i'), type: 'image', name: 'Background photo', opacity: 1, z: 1, assetId: media.assetId, fit: media.fit ?? 'cover', ...(page.duotone ? { duotone: page.duotone } : {}) }];
  if (dim > 0) under.push({ ...base, id: objectId('s'), type: 'shape', shape: 'rect', name: 'Darken the photo', opacity: dim, z: 2, fill: '#000000' });
  const low = Math.min(1, ...page.objects.map((o) => o.z));
  const { backgroundMedia: _gone, duotone: _toned, ...rest } = page;
  void _gone;
  void _toned;
  return { ...rest, objects: [...under, ...page.objects.map((o) => ({ ...o, z: o.z - low + under.length + 1 }))] };
}

/** The page's pattern in another colour, everything else about it kept. */
export function recolourPattern(page: DesignPage, colour: string): DesignPage {
  const was = page.pattern && /#[0-9a-f]{6}\b/i.exec(page.pattern.svg)?.[0];
  if (!page.pattern || !was || !/^#[0-9a-f]{6}$/i.test(colour)) return page;
  return { ...page, pattern: { ...page.pattern, svg: page.pattern.svg.split(was).join(colour) } };
}
