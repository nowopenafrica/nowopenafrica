import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { cellText, MAX_PARTS, readOffice, toParts } from './officeText';

const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
const relsOf = (m: Record<string, string>) => `<Relationships xmlns="x">${Object.entries(m).map(([id, t]) => `<Relationship Id="${id}" Target="${t}"/>`).join('')}</Relationships>`;
const w = (body: string, tag = 'document') => `<w:${tag} xmlns:w="w" xmlns:mc="mc">${tag === 'document' ? `<w:body>${body}</w:body>` : body}</w:${tag}>`;
const para = (t: string, props = '') => `<w:p><w:r>${props}<w:t>${t}</w:t></w:r></w:p>`;

const book = (sheet: string, extra: Record<string, string> = {}, state = '') => zip({
  'xl/workbook.xml': `<workbook xmlns="m" ${R}><sheets><sheet name="Prices" r:id="r1"/><sheet name="Costs" r:id="r2" ${state}/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': relsOf({ r1: 'worksheets/sheet1.xml', r2: '/xl/worksheets/sheet2.xml' }),
  'xl/sharedStrings.xml': '<sst xmlns="m"><si><t>Item</t></si><si><t>Price</t></si><si><r><t>Vanilla </t></r><r><t>cake</t></r></si></sst>',
  'xl/styles.xml': `<styleSheet xmlns="m"><numFmts><numFmt numFmtId="164" formatCode="[$₦-468]#,##0"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
  'xl/worksheets/sheet1.xml': sheet,
  'xl/worksheets/sheet2.xml': '<worksheet xmlns="m"><sheetData><row><c r="A1" t="inlineStr"><is><t>Secret cost 900</t></is></c></row></sheetData></worksheet>',
  ...extra,
});

describe('readOffice', () => {
  it('reads Word: paragraphs, tables, letterhead; not deleted or hidden text', () => {
    const got = readOffice('a.docx', zip({
      'word/document.xml': w(`${para('About us')}<w:p><w:del><w:r><w:delText>old price</w:delText></w:r></w:del><w:r><w:t>We bake</w:t></w:r><w:r><w:t xml:space="preserve"> cakes</w:t></w:r></w:p>`
        + `${para('internal note', '<w:rPr><w:vanish/></w:rPr>')}<w:tbl><w:tr><w:tc>${para('Cake')}</w:tc><w:tc>${para('₦5,000')}</w:tc></w:tr></w:tbl>`
        + '<w:p><w:r><mc:AlternateContent><mc:Choice><w:txbxContent><w:p><w:r><w:t>In a box</w:t></w:r></w:p></w:txbxContent></mc:Choice><mc:Fallback><w:t>In a box</w:t></mc:Fallback></mc:AlternateContent></w:r></w:p>'),
      'word/header1.xml': w(para('Call 0803 123 4567'), 'hdr'),
      'word/comments.xml': w(para('do not tell them')),
      'word/media/image1.png': 'png', 'word/media/image2.emf': 'emf',
    }));
    expect(got.parts).toEqual(['About us\nWe bake cakes\nCake | ₦5,000\nIn a box\nCall 0803 123 4567']);
    expect(got.pictures.map((p) => [p.name, p.type])).toEqual([['image1.png', 'image/png']]);
  });

  it('reads Excel with currency and dates as shown, and leaves out what is hidden', () => {
    const got = readOffice('p.xlsx', book(`<worksheet xmlns="m"><cols><col min="3" max="3" hidden="1"/></cols><sheetData>
      <row><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Cost</t></is></c></row>
      <row><c r="A2" t="s"><v>2</v></c><c r="B2" s="1"><v>5000</v></c><c r="C2"><v>1200</v></c><c r="D2" s="2"><v>46016</v></c></row>
      <row hidden="1"><c r="A3" t="inlineStr"><is><t>Old item</t></is></c></row></sheetData></worksheet>`, {}, 'state="hidden"'));
    expect(got.parts).toEqual(['Sheet: Prices\nItem | Price\nVanilla cake | ₦5,000 | 2025-12-25']);
    expect(got.notes).toEqual(['1 hidden sheet was left out.', 'Hidden rows and columns were left out.']);
  });

  it('reads PowerPoint in slide order without hidden slides', () => {
    const slide = (t: string, a = '') => `<p:sld xmlns:p="p" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ${a}><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
    const got = readOffice('d.pptx', zip({
      'ppt/presentation.xml': `<p:presentation xmlns:p="p" ${R}><p:sldIdLst><p:sldId id="1" r:id="b"/><p:sldId id="2" r:id="a"/><p:sldId id="3" r:id="c"/></p:sldIdLst></p:presentation>`,
      'ppt/_rels/presentation.xml.rels': relsOf({ a: 'slides/slide1.xml', b: 'slides/slide2.xml', c: 'slides/slide3.xml' }),
      'ppt/slides/slide1.xml': slide('Second'), 'ppt/slides/slide2.xml': slide('First'), 'ppt/slides/slide3.xml': slide('Margins', 'show="0"'),
      'ppt/slides/_rels/slide1.xml.rels': relsOf({ x: '../media/shown.jpg' }), 'ppt/slides/_rels/slide3.xml.rels': relsOf({ x: '../media/hidden.jpg' }),
      'ppt/media/shown.jpg': 'j', 'ppt/media/hidden.jpg': 'j', 'ppt/notesSlides/notesSlide1.xml': slide('Say nothing about this'),
    }));
    expect(got.parts).toEqual(['First\nSecond']);
    expect(got.pictures.map((p) => p.name)).toEqual(['shown.jpg']);
    expect(got.notes).toEqual(['1 hidden slide was left out.']);
  });

  it('reads CSV saved by Excel in an old encoding', () => {
    expect(readOffice('p.csv', new Uint8Array([...strToU8('Item,Price\r\n,,\r\nCaf'), 0xe9, ...strToU8(',N500')])).parts).toEqual(['Item,Price\nCafé,N500']);
  });

  it('says what to do with old, locked, damaged and unrelated files', () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]);
    expect(() => readOffice('a.doc', ole)).toThrow(/save it as \.docx/);
    expect(() => readOffice('a.xlsx', ole)).toThrow(/password/);
    expect(() => readOffice('a.docx', strToU8('not a zip'))).toThrow(/could not be opened/);
    expect(() => readOffice('a.docx', zip({ 'x.xml': '<a/>' }))).toThrow(/not a Word/);
  });
});

it('keeps every line whole across parts and repeats a price list heading', () => {
  const lines = ['Item | Price', ...Array.from({ length: 60 }, (_, i) => `Cake ${i} | ₦${i}00`)];
  const parts = toParts([{ head: 'Item | Price', lines }], 300);
  expect(parts.every((p) => p.length <= 300 && p.startsWith('Item | Price'))).toBe(true);
  expect(parts.flatMap((p) => p.split('\n')).filter((l) => l !== 'Item | Price')).toEqual(lines.slice(1));
  expect(toParts([{ head: '', lines: ['word '.repeat(200).trim()] }], 100).every((p) => p.length <= 100)).toBe(true);
  expect(MAX_PARTS).toBe(5);
});

it('shows a stored number the way a person would read it', () => {
  expect(cellText('4999.9999999', { date: false, money: '₦', percent: false })).toBe('₦5,000');
  expect(cellText('1500.5', { date: false, money: '₦', percent: false })).toBe('₦1,500.50');
  expect(cellText('0.075', { date: false, money: '', percent: true })).toBe('7.5%');
  expect(cellText('08031234567', undefined)).toBe('8031234567');
});
