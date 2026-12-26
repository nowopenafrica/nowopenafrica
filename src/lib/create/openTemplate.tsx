/**
 * Opens a gallery layout in the Design Studio exactly as its card shows it.
 *
 * The card is drawn once, off screen, by TemplateSurface (the component the
 * gallery itself uses) and read back layer by layer, so buttons, bullets, row
 * icons, price lines, rules, tints and the photo all arrive as layers of their
 * own instead of being rebuilt from the slots and approximated.
 *
 * Loaded only when a layout is opened. Rejects when the card cannot be read;
 * the caller then falls back to documentFromTemplate.
 */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import TemplateSurface, { type TemplateContent } from '../../components/studio/TemplateSurface';
import { defaultMediaScrim, pageTemplate, type DesignTemplate } from '../designTemplates';
import { TYPEFACES } from '../design/typefaces';
import { documentFromTemplate, objectId, type DesignDocument, type DesignObject, type DesignPage } from '../studio/designDocument';
import { layersFromWalk } from '../studio/layersFromWalk';
import { qrDrawing, SAMPLE_QR_LINK } from '../studio/qrCode';
import { dressTemplate } from '../studio/templateDressing';
import { paintCss, parsePaint } from '../studio/paint';
import { walkPage } from '../studio/walkPage';

const FACES = new Map([...TYPEFACES].reverse().map((f) => [f.family.toLowerCase(), f.key]));

export type OpenOptions = Parameters<typeof documentFromTemplate>[2] & {
  /** The photograph a photo-led layout is shown over. */
  photo?: string | null;
};

const settle = (work: Promise<unknown>, ms: number) => Promise.race([work.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);

/** Rows the card cuts short with "…": set smaller, so every word is there to edit. */
function fitCutWords(root: HTMLElement) {
  for (const e of root.querySelectorAll<HTMLElement>('span, div')) {
    if (e.style.textOverflow !== 'ellipsis' || e.scrollWidth <= e.clientWidth + 1 || !e.clientWidth) continue;
    const size = parseFloat(getComputedStyle(e).fontSize);
    e.style.fontSize = `${Math.floor(size * Math.max(0.45, e.clientWidth / e.scrollWidth) * 10) / 10}px`;
  }
}

/** A pattern painted as a background picture, put in the page as the drawing it is. */
function drawPatterns(root: HTMLElement, width: number, height: number) {
  for (const e of root.querySelectorAll<HTMLElement>('[data-look-pattern], [data-fallback-pattern]')) {
    const src = /url\("data:image\/svg\+xml;utf8,(.*)"\)/s.exec(e.style.backgroundImage)?.[1];
    const svg = src && new DOMParser().parseFromString(decodeURIComponent(src), 'image/svg+xml').documentElement;
    if (!svg || svg.tagName !== 'svg') continue;
    const drawing = document.importNode(svg, true) as unknown as SVGSVGElement;
    drawing.setAttribute('width', String(width));
    drawing.setAttribute('height', String(height));
    drawing.setAttribute('data-merge', 'Pattern');
    Object.assign(drawing.style, { position: 'absolute', left: e.style.backgroundPositionX || '0px', top: e.style.backgroundPositionY || '0px' });
    e.style.backgroundImage = 'none';
    e.style.overflow = 'hidden';
    e.replaceChildren(drawing);
  }
}

export async function openTemplate(template: DesignTemplate, content: TemplateContent, options: OpenOptions): Promise<DesignDocument> {
  const { photo, ...opts } = options;
  const { width, height } = opts;
  const doc = documentFromTemplate(template, content, opts);
  const dressing = dressTemplate(template, opts);

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  /* Laid out for real but never seen: opacity on the holder does not reach the layers. */
  Object.assign(host.style, { position: 'fixed', left: '0', top: '0', width: `${width}px`, height: `${height}px`, opacity: '0', pointerEvents: 'none', zIndex: '-1', contain: 'strict' });
  document.body.append(host);

  try {
    const pages: DesignPage[] = [];
    for (const [i, page] of doc.pages.entries()) {
      const side = pageTemplate(dressing.template, i);
      const media = i === 0 && photo ? photo : null;
      const holder = document.createElement('div');
      host.replaceChildren(holder);
      const root = createRoot(holder);
      try {
        flushSync(() => root.render(
          <TemplateSurface
            template={side}
            content={content}
            width={width}
            height={height}
            accent={dressing.accent}
            base={dressing.base}
            look={opts.look}
            brandPalette={opts.brandPalette}
            mediaUrl={media}
            surfaceOpacity={media ? defaultMediaScrim(dressing.template) : 1}
            forLayers
          />,
        ));
        void host.offsetHeight;
        await settle(document.fonts.ready, 4000);
        /* The walk changes what it reads, so it gets a copy React does not own. */
        const card = holder.firstElementChild?.cloneNode(true) as HTMLElement | undefined;
        if (!card) throw new Error('The layout drew nothing.');
        host.replaceChildren(card);
        fitCutWords(card);
        drawPatterns(card, width, height);
        /*
         * A ground the Background panel can edit whole stays the page's own
         * background, its pattern with it. One built from several glows, or
         * laid over a photo, comes as layers: one for each.
         */
        const grounds = [...card.querySelectorAll<HTMLElement>('[data-ground]')];
        for (const g of grounds) g.dataset.name = media ? 'Tint over the photo' : 'Background';
        const only = grounds.length === 1 ? parsePaint(getComputedStyle(grounds[0]).backgroundImage) : null;
        const whole = !media && (only ? only.kind !== 'solid' && only.stops.every((s) => s.colour.length === 7) : !grounds.length);
        const walk = walkPage(card, { flow: true, ...(whole ? { skip: '[data-ground], [data-look-pattern]' } : {}) });
        const { objects } = layersFromWalk(walk, {
          faceOf: (f) => FACES.get(f),
          assetOf: (item) => item.src ?? '',
          prefix: `${objectId('t')}-`,
        });
        /* The card's QR is a picture of a code; here it is a code whose link can be changed. */
        const qr = content.qrUrl ? await qrDrawing(SAMPLE_QR_LINK) : null;
        const layers = objects.map((o): DesignObject => {
          if (!qr || o.type !== 'image' || o.assetId !== content.qrUrl) return o;
          const { type: _type, assetId: _asset, fit: _fit, cornerRadius: _corner, crop: _crop, ...rest } = o;
          void [_type, _asset, _fit, _corner, _crop];
          return { ...rest, type: 'vector', name: 'QR code', ...qr };
        });
        if (!objects.length) throw new Error('The layout has no layers.');
        const { pattern, duotone: _toned, ...rest } = page;
        void _toned;
        const background = whole && only ? paintCss(only) : walk.background ?? '#ffffff';
        pages.push({ ...rest, background, ...(whole && pattern ? { pattern } : {}), objects: layers });
      } finally {
        root.unmount();
      }
    }
    return { ...doc, pages };
  } finally {
    host.remove();
  }
}
