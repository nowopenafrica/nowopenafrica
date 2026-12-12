/**
 * Promote inventory feeds: parse a provider's file or feed into the record
 * shape the database's sync functions take (promote_stage_records).
 *
 * Dependency-free on purpose: imported by the promote-sync edge function
 * (Deno), by the admin Integration Centre (browser, for uploads) and by
 * vitest. One parser, so an upload and a scheduled feed of the same file can
 * never disagree.
 *
 * It parses and normalises. It never decides what is true: the database
 * validates every record again (promote_record_problems) and is the
 * authority. validateRecord here exists so the upload preview can show
 * problems before anything is sent.
 *
 * Nothing is invented. A value the file does not carry stays absent: no
 * default city, no guessed coordinates, no geo precision. A source's
 * `defaults` (set by an admin per source, e.g. country NG for a Lagos-only
 * provider) are the only values not read from the row itself.
 */

export type RawRow = Record<string, unknown>;

export interface FeedRecord {
  external_id?: string;
  title?: string;
  subcategory_code?: string;
  description?: string;
  country_code?: string;
  region?: string;
  city?: string;
  district?: string;
  landmark?: string;
  site_address?: string;
  latitude?: number;
  longitude?: number;
  geo_precision?: string;
  dimensions?: string;
  rate_amount?: number;
  rate_period?: string;
  currency?: string;
  production_cost_amount?: number;
  installation_cost_amount?: number;
  image_urls?: string[];
  availability?: { status: string; from?: string; to?: string };
}

export interface SourceConfig {
  /** our field -> the provider's column or dotted path */
  field_map?: Record<string, string>;
  /** values an admin set for every row of this source (never guessed) */
  defaults?: Partial<Record<keyof FeedRecord, string>>;
  /** JSON feeds: dotted path to the array of records */
  records_path?: string;
  /** XML feeds: the element that wraps one record */
  record_tag?: string;
}

export const FEED_FIELDS = [
  'external_id', 'title', 'subcategory_code', 'description', 'country_code', 'region', 'city', 'district',
  'landmark', 'site_address', 'latitude', 'longitude', 'geo_precision', 'dimensions', 'rate_amount',
  'rate_period', 'currency', 'production_cost_amount', 'installation_cost_amount', 'image_urls',
  'availability_status', 'available_from', 'available_to',
] as const;

/** Column names providers commonly use, matched case- and punctuation-insensitively. */
const ALIASES: Record<string, string[]> = {
  external_id: ['id', 'externalid', 'siteid', 'sitecode', 'reference', 'ref', 'boardid', 'faceid', 'code'],
  title: ['name', 'sitename', 'placement', 'placementname', 'location name'],
  subcategory_code: ['subcategory', 'type', 'mediatype', 'format', 'category'],
  description: ['details', 'notes'],
  country_code: ['country', 'countrycode', 'iso'],
  region: ['state', 'province'],
  city: ['town'],
  district: ['area', 'lga', 'neighbourhood', 'neighborhood', 'suburb'],
  landmark: ['nearestlandmark'],
  site_address: ['address', 'street', 'streetaddress'],
  latitude: ['lat'],
  longitude: ['lng', 'lon', 'long'],
  geo_precision: ['precision', 'geoprecision'],
  dimensions: ['size', 'dimension'],
  rate_amount: ['rate', 'price', 'cost', 'amount', 'ratecard'],
  rate_period: ['period', 'per', 'rateper', 'billing'],
  currency: ['ccy', 'currencycode'],
  production_cost_amount: ['production', 'productioncost', 'printcost'],
  installation_cost_amount: ['installation', 'installationcost', 'flightingcost'],
  image_urls: ['image', 'images', 'photo', 'photos', 'imageurl', 'photourl', 'pictures'],
  availability_status: ['availability', 'status', 'available'],
  available_from: ['from', 'startdate', 'availablefrom'],
  available_to: ['to', 'enddate', 'availableto', 'until'],
};

const NUMERIC = new Set(['latitude', 'longitude', 'rate_amount', 'production_cost_amount', 'installation_cost_amount']);
const RATE_PERIODS: Record<string, string> = {
  day: 'day', daily: 'day', perday: 'day', week: 'week', weekly: 'week', perweek: 'week',
  month: 'month', monthly: 'month', permonth: 'month', spot: 'spot', perspot: 'spot',
  insertion: 'insertion', perinsertion: 'insertion', campaign: 'campaign', percampaign: 'campaign',
};
const AVAILABILITY: Record<string, string> = {
  available: 'available', free: 'available', vacant: 'available', open: 'available', yes: 'available',
  booked: 'booked', sold: 'booked', taken: 'booked', occupied: 'booked',
  unavailable: 'unavailable', no: 'unavailable', maintenance: 'maintenance', repair: 'maintenance',
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function getPath(row: unknown, path: string): unknown {
  let cur: unknown = row;
  for (const part of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** "₦1,200,000.50" -> 1200000.5. Anything else unreadable -> NaN (rejected, never 0). */
export function readNumber(v: unknown): number | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (s === '') return undefined;
  const cleaned = s.replace(/[\s,₦$€£]|NGN|KES|GHS|ZAR|USD|EUR|GBP/gi, '');
  return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

function text(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = (typeof v === 'object' ? JSON.stringify(v) : String(v)).trim();
  return s === '' ? undefined : s;
}

/** A spreadsheet date serial (Excel) or an ISO-ish date -> YYYY-MM-DD; unreadable -> the raw text (DB rejects it). */
function readDate(v: unknown): string | undefined {
  const s = text(v);
  if (!s) return undefined;
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : s;
}

/** One provider row -> one FeedRecord. Empty values are left out, never defaulted. */
export function normaliseRow(row: RawRow, config: SourceConfig = {}): FeedRecord {
  const keys = Object.keys(row);
  const bySquash = new Map(keys.map((k) => [squash(k), k]));
  const pick = (field: string): unknown => {
    const mapped = config.field_map?.[field];
    if (mapped) return getPath(row, mapped);
    const direct = bySquash.get(squash(field));
    if (direct !== undefined) return row[direct];
    for (const alias of ALIASES[field] ?? []) {
      const k = bySquash.get(squash(alias));
      if (k !== undefined) return row[k];
    }
    return undefined;
  };

  const out: Record<string, unknown> = {};
  for (const field of FEED_FIELDS) {
    let v = pick(field);
    if ((v == null || v === '') && config.defaults && field in config.defaults) {
      v = config.defaults[field as keyof FeedRecord];
    }
    if (v == null || v === '') continue;
    out[field] = v;
  }

  const rec: FeedRecord = {};
  for (const [k, v] of Object.entries(out)) {
    if (k === 'availability_status' || k === 'available_from' || k === 'available_to') continue;
    if (NUMERIC.has(k)) {
      const n = readNumber(v);
      if (n !== undefined) (rec as Record<string, unknown>)[k] = n;
    } else if (k === 'image_urls') {
      const list = Array.isArray(v) ? v.map(String) : String(v).split(/[|\s,;]+/);
      const urls = list.map((u) => u.trim()).filter(Boolean);
      if (urls.length) rec.image_urls = urls;
    } else {
      const t = text(v);
      if (t !== undefined) (rec as Record<string, unknown>)[k] = t;
    }
  }

  if (rec.country_code) rec.country_code = rec.country_code.toUpperCase();
  if (rec.currency) rec.currency = rec.currency.toUpperCase();
  if (rec.subcategory_code) rec.subcategory_code = rec.subcategory_code.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (rec.geo_precision) rec.geo_precision = rec.geo_precision.toLowerCase();
  if (rec.rate_period) rec.rate_period = RATE_PERIODS[squash(rec.rate_period)] ?? rec.rate_period.toLowerCase();

  const status = text(out.availability_status);
  if (status) {
    rec.availability = { status: AVAILABILITY[squash(status)] ?? status.toLowerCase() };
    const from = readDate(out.available_from);
    const to = readDate(out.available_to);
    if (from) rec.availability.from = from;
    if (to) rec.availability.to = to;
  }
  return rec;
}

/** Problems the upload preview can show before sending. The database checks again. */
export function validateRecord(r: FeedRecord): string[] {
  const p: string[] = [];
  if (!r.external_id) p.push('external_id is missing');
  if (!r.title) p.push('title is missing');
  if (!r.city) p.push('city is missing');
  else if (r.city.includes(',')) p.push('city must be the city on its own');
  if (!r.subcategory_code) p.push('subcategory_code is missing');
  if (!r.country_code || !/^[A-Z]{2}$/.test(r.country_code)) p.push('country_code must be two letters, e.g. NG');
  if (r.currency !== undefined && !/^[A-Z]{3}$/.test(r.currency)) p.push('currency must be three letters, e.g. NGN');
  for (const k of ['rate_amount', 'production_cost_amount', 'installation_cost_amount', 'latitude', 'longitude'] as const) {
    const v = r[k];
    if (v !== undefined && Number.isNaN(v)) p.push(`${k} is not a number`);
  }
  for (const k of ['rate_amount', 'production_cost_amount', 'installation_cost_amount'] as const) {
    const v = r[k];
    if (v !== undefined && v < 0) p.push(`${k} is negative`);
  }
  if (r.rate_amount !== undefined && !r.rate_period) p.push('rate_amount needs rate_period');
  if (r.rate_period && !['day', 'week', 'month', 'spot', 'insertion', 'campaign'].includes(r.rate_period)) {
    p.push(`unknown rate_period ${r.rate_period}`);
  }
  if ((r.latitude === undefined) !== (r.longitude === undefined)) p.push('latitude and longitude come together');
  else if (r.latitude !== undefined) {
    if (Math.abs(r.latitude) > 90 || Math.abs(r.longitude ?? 0) > 180) p.push('coordinates out of range');
    if (!['exact', 'street', 'district', 'city'].includes(r.geo_precision ?? '')) {
      p.push('coordinates need geo_precision (exact, street, district or city)');
    }
  }
  for (const u of r.image_urls ?? []) if (!u.startsWith('https://')) p.push('image URLs must be https');
  if (r.availability && !['available', 'booked', 'unavailable', 'maintenance'].includes(r.availability.status)) {
    p.push('availability must be available, booked, unavailable or maintenance');
  }
  return [...new Set(p)];
}

/* ── CSV ────────────────────────────────────────────────────────────────── */

/** RFC 4180 CSV (quotes, doubled quotes, CRLF, BOM). Comma, semicolon or tab, detected from the header. */
export function parseCsv(input: string): RawRow[] {
  const src = input.replace(/^﻿/, '');
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0][0];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) return [];
  const header = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}

/* ── JSON ───────────────────────────────────────────────────────────────── */

export function parseJsonFeed(input: string, recordsPath?: string): RawRow[] {
  const doc = JSON.parse(input);
  let list: unknown = recordsPath ? getPath(doc, recordsPath) : doc;
  if (!recordsPath && !Array.isArray(list) && list && typeof list === 'object') {
    for (const k of ['placements', 'inventory', 'items', 'data', 'results', 'records', 'sites']) {
      const v = (list as Record<string, unknown>)[k];
      if (Array.isArray(v)) { list = v; break; }
    }
  }
  if (!Array.isArray(list)) throw new Error(recordsPath ? `No array at "${recordsPath}"` : 'No array of records found; set records_path');
  return list.filter((x) => x && typeof x === 'object') as RawRow[];
}

/* ── XML ────────────────────────────────────────────────────────────────── */

export interface XmlNode { name: string; attrs: Record<string, string>; children: XmlNode[]; text: string }

const decodeEntities = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** A small, strict-enough XML reader: elements, attributes, text, CDATA. No DTDs, no entities beyond the five. */
export function parseXml(input: string): XmlNode {
  const root: XmlNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<\/\s*([^\s>]+)\s*>|<\s*([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) {
      if (stack.length > 1 && top.name === m[2]) stack.pop();
      else throw new Error(`XML: unexpected </${m[2]}>`);
    } else if (m[3] !== undefined) {
      const attrs: Record<string, string> = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeEntities(a[2] ?? a[3] ?? '');
      const node: XmlNode = { name: m[3], attrs, children: [], text: '' };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined) top.text += decodeEntities(m[6]);
  }
  if (stack.length !== 1) throw new Error(`XML: <${stack[stack.length - 1].name}> is never closed`);
  return root;
}

const localName = (n: string) => n.includes(':') ? n.slice(n.indexOf(':') + 1) : n;

function xmlToRow(n: XmlNode): RawRow {
  const row: RawRow = { ...n.attrs };
  for (const c of n.children) {
    const key = localName(c.name);
    const value: unknown = c.children.length ? xmlToRow(c) : (c.attrs.href ?? c.text.trim());
    if (key in row) {
      const prev = row[key];
      row[key] = Array.isArray(prev) ? [...prev, value] : [prev, value];
    } else row[key] = value;
  }
  return row;
}

/** Records = every element named recordTag; without one, the most repeated element under the document root. */
export function parseXmlFeed(input: string, recordTag?: string): RawRow[] {
  const root = parseXml(input);
  const found: XmlNode[] = [];
  if (recordTag) {
    const walk = (n: XmlNode) => { for (const c of n.children) { if (localName(c.name) === recordTag) found.push(c); else walk(c); } };
    walk(root);
  } else {
    // Descend through single wrappers, then take the most common child name.
    let n = root;
    while (n.children.length === 1 && n.children[0].children.length) n = n.children[0];
    const freq = new Map<string, number>();
    for (const c of n.children) freq.set(c.name, (freq.get(c.name) ?? 0) + 1);
    const tag = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (tag) found.push(...n.children.filter((c) => c.name === tag));
  }
  return found.map(xmlToRow);
}

/* ── XLSX (first sheet) ─────────────────────────────────────────────────── */

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads the zip directory of an .xlsx and returns name -> bytes for the parts we need. */
async function readZip(buf: Uint8Array, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not an .xlsx file (no zip directory)');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Corrupt .xlsx directory');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!want(name)) continue;
    const lnlen = dv.getUint16(local + 26, true);
    const lxlen = dv.getUint16(local + 28, true);
    const data = buf.subarray(local + 30 + lnlen + lxlen, local + 30 + lnlen + lxlen + csize);
    out.set(name, method === 0 ? data : await inflateRaw(data));
  }
  return out;
}

const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

export async function parseXlsx(data: ArrayBuffer | Uint8Array): Promise<RawRow[]> {
  const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
  const parts = await readZip(buf, (n) => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n) || n === 'xl/workbook.xml');
  const dec = new TextDecoder();
  const shared: string[] = [];
  const ss = parts.get('xl/sharedStrings.xml');
  if (ss) {
    const doc = parseXml(dec.decode(ss));
    const sst = doc.children.find((c) => localName(c.name) === 'sst');
    for (const si of sst?.children ?? []) {
      const collect = (n: XmlNode): string => localName(n.name) === 't' ? n.text : n.children.map(collect).join('');
      shared.push(collect(si));
    }
  }
  const sheetName = [...parts.keys()].filter((k) => k.startsWith('xl/worksheets/')).sort((a, b) =>
    Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]))[0];
  if (!sheetName) throw new Error('The workbook has no worksheet');
  const sheet = parseXml(dec.decode(parts.get(sheetName)!));
  const grid: string[][] = [];
  const walk = (n: XmlNode) => {
    for (const c of n.children) {
      if (localName(c.name) === 'row') {
        const cells: string[] = [];
        for (const cell of c.children.filter((x) => localName(x.name) === 'c')) {
          const v = cell.children.find((x) => localName(x.name) === 'v')?.text ?? '';
          const inline = cell.children.find((x) => localName(x.name) === 'is');
          const value = cell.attrs.t === 's' ? (shared[Number(v)] ?? '')
            : cell.attrs.t === 'inlineStr' ? (inline?.children.map((t) => t.text).join('') ?? '')
            : v;
          cells[cell.attrs.r ? colIndex(cell.attrs.r) : cells.length] = value;
        }
        grid.push(Array.from(cells, (x) => x ?? ''));
      } else walk(c);
    }
  };
  walk(sheet);
  const rows = grid.filter((r) => r.some((c) => c.trim() !== ''));
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}

/* ── One entry point ────────────────────────────────────────────────────── */

export type FeedFormat = 'csv' | 'json' | 'xml' | 'xlsx';

export function formatFromName(name: string): FeedFormat | null {
  const ext = name.toLowerCase().split('.').pop();
  return ext === 'csv' || ext === 'json' || ext === 'xml' || ext === 'xlsx' ? ext : null;
}

export async function parseFeed(format: FeedFormat, body: string | ArrayBuffer | Uint8Array, config: SourceConfig = {}): Promise<FeedRecord[]> {
  const asText = () => typeof body === 'string' ? body : new TextDecoder().decode(body);
  const rows = format === 'csv' ? parseCsv(asText())
    : format === 'json' ? parseJsonFeed(asText(), config.records_path)
    : format === 'xml' ? parseXmlFeed(asText(), config.record_tag)
    : await parseXlsx(typeof body === 'string' ? new TextEncoder().encode(body) : body);
  return rows.map((r) => normaliseRow(r, config));
}

/* ── Fetch safety (edge function) ───────────────────────────────────────── */

/** https only, and never a private, loopback, link-local or metadata address. */
export function feedUrlProblem(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return 'not a URL'; }
  if (u.protocol !== 'https:') return 'feeds must be https';
  if (u.username || u.password) return 'credentials in the URL are not allowed; use a PROMOTE_FEED_* secret';
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return 'private host';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
      return 'private address';
    }
  }
  if (h.includes(':') && (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80'))) return 'private address';
  return null;
}
