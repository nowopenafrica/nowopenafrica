/**
 * Files in and pictures out for the AI Business Builder.
 *
 * In: every image is kept as uploaded (private bucket) next to a JPEG copy the
 * model can read. A PDF becomes one JPEG per page.
 * Out: approving a picture makes a web-sized copy in the public bucket. The
 * original stays private and untouched.
 */

import { supabase } from './supabase';
import { compressImage } from './imageCompression';
import { addSource, approveItem, instagramHandle, removeSourceRow, undoItem, type BuilderItem, type BuilderSource, type Decision } from './businessBuilder';

const BUCKET = 'builder-materials';
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const PDF_PAGE_LIMIT = 10;
const READ_EDGE = 1600;
/** A page with this much real text is read as text, which costs no picture call. */
const PDF_TEXT_MIN = 200;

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

/** Add one file. Throws with a sentence the admin can act on. */
export async function addFile(sessionId: string, file: File): Promise<AddResult> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is over 25 MB.`);
  const base = `${sessionId}/${crypto.randomUUID()}`;

  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const { renderPdf } = await import('./studio/importPdf');
    const data = await file.arrayBuffer();
    const hash = await sha256(data.slice(0)); // pdf.js takes ownership of the buffer it is given
    const pdf = await renderPdf(data, PDF_PAGE_LIMIT).catch(() => { throw new Error(`${file.name} could not be opened. It may be locked or damaged.`); });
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
      : `${file.name} is not a picture or PDF. Use JPG, PNG, WEBP or PDF.`);
  }
  const jpg = await redraw(file, READ_EDGE, 'image/jpeg', 0.85).catch(() => { throw new Error(`${file.name} could not be opened. It may be damaged.`); });
  const hash = await sha256(await file.arrayBuffer());
  const original = await put(`${base}-original`, file);
  const read = await put(`${base}.jpg`, jpg.blob);
  const isNew = await register(sessionId, {
    kind: 'image', label: file.name, storage_path: original, read_path: read, sha256: hash, width: jpg.width, height: jpg.height,
  }, [original, read]);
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

/** Short-lived links to the private pictures, keyed by source id. */
export async function signedPictures(sources: BuilderSource[]): Promise<Record<string, string>> {
  const withFile = sources.filter((s) => s.read_path);
  if (!withFile.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(withFile.map((s) => s.read_path!), 3600);
  if (error) throw new Error(error.message);
  const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return Object.fromEntries(withFile.flatMap((s) => { const u = byPath.get(s.read_path!); return u ? [[s.id, u]] : []; }));
}

/** Approve an item, publishing its picture first when it has one. */
export async function publishItem(item: BuilderItem, businessId: string, sources: BuilderSource[]): Promise<Decision> {
  const srcId = item.value.image_source as string | null | undefined;
  if (!srcId) return approveItem(item.id, null);
  const src = sources.find((s) => s.id === srcId);
  if (!src?.storage_path) throw new Error('The picture for this item is no longer in the materials.');
  const { data, error } = await supabase.storage.from(BUCKET).download(src.storage_path);
  if (error || !data) throw new Error('The picture could not be opened. Try again.');

  // A logo keeps its transparency, so it is never turned into a JPEG.
  const web = item.kind === 'logo'
    ? (await redraw(data, 800, 'image/webp', 0.92)).blob
    : await compressImage(new File([data], src.label, { type: data.type }));
  const ext = ({ 'image/webp': 'webp', 'image/png': 'png' } as Record<string, string>)[web.type] ?? 'jpg';
  const path = `builder/${businessId}/${crypto.randomUUID()}.${ext}`;
  const bucket = supabase.storage.from('business-images');
  const up = await bucket.upload(path, web, { contentType: web.type, cacheControl: '31536000' });
  if (up.error) throw new Error(`The picture could not be published: ${up.error.message}`);
  try {
    const r = await approveItem(item.id, bucket.getPublicUrl(path).data.publicUrl);
    if (!r.ok) await bucket.remove([path]);
    return r;
  } catch (e) {
    await bucket.remove([path]);
    throw e;
  }
}

/** Undo an approval and take its public picture down. */
export async function unpublishItem(item: BuilderItem): Promise<Decision> {
  const r = await undoItem(item.id);
  const url = String(item.applied?.image_url ?? item.applied?.logo_url ?? '');
  const path = url.split('/business-images/')[1];
  if (r.ok && item.value.image_source && path?.startsWith('builder/')) await supabase.storage.from('business-images').remove([path]);
  return r;
}
