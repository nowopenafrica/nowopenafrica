// Checks the print designs (src/print): every design names a real catalogue
// deliverable that lists its static product, sizes are ISO 216, motion output
// formats are untouched, and the PDF and PNG writers produce sound files.
//   node scripts/motion/check-print.mjs        (exit code 1 on any failure)
import { PRINT_DESIGNS, paperSize } from '../../src/print/designs.ts';
import { AD_DESIGNS } from '../../src/motion/ads/index.ts';
import { PAPERS, printPixels } from '../../src/print/sizes.ts';
import { jpegPdf, pngWithDpi } from '../../src/print/pdf.ts';
import { catalogue } from '../../src/data/motion/catalogue.ts';
import { OUTPUT_FORMATS } from '../../src/data/motion/dimensions.ts';
import { TEMPLATES } from '../../src/motion/templates/index.ts';
import { deflateSync } from 'node:zlib';

const fails = [];
const ok = (cond, msg) => cond || fails.push(msg);
const cat = catalogue();

const withPrint = AD_DESIGNS.filter((d) => d.archetype.print).length;
ok(PRINT_DESIGNS.length === withPrint, `expected ${withPrint} print designs (one per design with a print entry), found ${PRINT_DESIGNS.length}`);
ok(PRINT_DESIGNS.every((p) => p.archetype.print), 'a motion-only design has a print version');
ok(new Set(PRINT_DESIGNS.map((p) => p.id)).size === PRINT_DESIGNS.length, 'print design ids repeat');
for (const p of PRINT_DESIGNS) {
  const d = cat.deliverables.find((x) => x.id === p.staticOf);
  ok(d, `${p.id}: deliverable ${p.staticOf} is not in the catalogue`);
  ok(d?.relatedStatic.includes(p.kind), `${p.id}: ${p.staticOf} does not list "${p.kind}" as a related static product`);
  ok(p.papers === 'custom' || p.papers.every((x) => x in PAPERS), `${p.id}: unknown paper`);
  ok(!p.fields.some((f) => f.key === 'line2'), `${p.id}: carries a motion-only field`);
  ok(p.fields.every((f) => f.type === 'image' || f.default !== undefined), `${p.id}: a field has no default`);
  ok(TEMPLATES.some((t) => t.id === p.id), `${p.id}: no animated counterpart`);
}
// Print stays out of the motion layer: no print format among motion outputs.
ok(!OUTPUT_FORMATS.some((f) => /pdf/i.test(f.id ?? '') || /pdf/i.test(f.label ?? '')), 'a PDF output was added to motion OUTPUT_FORMATS');

// Sizes: A4 at 300 dpi with 3 mm bleed is 216x303 mm = 2551x3579 px.
const a4 = paperSize('A4', 'portrait');
ok(a4.w === 210 && a4.h === 297, 'A4 is not 210x297');
const px = printPixels({ trimW: 210, trimH: 297, bleed: 3, dpi: 300 });
ok(px.width === 2551 && px.height === 3579 && !px.reduced, `A4 pixels wrong: ${px.width}x${px.height}`);
ok(Math.abs(px.trim.x - 35.43) < 0.01, 'bleed offset wrong');
const big = printPixels({ trimW: 12000, trimH: 4000, bleed: 0, dpi: 100 });
ok(big.reduced && Math.max(big.width, big.height) <= 16000 && big.width * big.height <= 72_000_000, 'large size not capped');

// PDF: every xref offset points at its object, startxref at the table.
const fakeJpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
const pdf = jpegPdf({ jpeg: fakeJpeg, pxW: 10, pxH: 14, pageW: 216, pageH: 303, bleed: 3, title: 'Test (one)' });
const latin = Buffer.from(pdf).toString('latin1');
const xrefAt = Number(latin.match(/startxref\n(\d+)/)[1]);
ok(latin.startsWith('%PDF-1.4') && latin.slice(xrefAt, xrefAt + 4) === 'xref', 'startxref does not point at the xref table');
const entries = latin.slice(xrefAt).split('\n').slice(3, 9);
entries.forEach((e, i) => ok(latin.slice(Number(e.slice(0, 10)), Number(e.slice(0, 10)) + 8) === `${i + 1} 0 obj\n`, `xref entry ${i + 1} is off`));
ok(/\/TrimBox \[8\.504 8\.504 603\.779 850\.394\]/.test(latin), 'TrimBox wrong: ' + latin.match(/\/TrimBox \[[^\]]*\]/)?.[0]);
ok(/\/Length 7 >>\nstream\n\xff\xd8/.test(latin), 'image stream length or bytes wrong');

// PNG: build a 1x1 PNG, tag it 300 dpi, read pHYs back.
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0]))), chunk('IEND', Buffer.alloc(0))]);
const tagged = Buffer.from(pngWithDpi(new Uint8Array(png), 300));
const at = tagged.indexOf('pHYs');
ok(at === 33 + 4, 'pHYs not right after IHDR');
ok(tagged.readUInt32BE(at + 4) === 11811 && tagged[at + 12] === 1, 'pHYs value wrong');
ok(tagged.readUInt32BE(at + 13) === crc(tagged.subarray(at, at + 13)), 'pHYs CRC wrong');

for (const f of fails) console.log('FAIL', f);
console.log(`${PRINT_DESIGNS.length} print designs checked; ${fails.length} problem(s)`);
process.exit(fails.length ? 1 : 0);
