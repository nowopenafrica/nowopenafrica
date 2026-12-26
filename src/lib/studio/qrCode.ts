/**
 * A QR code as a drawing, so its link and its colour can be changed like
 * anything else in a design.
 */
import type { VectorObject } from './designDocument';

/** What the sample QR on a gallery card opens. */
export const SAMPLE_QR_LINK = 'https://www.nowopenafrica.com';

/** The code's own dark squares, with a one-square quiet edge round them. Null when the text is too long to fit a code. */
export async function qrDrawing(link: string, colour = '#111827'): Promise<Pick<VectorObject, 'box' | 'parts' | 'qr'> | null> {
  const { default: QRCode } = await import('qrcode');
  try {
    const { size, data } = QRCode.create(link, { errorCorrectionLevel: 'M' }).modules;
    let d = '';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!data[y * size + x]) continue;
        let run = 1;
        while (x + run < size && data[y * size + x + run]) run++;
        d += `M${x + 1} ${y + 1}H${x + 1 + run}V${y + 2}H${x + 1}Z`;
        x += run - 1;
      }
    }
    return { box: [size + 2, size + 2], parts: [{ d, fill: colour }], qr: link };
  } catch {
    return null;
  }
}
