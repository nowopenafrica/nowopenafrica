/**
 * Many spotlights as MP4s, two ways:
 *   - "Download (zip)": any shape and length, packed into one zip.
 *   - "Render to Brand Social": the 9:16 15-second reel, checked by the
 *     quality gate (lib/spotlight/reelGate), uploaded to public storage and
 *     handed to Brand Social as a DRAFT by spotlight_reel_publish(). The
 *     hourly spotlight-autoschedule task captions and books those drafts.
 *     A refused spotlight goes back to needs_review with the reason.
 *
 * Rendered here, in this browser, one at a time: the same renderer as a single
 * export, with each business's own Instagram video and sound passed through
 * for the moment it is needed. A spotlight that fails is reported and skipped;
 * the rest still go through.
 */
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { zipSync } from 'fflate';
import { Download, Loader2, Send, X } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { downloadBlob, generateQr } from '../../../lib/studio';
import { fillMissingFacts, hasContact, profileUrlFor } from '../../../lib/spotlight/facts';
import { freshFacts } from '../../../lib/spotlight/research';
import { exportFileName, IMAGE_FORMATS, SPOTLIGHT_FORMATS, VIDEO_SECONDS, type ImageFormat, type VideoSeconds } from '../../../lib/spotlight/formats';
import { readyForExport } from '../../../lib/spotlight/instagramAssets';
import { listingBits, type QueueRow } from '../../../lib/spotlight/autopilot';
import { reelGate, stillMedia } from '../../../lib/spotlight/reelGate';
import { factText, type SpotlightProject } from '../../../lib/spotlight/types';
import { loadProject, saveProject, urlForMedia } from '../../../lib/spotlight/store';
import { capturePng, supportsMp4, toJpeg } from './exportRun';
import { renderSpotlightMp4 } from './mp4Render';
import { measureFitted } from './measureText';
import SpotlightCanvas from './SpotlightCanvas';
import { btnPrimary, btnQuiet, hint, input } from './ui';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** Wait until every picture inside a node has loaded (or failed), so the capture is complete. */
async function picturesLoaded(node: HTMLElement) {
  await Promise.all([...node.querySelectorAll('img')].map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))));
}

/** One slow or broken spotlight must not stall the whole run. */
function within<T>(ms: number, what: string, p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} took too long`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * A picture that is one flat colour (a black first frame of a video, a blank
 * upload). Read through a 32x32 canvas; a picture the browser will not let us
 * read is given the benefit of the doubt.
 */
function isBlankPicture(img: HTMLImageElement): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return false;
    g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    let sum = 0; let sq = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += l; sq += l * l; }
    const mean = sum / n;
    return Math.sqrt(Math.max(0, sq / n - mean * mean)) < 4;
  } catch {
    return false;
  }
}

/** html-to-image rejects with a DOM Event when a picture cannot be read, which has no message. */
function reasonOf(e: unknown): string {
  if (e instanceof Error) return e.message;
  const ev = e as Event | null;
  if (ev?.type) return `a picture could not be read (${(ev.target as HTMLImageElement | null)?.src?.slice(0, 80) ?? ev.type})`;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

/** The reel Brand Social gets: one shape, one length, one file per spotlight. */
export const REEL_FORMAT: ImageFormat = 'story';
export const REEL_SECONDS: VideoSeconds = 15;
export const reelPath = (projectId: string) => `brand/spotlight-reels/${projectId}.mp4`;
/** A whole spotlight (pictures, cover, encoding) gets this long before it counts as failed. */
const RENDER_LIMIT_MS = 4 * 60_000;

/** The 4:5 still that goes with each reel, as a JPEG (Instagram's API takes no PNG). */
export const STILL_FORMAT: ImageFormat = 'portrait';
export const stillPath = (projectId: string) => `brand/spotlight-stills/${projectId}.jpg`;
/** nowopen-spotlight-<slug>-portrait.jpg, the slug cut exactly as the reel's. */
export const stillFileName = (name: string) => exportFileName(name, 'mp4').replace(/-mp4\.mp4$/, '-portrait.jpg');

export type SpotlightAsset = 'reel' | 'still';
/** One file that became a Brand Social draft; the runner copies it to Drive. */
export interface MadeFile { asset: SpotlightAsset; name: string; url: string; code: string | null }
export interface ReelSummary { rendered: string[]; refused: string[]; failed: string[]; skipped: string[]; files?: MadeFile[] }

interface Stage { project: SpotlightProject; qr: string | null; profileUrl: string | null; claimed: boolean; format: ImageFormat; still: SpotlightProject | null }

type Mode = 'zip' | 'brand';

/**
 * Fetch contact details for a spotlight that has none, exactly as Studio does
 * when one is opened, and use them for this render. Drafts and spotlights
 * waiting for review also keep them (a save would send an approved one back
 * to draft, so approved spotlights only get them in the file).
 */
async function withFreshContacts(row: SpotlightProject, say: (s: string) => void): Promise<SpotlightProject> {
  if (hasContact(row.facts)) return row;
  say('fetching contact details…');
  const r = await freshFacts(row);
  if (!r.facts) return row;
  const merged = fillMissingFacts(row.facts, r.facts);
  if (!merged.filled.length) return row;
  if (row.status === 'draft' || row.status === 'needs_review') {
    const design = { ...row.design, contactsFetchedAt: new Date().toISOString() };
    const saved = await saveProject(row.id, row.version, { facts: merged.facts, design });
    if (saved.version !== null) return { ...row, facts: merged.facts, design, version: saved.version };
  }
  return { ...row, facts: merged.facts };
}

export default function BulkMp4({ rows, onDone, autoStart, needs }: {
  rows: QueueRow[];
  onDone?: (summary: ReelSummary) => void;
  /** Start "Render to Brand Social" as soon as rows arrive (the unattended runner). */
  autoStart?: boolean;
  /** Which files each spotlight still needs (from spotlight_reels_due); both when absent. */
  needs?: Record<string, SpotlightAsset[]>;
}) {
  const [format, setFormat] = useState<ImageFormat>('story');
  const [seconds, setSeconds] = useState<VideoSeconds>(15);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; frac: number } | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const cancel = useRef(false);
  const running = useRef(false);
  const coverRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const stillRef = useRef<HTMLDivElement>(null);

  const run = async (mode: Mode) => {
    if (!rows.length || running.current) return;
    if (!supportsMp4()) {
      toast.error('This browser cannot make MP4 files. Use Chrome or Edge.');
      onDone?.({ rendered: [], refused: [], failed: rows.map((r) => `${r.title} (this browser cannot make MP4 files)`), skipped: [] });
      return;
    }
    running.current = true;
    cancel.current = false;
    const fmt = mode === 'brand' ? REEL_FORMAT : format;
    const secs = mode === 'brand' ? REEL_SECONDS : seconds;
    const files: Record<string, [Uint8Array, { level: 0 }]> = {};
    const sum: ReelSummary = { rendered: [], refused: [], failed: [], skipped: [], files: [] };
    const photoOnly: string[] = [];
    const bits = await listingBits(rows.map((r) => r.businessId).filter((x): x is string => !!x));
    for (let i = 0; i < rows.length; i++) {
      if (cancel.current) { sum.skipped.push(...rows.slice(i).map((r) => `${r.title} (stopped)`)); break; }
      let name = rows[i].title;
      let project: SpotlightProject | null = null;
      setProgress({ done: i, total: rows.length, frac: 0 });
      try {
        // Queue rows carry no facts or copy; render from the whole spotlight.
        const loaded = await loadProject(rows[i].id);
        if (loaded.error || !loaded.project) throw new Error(`could not load it (${loaded.error?.message ?? 'not found'})`);
        const full = loaded.project;
        project = full;
        name = factText(full.facts, 'name') || full.title;
        if (mode === 'brand' && full.status !== 'approved') { sum.skipped.push(`${name} (${full.status}, not approved)`); continue; }
        const want: SpotlightAsset[] = mode === 'zip' ? ['reel'] : (needs?.[full.id] ?? ['reel', 'still']);
        const wantReel = want.includes('reel');
        const wantStill = want.includes('still');

        const work = async () => {
          if (full.businessId && !(full.businessId in bits)) Object.assign(bits, await listingBits([full.businessId]));
          const listing = full.businessId ? bits[full.businessId] ?? null : null;
          // Same as opening it in Studio: a spotlight with no phone, WhatsApp, email or hours gets them fetched first.
          const source = await withFreshContacts(full, (x) => setBusy(`${name}: ${x}`));
          setBusy(`${name}: getting their video and pictures…`);
          const { project: ready, live, alternates } = await readyForExport(source, listing?.logo_url ?? null);
          const profileUrl = profileUrlFor(listing);
          const qr = profileUrl ? await generateQr(profileUrl, { size: 640, dark: '#111827' }).catch(() => null) : null;
          const photos = wantStill ? stillMedia(ready.media) : null;
          setStage({ project: ready, qr, profileUrl, claimed: listing?.claim_status === 'claimed', format: fmt, still: photos ? { ...ready, media: photos } : null });
          await nextFrame();
          await document.fonts?.ready;
          await nextFrame();
          const cover = coverRef.current?.firstElementChild as HTMLElement | null;
          const end = endRef.current?.firstElementChild as HTMLElement | null;
          const page = pageRef.current?.firstElementChild as HTMLElement | null;
          const still = stillRef.current?.firstElementChild as HTMLElement | null;
          if (!cover || !end) throw new Error('the cover could not be drawn');
          if (wantStill && photos && !still) throw new Error('the portrait still could not be drawn');
          await Promise.all([cover, end, page, still].map((n) => (n ? picturesLoaded(n) : Promise.resolve())));

          if (mode === 'brand') {
            const gate = reelGate({
              project: ready,
              drawnText: [cover.innerText, page?.innerText ?? '', end.innerText, still?.innerText ?? ''],
              liveVideoCount: Object.keys(live).length + alternates.length,
            });
            if (!gate.ok) return { refused: gate.reasons.join('; ') } as const;
          }

          // The still first: it is quick, and it is not lost if the video fails.
          let jpeg: Blob | Error | null = null;
          if (wantStill && !photos) jpeg = new Error('no photo of the business for the still (only video)');
          else if (wantStill && still) {
            setBusy(`${name}: drawing the 4:5 still…`);
            const imgs = [...still.querySelectorAll('img')];
            // Big pictures only: the logo and QR code are small and may be flat.
            const big = imgs.filter((im) => im.getBoundingClientRect().width >= 300);
            const broken = still.querySelector('video') ? 'a video'
              : imgs.some((im) => !im.naturalWidth) ? 'a picture that did not load'
              : big.some(isBlankPicture) ? 'a blank picture (one flat colour, e.g. a black video frame)'
              : null;
            if (broken) jpeg = new Error(`the still would show ${broken}`);
            else jpeg = await within(60_000, 'drawing the still', capturePng(still, STILL_FORMAT)).then((png) => toJpeg(png)).catch((e) => new Error(reasonOf(e)));
          }
          if (!wantReel) return { blob: null, jpeg } as const;

          setBusy(`${name}: drawing the cover and end card…`);
          const cBlob = await within(60_000, 'drawing the cover', capturePng(cover, fmt));
          const eBlob = await within(60_000, 'drawing the end card', capturePng(end, fmt));
          const dBlob = page ? await within(60_000, 'drawing the details page', capturePng(page, fmt)).catch(() => null) : null;
          const headline = page ? measureFitted(page, 'headline', SPOTLIGHT_FORMATS[fmt]) : null;
          const blob = await renderSpotlightMp4({
            project: ready, format: fmt, seconds: secs, cover: cBlob, end: eBlob, details: dBlob, headline, liveSources: live, alternates,
            say: (x) => setBusy(x ? `${name}: ${x.charAt(0).toLowerCase()}${x.slice(1)}` : null),
            progress: (fr) => setProgress({ done: i, total: rows.length, frac: fr }),
            note: (n) => { if (/uses the photos/.test(n) && !photoOnly.includes(name)) photoOnly.push(name); },
          });
          return { blob, jpeg } as const;
        };

        const out = await within(RENDER_LIMIT_MS, 'the render', work());
        const file = exportFileName(name, 'mp4', undefined, `${fmt}-${secs}s`);

        if ('refused' in out) {
          await supabase.rpc('spotlight_reel_refuse', { p_project_id: full.id, p_version: full.version, p_kind: 'refused', p_reason: out.refused });
          sum.refused.push(`${name} (${out.refused})`);
          continue;
        }
        if (mode === 'zip') {
          if (!out.blob) continue;
          let f = file;
          for (let n = 2; files[f]; n++) f = f.replace(/(-\d+)?\.mp4$/, `-${n}.mp4`);
          files[f] = [new Uint8Array(await out.blob.arrayBuffer()), { level: 0 }];
          sum.rendered.push(name);
          continue;
        }

        /** Upload one file and make (or refresh) its Brand Social draft; a failure is recorded for that file only. */
        const deliver = async (asset: SpotlightAsset, blob: Blob | Error | null, path: string, fileName: string, type: string) => {
          try {
            if (blob instanceof Error) throw blob;
            if (!blob || blob.size < 10_000) throw new Error(`the ${asset} came out empty (${blob?.size ?? 0} bytes)`);
            setBusy(`${name}: uploading the ${asset}…`);
            const up = await supabase.storage.from('social-media').upload(path, blob, { contentType: type, upsert: true, cacheControl: '300' });
            if (up.error) throw new Error(`upload failed: ${up.error.message}`);
            const { data, error } = await supabase.rpc('spotlight_reel_publish', { p_project_id: full.id, p_version: full.version, p_bytes: blob.size, p_file_name: fileName, p_asset: asset });
            if (error) throw new Error(`Brand Social draft not made: ${error.message}`);
            const d = data as { code?: string; url?: string } | null;
            sum.rendered.push(`${name} ${asset} → ${d?.code ?? 'draft'}`);
            sum.files!.push({ asset, name: fileName, url: d?.url ?? '', code: d?.code ?? null });
          } catch (e) {
            const why = reasonOf(e) || 'failed';
            console.error(`Spotlight ${asset} failed for`, name, e);
            sum.failed.push(`${name} ${asset} (${why})`);
            if (alive.current) await supabase.rpc('spotlight_reel_refuse', { p_project_id: full.id, p_version: full.version, p_kind: 'failed', p_reason: why, p_asset: asset });
          }
        };
        if (wantStill) await deliver('still', out.jpeg, stillPath(full.id), stillFileName(name), 'image/jpeg');
        if (wantReel) await deliver('reel', out.blob, reelPath(full.id), file, 'video/mp4');
      } catch (e) {
        const why = reasonOf(e) || 'failed';
        console.error('Bulk MP4 failed for', name, e);
        sum.failed.push(`${name} (${why})`);
        if (mode === 'brand' && project && alive.current) {
          const p = project;
          const assets: SpotlightAsset[] = needs?.[p.id] ?? ['reel', 'still'];
          for (const asset of assets) await supabase.rpc('spotlight_reel_refuse', { p_project_id: p.id, p_version: p.version, p_kind: 'failed', p_reason: why, p_asset: asset });
        }
      } finally {
        setStage(null);
      }
    }
    setProgress(null);
    const count = mode === 'zip' ? Object.keys(files).length : sum.rendered.length;
    if (mode === 'zip' && count) {
      setBusy('Packing the zip…');
      const zip = zipSync(files);
      downloadBlob(new Blob([zip], { type: 'application/zip' }), `nowopen-spotlights-${fmt}-${secs}s-${new Date().toISOString().slice(0, 10)}.zip`);
    }
    setBusy(null);
    running.current = false;
    const did = mode === 'zip' ? 'downloaded' : 'sent to Brand Social as drafts';
    const pictures = photoOnly.length ? ` Pictures only (Instagram shared no video file): ${photoOnly.join(', ')}.` : '';
    const refused = sum.refused.length ? ` Sent back for review: ${sum.refused.join('; ')}.` : '';
    const msg = mode === 'zip'
      ? `${count} MP4${count === 1 ? '' : 's'} ${did}.${pictures}${refused}`
      : `${count} file${count === 1 ? '' : 's'} (reels and 4:5 stills) ${did}.${pictures}${refused}`;
    if (sum.failed.length) toast.error(`${msg} Not made: ${sum.failed.join('; ')}`, { duration: 12000 });
    else if (count || sum.refused.length) toast.success(msg, { duration: photoOnly.length || refused ? 10000 : 4000 });
    onDone?.(sum);
  };

  // Leaving the page (or switching admin tab) ends the run after the current
  // spotlight; whatever fails because the canvases are gone is not its fault.
  const alive = useRef(true);
  useEffect(() => { alive.current = true; cancel.current = false; return () => { alive.current = false; cancel.current = true; }; }, []);

  const started = useRef(false);
  useEffect(() => {
    if (autoStart && rows.length && !started.current) { started.current = true; void run('brand'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, rows]);

  const total = progress ? ((progress.done + progress.frac) / progress.total) : 0;
  const n = rows.length || '';
  const s = rows.length === 1 ? '' : 's';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className={`${input} w-auto`} value={format} onChange={(e) => setFormat(e.target.value as ImageFormat)} disabled={!!busy} aria-label="MP4 shape">
        {IMAGE_FORMATS.map((f) => <option key={f} value={f}>{SPOTLIGHT_FORMATS[f].label}</option>)}
      </select>
      <select className={`${input} w-auto`} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) as VideoSeconds)} disabled={!!busy} aria-label="MP4 length">
        {VIDEO_SECONDS.map((x) => <option key={x} value={x}>{x} seconds</option>)}
      </select>
      <button type="button" className={btnPrimary} disabled={!rows.length || !!busy} onClick={() => void run('zip')}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download {n} MP4{s} (zip)
      </button>
      <button type="button" className={btnQuiet} disabled={!rows.length || !!busy} onClick={() => void run('brand')}
        title="A 9:16 15-second reel and a 4:5 still each. Checked for placeholders and garbled contacts, then added to Brand Social as drafts.">
        <Send className="w-4 h-4" /> Render {n} spotlight set{s} to Brand Social
      </button>
      {busy && <button type="button" className={btnQuiet} onClick={() => { cancel.current = true; }}><X className="w-4 h-4" /> Stop after this one</button>}
      {busy && (
        <div className="w-full">
          <p className={hint}>{progress ? `${progress.done + 1} of ${progress.total} · ` : ''}{busy}</p>
          <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 mt-1 overflow-hidden"><div className="h-full bg-blue-600 transition-all" style={{ width: `${Math.round(total * 100)}%` }} /></div>
        </div>
      )}
      {stage && (
        <div aria-hidden style={{ position: 'fixed', left: -30000, top: 0, pointerEvents: 'none' }}>
          <div ref={coverRef}><SpotlightCanvas project={stage.project} format={stage.format} variant="motion-cover" qr={stage.qr} profileUrl={stage.profileUrl} claimed={stage.claimed} urlFor={urlForMedia} /></div>
          <div ref={endRef}><SpotlightCanvas project={stage.project} format={stage.format} variant="end-card" qr={stage.qr} profileUrl={stage.profileUrl} claimed={stage.claimed} urlFor={urlForMedia} /></div>
          <div ref={pageRef}><SpotlightCanvas project={stage.project} format={stage.format} qr={stage.qr} profileUrl={stage.profileUrl} claimed={stage.claimed} urlFor={urlForMedia} /></div>
          {stage.still && <div ref={stillRef}><SpotlightCanvas project={stage.still} format={STILL_FORMAT} qr={stage.qr} profileUrl={stage.profileUrl} claimed={stage.claimed} urlFor={urlForMedia} /></div>}
        </div>
      )}
    </div>
  );
}
