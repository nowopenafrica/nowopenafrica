/**
 * Text and pictures out of Word, Excel, PowerPoint and CSV files, in the browser.
 *
 * Only what a reader of the file would see. Hidden sheets, rows, columns and
 * slides, speaker notes, comments and deleted text are left alone: that is
 * where cost prices and private remarks live.
 */

import { strFromU8, unzipSync } from 'fflate';

export interface OfficePicture { name: string; type: 'image/jpeg' | 'image/png' | 'image/webp'; bytes: Uint8Array }
export interface OfficeContent { parts: string[]; pictures: OfficePicture[]; notes: string[] }

/** Under the 9,000 characters the reader sends the model, so no part is cut short. */
export const PART_CHARS = 8500;
export const MAX_PARTS = 5;
/** A small file can unpack to gigabytes. */
const MAX_UNPACKED = 80 * 1024 * 1024;

/** Pack lines into parts. `head` (a price list's title row) starts every part after the first. */
export function toParts(blocks: { head: string; lines: string[] }[], size = PART_CHARS): string[] {
  const parts: string[] = [];
  let cur = '';
  for (const b of blocks) {
    for (const [n, raw] of b.lines.entries()) {
      // One paragraph longer than a part is cut at a space.
      for (let line = raw; line; ) {
        const room = size - b.head.length - 1;
        const cut = line.length <= room ? line.length : Math.max(line.lastIndexOf(' ', room), Math.floor(room / 2));
        const piece = line.slice(0, cut).trim();
        line = line.slice(cut).trim();
        if (cur && cur.length + piece.length + 1 > size) {
          parts.push(cur);
          cur = n > 0 && b.head ? b.head : '';
        }
        cur += (cur ? '\n' : '') + piece;
      }
    }
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

type Files = Record<string, Uint8Array>;
const xml = (files: Files, path: string): Document | null => {
  if (!files[path]) return null;
  const d = new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml');
  return d.getElementsByTagName('parsererror').length ? null : d;
};
const all = (n: Document | Element, tag: string) => [...n.getElementsByTagNameNS('*', tag)];
const kid = (n: Element, tag: string) => [...n.children].find((c) => c.localName === tag);
const attr = (n: Element | undefined, name: string) => (n ? [...n.attributes].find((a) => a.localName === name)?.value : undefined);
const on = (v: string | undefined) => v === '1' || v === 'true';

/** Relationship id to file path, for one part of the package. */
function rels(files: Files, part: string): Record<string, string> {
  const at = part.lastIndexOf('/');
  const dir = part.slice(0, at);
  const d = xml(files, `${dir}/_rels/${part.slice(at + 1)}.rels`);
  const out: Record<string, string> = {};
  if (d) for (const r of all(d, 'Relationship')) {
    if (r.getAttribute('TargetMode') === 'External') continue;
    const target = r.getAttribute('Target') ?? '';
    const path: string[] = target.startsWith('/') ? [] : dir.split('/');
    for (const s of target.split('/')) if (s === '..') path.pop(); else if (s && s !== '.') path.push(s);
    out[r.getAttribute('Id') ?? ''] = path.join('/');
  }
  return out;
}

const TYPES: Record<string, OfficePicture['type']> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const pictures = (files: Files, paths: Iterable<string>): OfficePicture[] => [...new Set(paths)].flatMap((p) => {
  const type = TYPES[p.split('.').pop()!.toLowerCase()];
  return type && files[p] ? [{ name: p.split('/').pop()!, type, bytes: files[p] }] : [];
}).sort((a, b) => b.bytes.length - a.bytes.length);

/* ── Word ───────────────────────────────────────────────────────────────── */

function runText(p: Element): string {
  let s = '';
  const walk = (n: Element) => {
    for (const c of n.children) {
      // A text box is written twice, once for old readers. Hidden text is not shown.
      if (c.localName === 'Fallback' || c.localName === 'del' || c.localName === 'moveFrom') continue;
      if (c.localName === 'r') {
        const props = kid(c, 'rPr');
        const v = props && kid(props, 'vanish');
        if (v && attr(v, 'val') !== '0' && attr(v, 'val') !== 'false') continue;
      }
      if (c.localName === 't') s += c.textContent ?? '';
      else if (c.localName === 'tab') s += ' ';
      else if (c.localName === 'br' || c.localName === 'cr') s += '\n';
      else if (c.localName === 'p') { s += '\n'; walk(c); } else walk(c);
    }
  };
  walk(p);
  return s.replace(/[ \t]+/g, ' ').trim();
}

function word(files: Files): { lines: string[]; pics: string[] } {
  const lines: string[] = [];
  const block = (n: Element) => {
    for (const c of n.children) {
      if (c.localName === 'p') { const t = runText(c); if (t) lines.push(...t.split('\n').map((x) => x.trim()).filter(Boolean)); }
      else if (c.localName === 'tbl') {
        for (const row of [...c.children].filter((x) => x.localName === 'tr')) {
          const t = [...row.children].filter((x) => x.localName === 'tc').map((x) => runText(x).replace(/\s*\n\s*/g, ' ')).filter(Boolean).join(' | ');
          if (t) lines.push(t);
        }
      } else if (['body', 'sdt', 'sdtContent', 'ins'].includes(c.localName)) block(c);
    }
  };
  // Letterheads keep the address and phone number in the header or footer.
  const names = Object.keys(files);
  for (const f of ['word/document.xml', ...names.filter((n) => /^word\/(header|footer)\d*\.xml$/.test(n))]) {
    const d = xml(files, f);
    if (d) block(d.documentElement);
  }
  return { lines: [...new Set(lines)], pics: names.filter((n) => n.startsWith('word/media/')) };
}

/* ── PowerPoint ─────────────────────────────────────────────────────────── */

function slides(files: Files): { lines: string[]; pics: string[]; hidden: number } {
  const deck = xml(files, 'ppt/presentation.xml');
  const map = rels(files, 'ppt/presentation.xml');
  const lines: string[] = [];
  const pics: string[] = [];
  let hidden = 0;
  for (const s of deck ? all(deck, 'sldId') : []) {
    const id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? '';
    const d = xml(files, map[id] ?? '');
    if (!d) continue;
    const show = d.documentElement.getAttribute('show');
    if (show === '0' || show === 'false') { hidden++; continue; }
    for (const row of all(d, 'p').filter((p) => p.namespaceURI?.includes('drawingml'))) {
      const t = all(row, 't').map((x) => x.textContent ?? '').join('').replace(/\s+/g, ' ').trim();
      if (t) lines.push(t);
    }
    pics.push(...Object.values(rels(files, map[id])).filter((p) => p.startsWith('ppt/media/')));
  }
  return { lines, pics, hidden };
}

/* ── Excel ──────────────────────────────────────────────────────────────── */

const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const MONEY_IDS = new Set([5, 6, 7, 8, 42, 44]);
interface Format { date: boolean; money: string; percent: boolean }

function formats(files: Files): Format[] {
  const d = xml(files, 'xl/styles.xml');
  if (!d) return [];
  const codes = new Map(all(d, 'numFmt').map((n) => [Number(n.getAttribute('numFmtId')), n.getAttribute('formatCode') ?? '']));
  const xfs = all(d, 'cellXfs')[0];
  return xfs ? [...xfs.children].map((x) => {
    const id = Number(x.getAttribute('numFmtId'));
    const raw = codes.get(id) ?? '';
    // [$₦-468] is a currency; [Red] and [h] are not.
    const cur = raw.match(/\[\$([^\]-]+)/)?.[1] ?? raw.match(/[₦₵$€£¥₹]/)?.[0]
      ?? raw.match(/"?\b(NGN|GHS|KES|KSh|ZAR|USD|GBP|EUR|XOF|XAF|CFA|FCFA|TZS|UGX|RWF|N|R)\b"?/)?.[1] ?? '';
    const bare = raw.replace(/\[[^\]]*\]|"[^"]*"|\\./g, '');
    return { date: DATE_IDS.has(id) || (!!raw && /[dy]/i.test(bare) && !/[0#]/.test(bare)), money: MONEY_IDS.has(id) && !raw ? '' : cur.trim(), percent: id === 9 || id === 10 || /%/.test(bare) };
  }) : [];
}

export function cellText(raw: string, f: Format | undefined, epoch1904 = false): string {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return raw;
  if (f?.date && n >= 1) return new Date(Math.round((n - (epoch1904 ? 24107 : 25569)) * 86_400_000)).toISOString().slice(0, 10);
  if (f?.percent) return `${Number((n * 100).toFixed(2))}%`;
  const tidy = Number(n.toFixed(2)); // 4999.999999 is how Excel stores 5000
  return f?.money ? `${f.money}${tidy.toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(tidy) ? 0 : 2 })}` : String(tidy);
}

const column = (ref: string) => [...(ref.match(/^[A-Z]+/)?.[0] ?? '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

function sheets(files: Files): { blocks: { head: string; lines: string[] }[]; pics: string[]; hidden: number; hiddenCells: boolean } {
  const book = xml(files, 'xl/workbook.xml');
  const map = rels(files, 'xl/workbook.xml');
  const shared = xml(files, 'xl/sharedStrings.xml');
  const words = shared ? all(shared, 'si').map((s) => all(s, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent ?? '').join('')) : [];
  const fmt = formats(files);
  const epoch1904 = !!book && on(all(book, 'workbookPr')[0]?.getAttribute('date1904') ?? undefined);
  const blocks: { head: string; lines: string[] }[] = [];
  const pics: string[] = [];
  let hidden = 0;
  let hiddenCells = false;
  for (const s of book ? all(book, 'sheet') : []) {
    if (/hidden/i.test(s.getAttribute('state') ?? '')) { hidden++; continue; }
    const path = map[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? ''] ?? '';
    const d = xml(files, path);
    if (!d) continue;
    const off = all(d, 'col').filter((c) => on(c.getAttribute('hidden') ?? undefined)).map((c) => [Number(c.getAttribute('min')), Number(c.getAttribute('max'))]);
    if (off.length) hiddenCells = true;
    const rows: string[][] = [];
    for (const r of all(d, 'row')) {
      if (on(r.getAttribute('hidden') ?? undefined)) { hiddenCells = true; continue; }
      const cells = [...r.children].filter((c) => c.localName === 'c').flatMap((c) => {
        const col = column(c.getAttribute('r') ?? '');
        if (off.some(([a, b]) => col >= a && col <= b)) return [];
        const t = c.getAttribute('t');
        const v = kid(c, 'v')?.textContent ?? '';
        const text = t === 's' ? words[Number(v)] ?? '' : t === 'inlineStr' ? all(c, 't').map((x) => x.textContent ?? '').join('')
          : t === 'e' ? '' : t === 'b' ? (v === '1' ? 'Yes' : 'No') : t === 'str' ? v : cellText(v, fmt[Number(c.getAttribute('s') ?? -1)], epoch1904);
        const one = text.replace(/\s+/g, ' ').trim();
        return one ? [one] : [];
      });
      if (cells.length) rows.push(cells);
    }
    if (rows.length) {
      const title = `Sheet: ${s.getAttribute('name') ?? ''}`;
      const head = rows.slice(0, 5).find((r) => r.length > 1 && r.every((c) => !/^\D{0,4}\d[\d,.]*$/.test(c)));
      blocks.push({ head: head ? `${title}\n${head.join(' | ')}`.slice(0, 600) : title, lines: [title, ...rows.map((r) => r.join(' | '))] });
    }
    for (const dr of Object.values(rels(files, path)).filter((p) => p.startsWith('xl/drawings/'))) {
      pics.push(...Object.values(rels(files, dr)).filter((p) => p.startsWith('xl/media/')));
    }
  }
  return { blocks, pics, hidden, hiddenCells };
}

/* ── One file ───────────────────────────────────────────────────────────── */

export function readOffice(name: string, bytes: Uint8Array): OfficeContent {
  const ext = name.split('.').pop()!.toLowerCase();
  const notes: string[] = [];
  let blocks: { head: string; lines: string[] }[] = [];
  let pics: OfficePicture[] = [];

  if (ext === 'csv') {
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/).map((l) => l.trim()).filter((l) => /[^\s,;"]/.test(l));
    blocks = [{ head: (lines[0] ?? '').slice(0, 600), lines }];
  } else {
    // The old formats, and new ones with a password, share one container.
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
      throw new Error(/^(doc|xls|ppt)$/.test(ext) ? `${name} is in an old format. Open it and save it as .${ext}x, then add that.` : `${name} is locked with a password. Save a copy without one, then add that.`);
    }
    let files: Files;
    let size = 0;
    try {
      files = unzipSync(bytes, { filter: (f) => {
        if (!/\.(xml|rels|jpe?g|png|webp)$/i.test(f.name)) return false;
        size += f.originalSize;
        if (size > MAX_UNPACKED) throw new Error('too big');
        return true;
      } });
    } catch (e) {
      throw new Error(e instanceof Error && e.message === 'too big' ? `${name} is too large once opened. Split it, or save it as a PDF.` : `${name} could not be opened. It may be damaged.`);
    }
    if (files['word/document.xml']) {
      const w = word(files);
      blocks = [{ head: '', lines: w.lines }];
      pics = pictures(files, w.pics);
    } else if (files['ppt/presentation.xml']) {
      const p = slides(files);
      blocks = [{ head: '', lines: p.lines }];
      pics = pictures(files, p.pics);
      if (p.hidden) notes.push(`${p.hidden} hidden ${p.hidden === 1 ? 'slide was' : 'slides were'} left out.`);
    } else if (files['xl/workbook.xml']) {
      const x = sheets(files);
      blocks = x.blocks;
      pics = pictures(files, x.pics);
      if (x.hidden) notes.push(`${x.hidden} hidden ${x.hidden === 1 ? 'sheet was' : 'sheets were'} left out.`);
      if (x.hiddenCells) notes.push('Hidden rows and columns were left out.');
    } else throw new Error(`${name} is not a Word, Excel or PowerPoint file we can open.`);
  }

  const parts = toParts(blocks);
  if (parts.length > MAX_PARTS) notes.push(`It is long: only about the first ${Math.round((MAX_PARTS / parts.length) * 100)}% was added.`);
  return { parts: parts.slice(0, MAX_PARTS), pictures: pics, notes };
}
