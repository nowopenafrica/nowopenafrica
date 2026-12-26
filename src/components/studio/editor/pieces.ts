import type { DesignObject, DesignPage } from '../../../lib/studio/designDocument';
import { takeCopy } from '../../../lib/studio/copyObjects';
import type { SavedPiece } from '../../../lib/studio/designVersions';
import { fitImport } from '../../../lib/studio/importSvg';
import { outerBounds, scaleSelection } from '../../../lib/studio/selection';

/** What is selected, measured against its own edges, so it fits a page of any shape later. */
export function pieceFrom(page: DesignPage, units: readonly string[]): Pick<SavedPiece, 'objects' | 'ratio'> | null {
  const objects = takeCopy(page, units);
  const ids = objects.map((o) => o.id);
  const b = outerBounds(page, objects.filter((o) => o.type !== 'group').map((o) => o.id));
  if (!b || !(b.w > 0) || !(b.h > 0)) return null;
  /* Even first, which carries type sizes and outlines; the page's shape is taken out of the height after. */
  const even = scaleSelection({ ...page, objects }, ids, 1 / b.w, 1 / b.w, { x: b.x, y: b.y });
  const sized = even.objects.length ? even.objects : objects;
  const k = b.w / b.h;
  return {
    ratio: (b.w * page.width) / (b.h * page.height),
    objects: sized.map((o) => ({ ...o, x: o.x - b.x, y: (o.y - b.y) * k, h: o.h * k } as DesignObject)),
  };
}

export const pieceOn = (piece: Pick<SavedPiece, 'objects' | 'ratio'>, page: DesignPage): DesignObject[] =>
  fitImport({ objects: piece.objects, width: 1000 * piece.ratio, height: 1000 }, page, 0.6);
