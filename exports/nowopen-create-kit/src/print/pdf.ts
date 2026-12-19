// A one-page PDF holding a single JPEG, sized in millimetres with the bleed
// marked (MediaBox and BleedBox are the full page, TrimBox the finished size).
// The image is RGB: there is no CMYK conversion and there are no crop marks.
// Ask the printer whether they accept an RGB PDF.

const enc = new TextEncoder();
const pt = (mm: number) => +((mm / 25.4) * 72).toFixed(3);

function pdfString(s: string) {
  // Plain ASCII in a literal string; anything else is dropped.
  return `(${s.replace(/[^\x20-\x7E]/g, '').replace(/([\\()])/g, '\\$1')})`;
}

export interface PdfPage {
  jpeg: Uint8Array;
  /** Image size in pixels. */
  pxW: number;
  pxH: number;
  /** Page size including bleed, in mm. */
  pageW: number;
  pageH: number;
  bleed: number;
  title: string;
}

export function jpegPdf({ jpeg, pxW, pxH, pageW, pageH, bleed, title }: PdfPage): Uint8Array {
  const W = pt(pageW);
  const H = pt(pageH);
  const b = pt(bleed);
  const content = `q\n${W} 0 0 ${H} 0 0 cm\n/Im0 Do\nQ\n`;
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0');
  const when = `D:${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z`;

  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (x: string | Uint8Array) => {
    const u = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(u);
    size += u.length;
  };
  const obj = (n: number, body: string | (string | Uint8Array)[]) => {
    offsets[n] = size;
    push(`${n} 0 obj\n`);
    for (const x of Array.isArray(body) ? body : [body]) push(x);
    push('\nendobj\n');
  };

  push('%PDF-1.4\n%');
  push(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // marks the file as binary
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /BleedBox [0 0 ${W} ${H}] /TrimBox [${b} ${b} ${+(W - b).toFixed(3)} ${+(H - b).toFixed(3)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  );
  obj(4, [`<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream']);
  obj(5, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream`);
  obj(6, `<< /Title ${pdfString(title)} /Producer (NowOpen print designs) /CreationDate (${when}) >>`);

  const xref = size;
  let table = `xref\n0 7\n0000000000 65535 f \n`;
  for (let n = 1; n <= 6; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(size);
  let o = 0;
  for (const u of parts) {
    out.set(u, o);
    o += u.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// PNG resolution tag: a pHYs chunk so layout and print software read the dpi.
// ---------------------------------------------------------------------------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const x of bytes) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Insert (or replace) the pHYs chunk of a PNG with the given dpi. */
export function pngWithDpi(png: Uint8Array, dpi: number): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const cv = new DataView(chunk.buffer);
  cv.setUint32(0, 9);
  chunk.set(enc.encode('pHYs'), 4);
  cv.setUint32(8, ppm);
  cv.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  cv.setUint32(17, crc32(chunk.subarray(4, 17)));
  // Walk chunks: drop any existing pHYs, insert ours after IHDR.
  const out: Uint8Array[] = [png.subarray(0, 8)];
  let o = 8;
  while (o < png.length) {
    const len = view.getUint32(o);
    const type = String.fromCharCode(...png.subarray(o + 4, o + 8));
    const whole = png.subarray(o, o + 12 + len);
    if (type !== 'pHYs') out.push(whole);
    if (type === 'IHDR') out.push(chunk);
    o += 12 + len;
  }
  const total = out.reduce((s, u) => s + u.length, 0);
  const res = new Uint8Array(total);
  let p = 0;
  for (const u of out) {
    res.set(u, p);
    p += u.length;
  }
  return res;
}
