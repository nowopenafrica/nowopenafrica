import { describe, expect, it } from 'vitest';
import {
  feedUrlProblem, formatFromName, normaliseRow, parseCsv, parseFeed, parseJsonFeed, parseXlsx, parseXmlFeed, readNumber,
  validateRecord,
} from './promoteFeed';

describe('parseCsv', () => {
  it('handles quotes, doubled quotes, CRLF, BOM and blank lines', () => {
    const rows = parseCsv('﻿id,name,notes\r\nA1,"Allen, Ikeja","He said ""hi"""\r\n\r\nA2,Lekki,\r\n');
    expect(rows).toEqual([
      { id: 'A1', name: 'Allen, Ikeja', notes: 'He said "hi"' },
      { id: 'A2', name: 'Lekki', notes: '' },
    ]);
  });
  it('detects semicolon delimiters', () => {
    expect(parseCsv('id;rate\nA1;1.200')).toEqual([{ id: 'A1', rate: '1.200' }]);
  });
  it('keeps newlines inside quoted cells', () => {
    expect(parseCsv('id,desc\nA1,"line one\nline two"')[0].desc).toBe('line one\nline two');
  });
});

describe('normaliseRow', () => {
  it('maps common provider column names and coerces values', () => {
    const r = normaliseRow({
      'Site ID': 'LAG-001', 'Site Name': 'Allen Avenue gantry', Type: 'Static Billboard', Country: 'ng',
      Town: 'Lagos', LGA: 'Ikeja', Lat: '6.6018', Lng: '3.3515', Precision: 'Exact', Price: '₦1,200,000',
      Period: 'Monthly', Currency: 'ngn', Photos: 'https://cdn.example.org/a.jpg | https://cdn.example.org/b.jpg',
      Availability: 'Vacant', From: '2027-01-01',
    });
    expect(r).toEqual({
      external_id: 'LAG-001', title: 'Allen Avenue gantry', subcategory_code: 'static_billboard', country_code: 'NG',
      city: 'Lagos', district: 'Ikeja', latitude: 6.6018, longitude: 3.3515, geo_precision: 'exact',
      rate_amount: 1200000, rate_period: 'month', currency: 'NGN',
      image_urls: ['https://cdn.example.org/a.jpg', 'https://cdn.example.org/b.jpg'],
      availability: { status: 'available', from: '2027-01-01' },
    });
  });
  it('never invents a value the row does not carry', () => {
    const r = normaliseRow({ id: 'X', name: 'Somewhere' });
    expect(r).toEqual({ external_id: 'X', title: 'Somewhere' });
    expect(r.city).toBeUndefined();
    expect(r.geo_precision).toBeUndefined();
    expect(r.availability).toBeUndefined();
  });
  it('uses an explicit field map and admin defaults, row values first', () => {
    const r = normaliseRow({ ref: { code: 'Q1' }, label: 'Q site', cityName: '' },
      { field_map: { external_id: 'ref.code', title: 'label', city: 'cityName' }, defaults: { city: 'Abuja', country_code: 'NG' } });
    expect(r).toMatchObject({ external_id: 'Q1', title: 'Q site', city: 'Abuja', country_code: 'NG' });
  });
  it('turns an unreadable price into NaN (rejected), never 0', () => {
    expect(readNumber('call us')).toBeNaN();
    expect(readNumber('')).toBeUndefined();
    expect(normaliseRow({ id: 'A', rate: 'POA' }).rate_amount).toBeNaN();
  });
  it('reads spreadsheet date serials', () => {
    expect(normaliseRow({ id: 'A', availability: 'booked', until: '46388' }).availability).toEqual({ status: 'booked', to: '2027-01-01' });
  });
});

describe('validateRecord', () => {
  const good = { external_id: 'A', title: 'T', city: 'Lagos', subcategory_code: 'static_billboard', country_code: 'NG' };
  it('accepts a minimal record', () => expect(validateRecord(good)).toEqual([]));
  it('names every problem', () => {
    expect(validateRecord({ ...good, city: 'Ikeja, Lagos', rate_amount: Number.NaN, latitude: 6.5 })).toEqual([
      'city must be the city on its own', 'rate_amount is not a number', 'rate_amount needs rate_period',
      'latitude and longitude come together',
    ]);
  });
  it('requires a precision with coordinates', () => {
    expect(validateRecord({ ...good, latitude: 6.5, longitude: 3.3 })).toContain('coordinates need geo_precision (exact, street, district or city)');
  });
});

describe('parseJsonFeed', () => {
  it('finds the records array under a common key or an explicit path', () => {
    expect(parseJsonFeed('{"data":[{"id":1},{"id":2}]}')).toHaveLength(2);
    expect(parseJsonFeed('{"a":{"b":[{"id":1}]}}', 'a.b')).toEqual([{ id: 1 }]);
    expect(() => parseJsonFeed('{"a":1}')).toThrow(/records_path/);
  });
});

describe('parseXmlFeed', () => {
  const xml = `<?xml version="1.0"?>
    <inventory><placements>
      <placement id="A1"><name>Allen &amp; Co gantry</name><city>Lagos</city><photo>https://x.org/1.jpg</photo><photo>https://x.org/2.jpg</photo></placement>
      <placement id="A2"><name><![CDATA[Lekki <toll>]]></name><city>Lagos</city></placement>
      <!-- a comment -->
    </placements></inventory>`;
  it('takes the repeated element as records, attributes included', () => {
    const rows = parseXmlFeed(xml);
    expect(rows).toEqual([
      { id: 'A1', name: 'Allen & Co gantry', city: 'Lagos', photo: ['https://x.org/1.jpg', 'https://x.org/2.jpg'] },
      { id: 'A2', name: 'Lekki <toll>', city: 'Lagos' },
    ]);
    expect(normaliseRow(rows[0]).image_urls).toEqual(['https://x.org/1.jpg', 'https://x.org/2.jpg']);
  });
  it('honours record_tag and refuses broken XML', () => {
    expect(parseXmlFeed(xml, 'placement')).toHaveLength(2);
    expect(() => parseXmlFeed('<a><b></a>')).toThrow(/XML/);
  });
});

/* A real (stored, uncompressed) .xlsx, built byte by byte. */
function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const locals: number[] = [];
  const central: number[] = [];
  const u16 = (n: number) => [n & 255, (n >> 8) & 255];
  const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  let count = 0;
  for (const [name, body] of Object.entries(files)) {
    const nb = [...enc.encode(name)];
    const data = [...enc.encode(body)];
    const offset = locals.length;
    locals.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0),
      ...u32(data.length), ...u32(data.length), ...u16(nb.length), ...u16(0), ...nb, ...data);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0),
      ...u32(data.length), ...u32(data.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(offset), ...nb);
    count++;
  }
  const end = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(central.length),
    ...u32(locals.length), ...u16(0)];
  return new Uint8Array([...locals, ...central, ...end]);
}

describe('parseXlsx', () => {
  it('reads the first sheet with shared and inline strings', async () => {
    const book = zip({
      'xl/workbook.xml': '<workbook/>',
      'xl/sharedStrings.xml': '<sst><si><t>Site ID</t></si><si><t>Name</t></si><si><t>Rate</t></si><si><r><t>Allen </t></r><r><t>gantry</t></r></si></sst>',
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
        <row r="2"><c r="A2" t="inlineStr"><is><t>LAG-1</t></is></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>1200000</v></c></row>
        <row r="3"><c r="A3" t="inlineStr"><is><t>LAG-2</t></is></c><c r="C3"><v>900000</v></c></row>
      </sheetData></worksheet>`,
    });
    expect(await parseXlsx(book)).toEqual([
      { 'Site ID': 'LAG-1', Name: 'Allen gantry', Rate: '1200000' },
      { 'Site ID': 'LAG-2', Name: '', Rate: '900000' },
    ]);
    const recs = await parseFeed('xlsx', book);
    expect(recs[0]).toMatchObject({ external_id: 'LAG-1', title: 'Allen gantry', rate_amount: 1200000 });
  });
  it('refuses a file that is not a workbook', async () => {
    await expect(parseXlsx(new TextEncoder().encode('id,name'))).rejects.toThrow(/xlsx/);
  });
});

describe('feed safety', () => {
  it('allows public https feeds only', () => {
    expect(feedUrlProblem('https://feeds.provider.africa/inventory.json')).toBeNull();
    expect(feedUrlProblem('http://feeds.provider.africa/x')).toMatch(/https/);
    expect(feedUrlProblem('https://localhost/x')).toMatch(/private/);
    expect(feedUrlProblem('https://169.254.169.254/latest')).toMatch(/private/);
    expect(feedUrlProblem('https://10.0.0.5/x')).toMatch(/private/);
    expect(feedUrlProblem('https://user:pw@x.org/feed')).toMatch(/credentials/);
  });
  it('knows the upload formats', () => {
    expect(formatFromName('Rates Q1.XLSX')).toBe('xlsx');
    expect(formatFromName('feed.pdf')).toBeNull();
  });
});
