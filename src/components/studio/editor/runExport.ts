import type { DesignDocument, DesignPage } from '../../../lib/studio/designDocument';
import { assetUrl } from '../../../lib/studio/designAssets';
import { describeExport, pdfPlan, safeScale } from '../../../lib/studio/exportDesign';
import { PRESETS, presetPixels } from '../../../lib/studio/formats';
import { pageToSvg, svgBlockers, type MeasuredLine } from '../../../lib/studio/exportSvg';
import { dataUrlToBlob, downloadBlob, exportNodeToPng } from '../../../lib/studio';
import type { ExportChoice } from './Dialogs';
import { publicUrl } from './Panels';

export interface MadeFile { name: string; blob: Blob }

const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
  const img = new Image();
  if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
  img.onload = () => res(img);
  img.onerror = () => rej(new Error('One of the pictures could not be read.'));
  img.src = src;
});
const draw = (img: HTMLImageElement, ground?: string) => {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d');
  if (!g) throw new Error('This browser would not draw the picture.');
  if (ground) { g.fillStyle = ground; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0);
  return c;
};

async function raster(node: HTMLElement, page: DesignPage, choice: ExportChoice): Promise<Blob> {
  const png = await exportNodeToPng(node, {
    pixelRatio: safeScale(page, choice.scale).scale, designWidth: page.width,
    backgroundColor: choice.transparent ? undefined : page.background ?? '#ffffff',
  });
  if (choice.format === 'png') return dataUrlToBlob(png);
  const type = choice.format === 'jpg' ? 'image/jpeg' : 'image/webp';
  const canvas = draw(await load(png), choice.format === 'jpg' ? '#ffffff' : undefined);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.92));
  /* A browser that cannot write WebP quietly hands back a PNG. */
  if (!blob || blob.type !== type) throw new Error(`This browser cannot make ${choice.format.toUpperCase()} files. Choose PNG.`);
  return blob;
}

/** The wrapped lines of one text object exactly as the browser set them, in page pixels. */
export function measureLines(el: HTMLElement, sheet: DOMRect): MeasuredLine[] {
  const css = getComputedStyle(el);
  const pen = document.createElement('canvas').getContext('2d');
  if (pen) pen.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  const rise = pen?.measureText('Hg').fontBoundingBoxAscent ?? parseFloat(css.fontSize) * 0.9;
  const out: (MeasuredLine & { top: number })[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    let at = 0;
    for (const ch of n.textContent ?? '') {
      range.setStart(n, at); range.setEnd(n, at + ch.length);
      at += ch.length;
      const r = range.getClientRects()[0];
      if (!r || ch === '\n') continue;
      const last = out[out.length - 1];
      if (last && Math.abs(last.top - r.top) < r.height / 2) last.text += ch;
      else if (ch.trim()) out.push({ text: ch, x: r.left - sheet.left, y: r.top - sheet.top + rise, top: r.top });
    }
  }
  return out.map(({ text, x, y }) => ({ text: text.trimEnd(), x, y }));
}

async function svg(node: HTMLElement, page: DesignPage, accent: string): Promise<Blob> {
  const blockers = svgBlockers(page);
  if (blockers.length) throw new Error(`An SVG cannot show ${blockers.join(', ')}.`);
  await document.fonts?.ready;
  const wanted = new Set(page.objects.flatMap((o) => (o.type === 'image' && o.visible ? [o.assetId] : [])));
  if (page.backgroundMedia?.assetId) wanted.add(page.backgroundMedia.assetId);
  const pictures = new Map<string, string>();
  await Promise.all([...wanted].map(async (id) => { pictures.set(id, draw(await load(assetUrl(id, publicUrl))).toDataURL('image/png')); }));
  const sheet = node.getBoundingClientRect();
  const lines = (id: string) => {
    const el = node.querySelector<HTMLElement>(`[data-object-id="${CSS.escape(id)}"]`);
    if (!el) return [];
    /* Measured upright: the file turns the words itself. */
    const was = el.style.transform;
    el.style.transform = 'none';
    try { return measureLines(el, sheet); } finally { el.style.transform = was; }
  };
  return new Blob([pageToSvg(page, lines, (id) => pictures.get(id), accent)], { type: 'image/svg+xml' });
}

/** A print size comes out at its real size on paper; anything else at 96 pixels to the inch. */
const sheetPt = (page: DesignPage): [number, number] => {
  const p = PRESETS.find((x) => { const s = presetPixels(x); return x.dpi && s.width === page.width && s.height === page.height; });
  const k = 72 / (p?.dpi ?? 96);
  return [page.width * k, page.height * k];
};

async function pdf(doc: DesignDocument, pages: DesignPage[], nodes: HTMLElement[], choice: ExportChoice): Promise<MadeFile> {
  const sheets = pdfPlan(doc, pages, choice.scale);
  const { jsPDF } = await import('jspdf');
  let file: InstanceType<typeof jsPDF> | null = null;
  for (let i = 0; i < pages.length; i += 1) {
    const { width, background } = pages[i];
    const format = sheetPt(pages[i]);
    const { scale, orientation } = sheets.pages[i];
    const png = await exportNodeToPng(nodes[i], { pixelRatio: scale, designWidth: width, backgroundColor: background ?? '#ffffff' });
    /* Without `compress` each page is stored raw: 27 MB where 142 kB would do. */
    if (!file) file = new jsPDF({ orientation, unit: 'pt', format, compress: true });
    else file.addPage(format, orientation);
    file.addImage(png, 'PNG', 0, 0, format[0], format[1], undefined, 'FAST');
  }
  if (!file) throw new Error('There was nothing to export.');
  return { name: sheets.filename, blob: file.output('blob') };
}

/** `nodes` are the chosen pages drawn at full size by the same component as the canvas. */
export async function makeFiles(doc: DesignDocument, pages: DesignPage[], nodes: HTMLElement[], choice: ExportChoice): Promise<MadeFile[]> {
  if (!pages.length || nodes.length < pages.length) throw new Error('The design was not ready to export. Try again.');
  if (choice.format === 'pdf') return [await pdf(doc, pages, nodes, choice)];
  const out: MadeFile[] = [];
  for (let i = 0; i < pages.length; i += 1) {
    const base = describeExport(doc, pages[i], 1).filename.replace(/\.png$/i, '');
    const blob = choice.format === 'svg' ? await svg(nodes[i], pages[i], doc.accent ?? '#4f46e5') : await raster(nodes[i], pages[i], choice);
    out.push({ name: `${base}${pages.length > 1 ? `-${i + 1}` : ''}${choice.transparent ? '-transparent' : ''}.${choice.format}`, blob });
  }
  return out;
}

/** Hands the files to the phone's own share sheet, or saves them. Says which happened. */
export async function deliver(files: MadeFile[], share: boolean): Promise<'shared' | 'saved' | 'cancelled'> {
  if (share) {
    const list = files.map((f) => new File([f.blob], f.name, { type: f.blob.type }));
    if (navigator.canShare?.({ files: list })) {
      try { await navigator.share({ files: list }); return 'shared'; } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
        /* The press is too old once a big design has been drawn: save it instead. */
      }
    }
  }
  for (const f of files) { downloadBlob(f.blob, f.name); if (files.length > 1) await new Promise((r) => setTimeout(r, 350)); }
  return 'saved';
}
