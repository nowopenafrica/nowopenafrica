import type { DesignObject, DesignPage, TextObject } from '../../../lib/studio/designDocument';
import { objectId } from '../../../lib/studio/designDocument';
import type { FontKey } from '../../../lib/design/typefaces';
import { ITEM_MIME } from '../DesignCanvas';

/** Something a panel can put on the page, by a click or by dragging it there. */
export const dragItem = (make: () => DesignObject[] | null) => ({
  draggable: true,
  onDragStart: (e: React.DragEvent) => {
    const objects = make();
    if (!objects?.length) { e.preventDefault(); return; }
    e.dataTransfer.setData(ITEM_MIME, JSON.stringify(objects));
    e.dataTransfer.effectAllowed = 'copy';
  },
});

const TYPES = new Set(['text', 'image', 'shape', 'icon', 'vector', 'group']);
/** Drag data can come from any page, so only well-formed objects get through. */
export function readItems(data: string): DesignObject[] {
  try {
    const list = JSON.parse(data) as unknown;
    if (!Array.isArray(list) || list.length > 2000) return [];
    return list.filter((o): o is DesignObject => !!o && typeof o === 'object' && TYPES.has((o as DesignObject).type) && typeof (o as DesignObject).id === 'string'
      && (['x', 'y', 'w', 'h', 'z', 'rotation', 'opacity'] as const).every((k) => Number.isFinite((o as DesignObject)[k])));
  } catch { return []; }
}

type Style = Partial<TextObject> & { font: FontKey };
export const TEXT_PRESETS: { key: string; name: string; text: string; style: Style }[] = [
  { key: 'heading', name: 'Heading', text: 'Add a heading', style: { font: 'sans', weight: 800, size: 0.1 } },
  { key: 'subheading', name: 'Subheading', text: 'Add a subheading', style: { font: 'sans', weight: 600, size: 0.05 } },
  { key: 'body', name: 'Body text', text: 'Add a few lines of text that say what people need to know.', style: { font: 'humanist', weight: 400, size: 0.032, lineHeight: 1.4 } },
  { key: 'luxury', name: 'Luxury serif', text: 'Quiet luxury', style: { font: 'didone', weight: 400, size: 0.11 } },
  { key: 'caps', name: 'Spaced capitals', text: 'New collection', style: { font: 'geometric', weight: 500, size: 0.032, upper: true, tracking: 0.3 } },
  { key: 'sale', name: 'Big sale', text: 'SALE', style: { font: 'impact', weight: 400, size: 0.26, upper: true, lineHeight: 0.95, gradient: 'linear-gradient(135deg, #ff9a3c 0%, #ff3d77 100%)' } },
  { key: 'gold', name: 'Gold', text: 'Celebration', style: { font: 'classical', weight: 600, size: 0.1, gradient: 'linear-gradient(120deg, #7c4a03 0%, #f5d485 100%)' } },
  { key: 'label', name: 'Highlighted label', text: 'Now open', style: { font: 'grotesk', weight: 700, size: 0.045, colour: '#111827', highlight: { colour: '#fde047', pad: 0.18, radius: 0.16 } } },
  { key: 'outline', name: 'Outlined', text: 'LAGOS', style: { font: 'heavy', weight: 400, size: 0.16, colour: '#ffffff', outline: { colour: '#111827', width: 0.004 } } },
  { key: 'curved', name: 'Curved', text: 'Made with care', style: { font: 'condensed', weight: 400, size: 0.08, curve: 45, tracking: 0.05 } },
  { key: 'script', name: 'Handwritten', text: 'Thank you', style: { font: 'script', weight: 700, size: 0.12 } },
  { key: 'lifted', name: 'Soft shadow', text: 'Summer', style: { font: 'fatface', weight: 400, size: 0.13, shadow: { x: 0.004, y: 0.008, blur: 0.012, colour: '#000000', opacity: 0.35 } } },
];

export function newText(key: string, page: DesignPage): DesignObject[] {
  const p = TEXT_PRESETS.find((x) => x.key === key) ?? TEXT_PRESETS[0];
  const lines = Math.ceil((p.text.length * p.style.size! * 0.55) / 0.8);
  const h = Math.min(0.9, p.style.curve ? 0.22 : p.style.size! * (p.style.lineHeight ?? 1.1) * lines * 1.12 * (page.width / page.height));
  return [{ id: objectId('t'), type: 'text', name: p.name, text: p.text, x: 0.1, y: (1 - h) / 2, w: 0.8, h, rotation: 0, opacity: 1, visible: true, locked: false, z: 1, align: 'center', colour: '#111827', ...p.style } as TextObject];
}

export function newPicture(path: string, natural: { width: number; height: number }, page: DesignPage, name: string, extra: Partial<DesignObject> = {}): DesignObject[] {
  const s = Math.min((page.width * 0.6) / (natural.width || 1), (page.height * 0.6) / (natural.height || 1));
  const [w, h] = [((natural.width || 1) * s) / page.width, ((natural.height || 1) * s) / page.height];
  return [{ id: objectId('i'), type: 'image', name, assetId: path, fit: 'cover', x: (1 - w) / 2, y: (1 - h) / 2, w, h, rotation: 0, opacity: 1, visible: true, locked: false, z: 1, ...extra } as DesignObject];
}
