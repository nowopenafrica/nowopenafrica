/**
 * Files in and pictures out for the AI Business Builder.
 *
 * In: every image is kept as uploaded (private bucket) next to a JPEG copy the
 * model can read. A PDF becomes one JPEG per page. Word, Excel, PowerPoint and
 * CSV files become text, plus any pictures inside them.
 * Out: approving a picture makes a web-sized copy in the public bucket. The
 * original stays private and untouched.
 */

import { supabase } from './supabase';
import { compressImage } from './imageCompression';
import { picturesOf } from '../../supabase/functions/_shared/businessBuilder';
import { cutBackground, findBackground, logoWarnings, visibleBox, type Pixels, type Rect } from './logoCut';
import { addSource, approveItem, instagramHandle, removeSourceRow, saveLogoRow, startOverRow, undoItem, type BuilderItem, type BuilderSource, type Decision } from './businessBuilder';

const BUCKET = 'builder-materials';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const PDF_PAGE_LIMIT = 10;
const READ_EDGE = 1600;
/** A page with this much real text is read as text, which costs no picture call. */
const PDF_TEXT_MIN = 200;
/** Pictures taken from one Office file, and the smallest worth taking: below this it is an icon or a rule. */
const OFFICE_PICTURES = 10;
const OFFICE_PICTURE_MIN = 200;

const isOffice = (name: string) => /\.(docx|xlsx|pptx|csv|doc|xls|ppt|docm|xlsm|pptm)$/i.test(name);

export async function sha256(data: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function redraw(blob: Blob, edge: number, type: string, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('This browser could not process the picture.');
  if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const size = { width: bmp.width, height: bmp.height };
  bmp.close();
  const out = await new Promise<Blob | null>((r) => c.toBlob(r, type, quality));
  if (!out) throw new Error('This browser could not process the picture.');
  return { blob: out, ...size };
}

/** 16x16 RGB as hex: enough to know the same photograph at another size. */
async function thumbOf(blob: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, 256, 256);
  bmp.close();
  const { data } = ctx.getImageData(0, 0, 256, 256);
  const sum = new Float64Array(16 * 16 * 3);
  for (let i = 0; i < 256 * 256; i++) {
    const cell = (Math.floor(i / 256 / 16) * 16 + Math.floor((i % 256) / 16)) * 3;
    for (let k = 0; k < 3; k++) sum[cell + k] += data[i * 4 + k];
  }
  return [...sum].map((v) => Math.round(v / 256).toString(16).padStart(2, '0')).join('');
}

async function put(path: string, blob: Blob): Promise<string> {
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}
const drop = (paths: string[]) => (paths.length ? supabase.storage.from(BUCKET).remove(paths) : null);

/** Register uploaded files, and clean them up if the database says no or already has them. */
async function register(sessionId: string, row: Record<string, unknown>, paths: string[]): Promise<boolean> {
  try {
    const id = await addSource(sessionId, row);
    if (!id) await drop(paths);
    return id !== null;
  } catch (e) {
    await drop(paths);
    throw e;
  }
}

export interface AddResult { added: number; duplicates: number; note?: string }

async function addPicture(sessionId: string, file: Blob, label: string, min = 0): Promise<boolean | 'small'> {
  const jpg = await redraw(file, READ_EDGE, 'image/jpeg', 0.85).catch(() => { throw new Error(`${label} could not be opened. It may be damaged.`); });
  if (Math.min(jpg.width, jpg.height) < min) return 'small';
  const [hash, thumb] = [await sha256(await file.arrayBuffer()), await thumbOf(jpg.blob)];
  const base = `${sessionId}/${crypto.randomUUID()}`;
  const original = await put(`${base}-original`, file);
  const read = await put(`${base}.jpg`, jpg.blob).catch(async (e) => { await drop([original]); throw e; });
  return register(sessionId, {
    kind: 'image', label, storage_path: original, read_path: read, sha256: hash, width: jpg.width, height: jpg.height, thumb,
  }, [original, read]);
}

async function addOffice(sessionId: string, file: File): Promise<AddResult> {
  const { readOffice } = await import('./officeText');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = await sha256(bytes.slice().buffer);
  const doc = readOffice(file.name, bytes);
  const out: AddResult = { added: 0, duplicates: 0 };
  const notes = [...doc.notes];
  const count = (isNew: boolean) => { if (isNew) out.added += 1; else out.duplicates += 1; };
  for (const [n, text] of doc.parts.entries()) {
    count(await register(sessionId, {
      kind: 'document', label: doc.parts.length > 1 ? `${file.name}, part ${n + 1}` : file.name, input_text: text, sha256: `${hash}-${n + 1}`,
    }, []));
  }
  let taken = 0;
  let left = 0;
  for (const p of doc.pictures) {
    if (taken >= OFFICE_PICTURES) { left += 1; continue; }
    try {
      const r = await addPicture(sessionId, new Blob([p.bytes.slice().buffer], { type: p.type }), `${file.name}, picture ${taken + 1}`, OFFICE_PICTURE_MIN);
      if (r === 'small') continue;
      taken += 1;
      count(r);
    } catch (e) {
      // One bad picture must not cost the text. A full workspace is worth saying once.
      notes.push(e instanceof Error ? e.message : String(e));
      break;
    }
  }
  if (left) notes.push(`Only the ${OFFICE_PICTURES} largest pictures inside it were added.`);
  if (!out.added && !out.duplicates) throw new Error(`${file.name} has no text or pictures we can use.`);
  if (notes.length) out.note = `${file.name}: ${notes.join(' ')}`;
  return out;
}

/** Add one file. Throws with a sentence a person can act on. */
export async function addFile(sessionId: string, file: File): Promise<AddResult> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is over 25 MB.`);
  if (isOffice(file.name)) return addOffice(sessionId, file);

  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const { renderPdf } = await import('./studio/importPdf');
    const data = await file.arrayBuffer();
    const hash = await sha256(data.slice(0)); // pdf.js takes ownership of the buffer it is given
    const pdf = await renderPdf(data, PDF_PAGE_LIMIT).catch(() => { throw new Error(`${file.name} could not be opened. It may be locked or damaged.`); });
    const base = `${sessionId}/${crypto.randomUUID()}`;
    const out: AddResult = { added: 0, duplicates: 0 };
    for (const [n, page] of pdf.pages.entries()) {
      const jpg = await redraw(page.blob, READ_EDGE, 'image/jpeg', 0.85);
      const path = await put(`${base}-p${n + 1}.jpg`, jpg.blob);
      const text = page.lines.map((t) => t.text).join(' ').replace(/\s+/g, ' ').trim();
      const isNew = await register(sessionId, {
        kind: 'pdf_page', label: `${file.name}, page ${n + 1}`, read_path: path, sha256: `${hash}-${n + 1}`,
        width: jpg.width, height: jpg.height, input_text: text.length >= PDF_TEXT_MIN ? text : null,
      }, [path]);
      if (isNew) out.added += 1; else out.duplicates += 1;
    }
    if (pdf.pageCount > pdf.pages.length) out.note = `${file.name} has ${pdf.pageCount} pages. Only the first ${pdf.pages.length} were added.`;
    return out;
  }

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error(/heic|heif/i.test(file.type + file.name)
      ? `${file.name} is an iPhone HEIC photo. Save it as JPG first.`
      : `${file.name} is not a file we can read. Use pictures, PDF, Word, Excel, PowerPoint or CSV.`);
  }
  const isNew = await addPicture(sessionId, file, file.name);
  return { added: isNew ? 1 : 0, duplicates: isNew ? 0 : 1 };
}

export async function addLink(sessionId: string, raw: string): Promise<boolean> {
  const handle = instagramHandle(raw);
  if (handle) {
    return await addSource(sessionId, { kind: 'instagram', label: `Instagram @${handle}`, url: `https://www.instagram.com/${handle}/` }) !== null;
  }
  const url = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  let host: string;
  try { host = new URL(url).hostname; } catch { throw new Error('That does not look like a web address.'); }
  if (!host.includes('.')) throw new Error('That does not look like a web address.');
  return await addSource(sessionId, { kind: 'website', label: url.replace(/^https?:\/\/(www\.)?/i, ''), url }) !== null;
}

export const addNote = async (sessionId: string, text: string) =>
  await addSource(sessionId, { kind: 'note', label: text.trim().slice(0, 60), input_text: text.trim() }) !== null;

export async function removeSource(id: string): Promise<void> {
  await drop(await removeSourceRow(id));
}

/** A clean start for an owner's next update. What is on the page stays. */
export async function startOver(sessionId: string): Promise<void> {
  await drop(await startOverRow(sessionId));
}

/** Short-lived links to the private pictures, keyed by source id. */
export async function signedPictures(sources: BuilderSource[]): Promise<Record<string, string>> {
  const withFile = sources.filter((s) => s.read_path);
  if (!withFile.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(withFile.map((s) => s.read_path!), 3600);
  if (error) throw new Error(error.message);
  const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return Object.fromEntries(withFile.flatMap((s) => { const u = byPath.get(s.read_path!); return u ? [[s.id, u]] : []; }));
}

/* ── The logo maker ─────────────────────────────────────────────────────── */

export interface CutLogo { blob: Blob; url: string; width: number; height: number; notes: string[] }
const LOGO_EDGE = 2000;

export async function openPicture(s: BuilderSource): Promise<ImageBitmap> {
  const { data, error } = await supabase.storage.from(BUCKET).download(s.storage_path ?? s.read_path ?? '');
  if (error || !data) throw new Error('The picture could not be opened. Try again.');
  return createImageBitmap(data);
}

function draw(source: CanvasImageSource, from: Rect, width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser could not process the picture.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, from.x, from.y, from.width, from.height, 0, 0, width, height);
  return [c, ctx];
}

/** The boxed part of a picture (0 to 1 on each side), with its flat background off and spare margin trimmed. */
export async function cutLogo(bmp: ImageBitmap, box: Rect, mode: 'keep' | 'outside' | 'inside'): Promise<CutLogo> {
  const from = { x: Math.round(box.x * bmp.width), y: Math.round(box.y * bmp.height), width: Math.max(1, Math.round(box.width * bmp.width)), height: Math.max(1, Math.round(box.height * bmp.height)) };
  const k = Math.min(1, LOGO_EDGE / Math.max(from.width, from.height));
  const w = Math.max(1, Math.round(from.width * k));
  const h = Math.max(1, Math.round(from.height * k));
  let [c, ctx] = draw(bmp, from, w, h);
  let px: Pixels = ctx.getImageData(0, 0, w, h);
  const notes: string[] = [];
  const bg = findBackground(px);
  if (mode !== 'keep' && bg.kind === 'busy') notes.push('The background here is not one plain colour, so it was kept. Drag a tighter box, or ask the business for a PNG.');
  if (bg.kind === 'transparent') notes.push('This logo already has a clear background.');
  if (mode !== 'keep' && bg.kind === 'flat') {
    px = cutBackground(px, bg.color, mode === 'inside');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(px.data), w, h), 0, 0);
  }
  const seen = visibleBox(px);
  if (!seen) throw new Error('Nothing is left once the background is off. Keep the background, or drag a different box.');
  if (seen.width < w || seen.height < h) {
    [c, ctx] = draw(c, seen, seen.width, seen.height);
    px = ctx.getImageData(0, 0, seen.width, seen.height);
  }
  notes.push(...logoWarnings(px, seen));
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('This browser could not process the picture.');
  return { blob, url: URL.createObjectURL(blob), width: c.width, height: c.height, notes };
}

export async function saveLogo(from: BuilderSource, cut: CutLogo): Promise<void> {
  const base = `${from.session_id}/${crypto.randomUUID()}`;
  const [web, hash] = [await redraw(cut.blob, READ_EDGE, 'image/webp', 0.92), await sha256(await cut.blob.arrayBuffer())];
  const paths: string[] = [];
  try {
    paths.push(await put(`${base}-logo.png`, cut.blob));
    paths.push(await put(`${base}-logo.webp`, web.blob));
    await drop(await saveLogoRow(from.id, { storage_path: paths[0], read_path: paths[1], sha256: `${hash}-${crypto.randomUUID()}`, width: cut.width, height: cut.height }));
  } catch (e) {
    await drop(paths);
    throw e;
  }
}

/* ── Publishing ─────────────────────────────────────────────────────────── */

/** A web-sized copy of one material in the public bucket. Returns its path. */
async function publishPicture(sourceId: string, isLogo: boolean, businessId: string, sources: BuilderSource[]): Promise<string> {
  const src = sources.find((s) => s.id === sourceId);
  if (!src?.storage_path) throw new Error('The picture for this item is no longer in the materials.');
  const { data, error } = await supabase.storage.from(BUCKET).download(src.storage_path);
  if (error || !data) throw new Error('The picture could not be opened. Try again.');

  // A logo keeps its transparency, so it is never turned into a JPEG.
  const web = isLogo
    ? (await redraw(data, 800, 'image/webp', 0.92)).blob
    : await compressImage(new File([data], src.label, { type: data.type }));
  const ext = ({ 'image/webp': 'webp', 'image/png': 'png' } as Record<string, string>)[web.type] ?? 'jpg';
  const path = `builder/${businessId}/${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage.from('business-images').upload(path, web, { contentType: web.type, cacheControl: '31536000' });
  if (up.error) throw new Error(`The picture could not be published: ${up.error.message}`);
  return path;
}

/** Approve an item, publishing its pictures first when it has any. All of them, or none. */
export async function publishItem(item: BuilderItem, businessId: string, sources: BuilderSource[]): Promise<Decision> {
  const wanted = item.kind === 'field' ? [] : item.kind === 'project' ? picturesOf(item.value) : picturesOf({ image_source: item.value.image_source });
  if (!wanted.length) return approveItem(item.id, null);
  const bucket = supabase.storage.from('business-images');
  const paths: string[] = [];
  try {
    for (const id of wanted) paths.push(await publishPicture(id, item.kind === 'logo', businessId, sources));
    const [cover, ...more] = paths.map((p) => bucket.getPublicUrl(p).data.publicUrl);
    const r = await approveItem(item.id, cover, more);
    if (!r.ok) await bucket.remove(paths);
    return r;
  } catch (e) {
    if (paths.length) await bucket.remove(paths);
    throw e;
  }
}

/** Undo an approval and take its public pictures down. */
export async function unpublishItem(item: BuilderItem): Promise<Decision> {
  const r = await undoItem(item.id);
  const more = Array.isArray(item.applied?.images) ? item.applied.images as { url?: string }[] : [];
  const paths = [item.applied?.image_url ?? item.applied?.logo_url, ...more.map((m) => m.url)]
    .map((u) => String(u ?? '').split('/business-images/')[1]).filter((p) => p?.startsWith('builder/'));
  if (r.ok && item.value.image_source && paths.length) await supabase.storage.from('business-images').remove(paths);
  return r;
}
