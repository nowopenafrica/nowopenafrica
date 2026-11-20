/**
 * Capturing a spotlight canvas into files. Shared by the Export panel and by
 * Send to Brand Social.
 */
import { dataUrlToBlob, exportNodeToPng } from '../../../lib/studio';
import { SPOTLIGHT_FORMATS, type FormatKey } from '../../../lib/spotlight/formats';

/** A canvas node at exactly its output size (pixelRatio 1: the node already is full size). */
export async function capturePng(node: HTMLElement, format: FormatKey): Promise<Blob> {
  const spec = SPOTLIGHT_FORMATS[format];
  const dataUrl = await exportNodeToPng(node, {
    pixelRatio: 1, designWidth: spec.width, canvasWidth: spec.width, canvasHeight: spec.height, backgroundColor: '#ffffff',
  });
  const blob = dataUrlToBlob(dataUrl);
  if (blob.size < 2000) throw new Error('The capture came out empty. Wait for the images to load and try again.');
  return blob;
}

/** Instagram's publishing API takes JPEG, not PNG. */
export async function toJpeg(png: Blob, quality = 0.92): Promise<Blob> {
  const url = URL.createObjectURL(png);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('The image could not be converted.')); img.src = url; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    if (!g) throw new Error('This browser cannot convert images.');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0);
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', quality));
    if (!out) throw new Error('The image could not be converted.');
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function pdfFromPages(pages: Blob[]): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  // A4 in millimetres; each page image is 2480×3508 px, A4's own shape at 300 dpi.
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  for (let i = 0; i < pages.length; i++) {
    if (i > 0) pdf.addPage('a4', 'portrait');
    const jpg = await toJpeg(pages[i], 0.9);
    const bytes = new Uint8Array(await jpg.arrayBuffer());
    pdf.addImage(bytes, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  }
  return pdf.output('blob');
}

export const supportsMp4 = () => typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoFrame' in window;
