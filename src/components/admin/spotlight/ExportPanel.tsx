/**
 * Every output of a spotlight: four PNG sizes, the two-page PDF, and an MP4
 * in any of the four shapes at 10, 15 or 30 seconds.
 *
 * Downloads work at any stage so drafts can be shared for comment. Once the
 * spotlight is approved, each export is also stored and logged, and the
 * status moves to Exported.
 */
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FileText, Film, Image as ImageIcon, Loader2, Package } from 'lucide-react';
import { downloadBlob } from '../../../lib/studio';
import { supabase } from '../../../lib/supabase';
import type { LiveSource } from '../../../lib/spotlight/liveInstagram';
import { checkExport, exportVideo } from '../../../lib/studio/videoExport';
import {
  exportFileName, IMAGE_FORMATS, SPOTLIGHT_FORMATS, VIDEO_SECONDS, type ExportKind, type ImageFormat, type VideoSeconds,
} from '../../../lib/spotlight/formats';
import { logEvent, publicUrl, recordExport, uploadSpotlightFile } from '../../../lib/spotlight/store';
import { factText, type SpotlightProject } from '../../../lib/spotlight/types';
import { spotlightToVideo } from '../../../lib/spotlight/video';
import { capturePng, pdfFromPages, supportsMp4 } from './exportRun';
import SpotlightCanvas from './SpotlightCanvas';
import VideoFileButton from './VideoFileButton';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { btnPrimary, btnQuiet, card, hint, input, label, panelTitle } from './ui';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** publicMode: the public /spotlight page (files download to the device — nothing is stored or attached). */
export default function ExportPanel({ ctx, publicMode = false }: { ctx: WorkspaceContext; publicMode?: boolean }) {
  const { project: p, update, nodeFor, qr, profileUrl, claimed, urlFor } = ctx;
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [seconds, setSeconds] = useState<VideoSeconds>(15);
  const [vFormat, setVFormat] = useState<ImageFormat>('story');
  const [stills, setStills] = useState<ImageFormat | null>(null);
  const [videoConsent, setVideoConsent] = useState(false);
  const embedVideo = p.media.find((m) => m.kind === 'video' && m.embed);
  const hasVideoFile = p.media.some((m) => m.kind === 'video' && !m.embed && m.storagePath);
  // Instagram's own file goes in automatically when Instagram shares it; otherwise the business's file is needed.
  const needsVideoFile = !publicMode && !!embedVideo && !hasVideoFile && ctx.liveSources?.[embedVideo.id]?.kind !== 'video';
  const platformName = ({ instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', vimeo: 'Vimeo', facebook: 'Facebook' } as Record<string, string>)[embedVideo?.embed?.platform ?? ''] ?? 'linked';
  const stillNodes = useRef<Record<string, HTMLElement | null>>({});
  const name = factText(p.facts, 'name') || p.title;
  const approved = p.status === 'approved' || p.status === 'exported' || p.status === 'sent';

  const keep = async (kind: ExportKind, blob: Blob, filename: string) => {
    downloadBlob(blob, filename);
    if (publicMode || !approved) return;
    const up = await uploadSpotlightFile(p.id, blob, filename, blob.type);
    if (up.error || !up.path) { toast.error(`Downloaded, but not stored: ${up.error?.message ?? 'upload failed'}`); return; }
    const rec = await recordExport(p.id, kind, up.path, blob.size);
    if (rec.error) toast.error(`Stored, but not logged: ${rec.error.message}`);
    const ev = await logEvent(p.id, 'exported', { format: kind, path: up.path, bytes: blob.size });
    if (ev.error) toast.error(`Activity log: ${ev.error.message}`);
    if (p.status === 'approved') update({ status: 'exported' }, { silent: true });
  };

  const exportImage = async (f: ImageFormat) => {
    const node = nodeFor(f);
    if (!node) throw new Error('The layout is not ready yet.');
    const blob = await capturePng(node, f);
    await keep(f, blob, exportFileName(name, f));
  };

  const exportPdf = async () => {
    const a = nodeFor('pdf', 0); const b = nodeFor('pdf', 1);
    if (!a || !b) throw new Error('The PDF pages are not ready yet.');
    const pages = [await capturePng(a, 'pdf'), await capturePng(b, 'pdf')];
    await keep('pdf', await pdfFromPages(pages), exportFileName(name, 'pdf'));
  };

  const exportMp4 = async (f: ImageFormat, s: VideoSeconds) => {
    if (!supportsMp4()) throw new Error('This browser cannot make MP4 files. Use Chrome or Edge.');
    const local: Record<string, string> = {};
    const held: Record<string, Blob> = {};
    const src = await withInstagramVideo(p, ctx.liveSources, local, held, setBusy);
    setStills(f);
    await nextFrame();
    await document.fonts?.ready;
    await nextFrame();
    const cover = stillNodes.current[`${f}-cover`]; const end = stillNodes.current[`${f}-end`];
    if (!cover || !end) { setStills(null); throw new Error('The video stills could not be drawn.'); }
    setBusy('Drawing the cover and end card…');
    const [cBlob, eBlob] = [await capturePng(cover, f), await capturePng(end, f)];
    setStills(null);
    // Public page: the cover and end card stay on this device (loaded as images from blob: URLs, never fetched).
    let stillPaths: { cover: string; end: string };
    if (publicMode) {
      stillPaths = { cover: `local:cover-${f}`, end: `local:end-${f}` };
      local[stillPaths.cover] = URL.createObjectURL(cBlob);
      local[stillPaths.end] = URL.createObjectURL(eBlob);
    } else {
      const [cUp, eUp] = await Promise.all([
        uploadSpotlightFile(p.id, cBlob, `motion-${f}-cover.png`, 'image/png'),
        uploadSpotlightFile(p.id, eBlob, `motion-${f}-end.png`, 'image/png'),
      ]);
      if (!cUp.path || !eUp.path) throw new Error(cUp.error?.message ?? eUp.error?.message ?? 'The stills could not be stored.');
      stillPaths = { cover: cUp.path, end: eUp.path };
    }
    const doc = spotlightToVideo(src, f, s, stillPaths);
    const opts = { format: 'mp4' as const, shortSide: 0, fps: 30, quality: 'standard' as const, includeAudio: doc.tracks.some((t) => t.clips.some((c) => c.type === 'media' && doc.assets[c.assetId]?.kind === 'video')) };
    const problems = checkExport(doc, opts, { webCodecs: supportsMp4(), mediaRecorder: typeof MediaRecorder !== 'undefined' });
    if (problems.blocking.length) throw new Error(problems.blocking.join(' '));
    for (const w of problems.warnings) toast(w, { icon: 'ℹ️' });
    setBusy(`Rendering the ${s}-second ${SPOTLIGHT_FORMATS[f].label.toLowerCase()} video…`);
    const out = await exportVideo(doc, opts, { urlFor: (path) => local[path] ?? publicUrl(path), blobFor: (path) => held[path], onProgress: (fr) => setProgress(fr) })
      .finally(() => { for (const u of Object.values(local)) URL.revokeObjectURL(u); });
    for (const n of out.notes) toast(n, { icon: 'ℹ️' });
    await keep('mp4', out.blob, exportFileName(`${name}-${f}-${s}s`, 'mp4'));
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    const ok = await ctx.flushSave();
    if (!ok) toast('Saving first did not finish; exporting what is on screen.', { icon: '⚠️' });
    setBusy(label); setProgress(null);
    try { await fn(); toast.success('Done.'); } catch (e) { toast.error((e as Error).message || 'The export failed.'); }
    finally { setBusy(null); setProgress(null); setStills(null); }
  };

  const all = () => run('Exporting every format…', async () => {
    for (const f of IMAGE_FORMATS) { setBusy(`Exporting ${SPOTLIGHT_FORMATS[f].label.toLowerCase()}…`); await exportImage(f); }
    setBusy('Exporting the PDF…'); await exportPdf();
    if (supportsMp4()) await exportMp4(vFormat, seconds);
    else toast('MP4 skipped: this browser cannot make MP4 files. Use Chrome or Edge.', { icon: '⚠️' });
  });

  return (
    <div className="space-y-3">
      <div className={card}>
        <h3 className={panelTitle}>Export</h3>
        <p className={`${hint} mt-1`}>
          {publicMode ? 'Your files download straight to this device.' : approved ? 'Approved: each export is also stored with this spotlight.' : 'Not approved yet: files download for review but are not stored.'}
        </p>
        <button type="button" className={`${btnPrimary} w-full mt-3`} onClick={() => void all()} disabled={!!busy}>
          <Package className="w-4 h-4" /> All formats
        </button>
        {busy && (
          <div className="mt-3">
            <p className={`${hint} flex items-center gap-1.5`}><Loader2 className="w-3.5 h-3.5 animate-spin" /> {busy}</p>
            {progress !== null && <div className="h-1.5 mt-2 rounded bg-gray-200 dark:bg-gray-700 overflow-hidden"><div className="h-full bg-blue-600 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
          </div>
        )}
      </div>

      <div className={card}>
        <h4 className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300 mb-2">Images</h4>
        <div className="grid grid-cols-2 gap-2">
          {IMAGE_FORMATS.map((f) => (
            <button key={f} type="button" className={btnQuiet} disabled={!!busy} onClick={() => void run(`Exporting ${f}…`, () => exportImage(f))}>
              <ImageIcon className="w-4 h-4" /> {SPOTLIGHT_FORMATS[f].label}
            </button>
          ))}
        </div>
        <button type="button" className={`${btnQuiet} w-full mt-2`} disabled={!!busy} onClick={() => void run('Exporting the PDF…', exportPdf)}>
          <FileText className="w-4 h-4" /> PDF, two A4 pages
        </button>
        <p className={`${hint} mt-2`}>PNG at the exact pixel size. The PDF is a 300 dpi image PDF (text is not selectable).</p>
      </div>

      <div className={card}>
        <h4 className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300 mb-2">Video</h4>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={label} htmlFor="sp-vf">Shape</label>
            <select id="sp-vf" className={input} value={vFormat} onChange={(e) => setVFormat(e.target.value as ImageFormat)}>
              {IMAGE_FORMATS.map((f) => <option key={f} value={f}>{SPOTLIGHT_FORMATS[f].label}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="sp-vs">Length</label>
            <select id="sp-vs" className={input} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) as VideoSeconds)}>
              {VIDEO_SECONDS.map((s) => <option key={s} value={s}>{s} seconds</option>)}
            </select>
          </div>
        </div>
        <button type="button" className={`${btnQuiet} w-full mt-2`} disabled={!!busy} onClick={() => void run('Preparing the video…', () => exportMp4(vFormat, seconds))}>
          <Film className="w-4 h-4" /> Make MP4
        </button>
        <p className={`${hint} mt-2`}>
          Cover with the headline animated in, then the business’s own video or photos with what they offer, then the contact card and QR code.
          {!supportsMp4() && ' This browser cannot make MP4 files: use Chrome or Edge.'}
        </p>
        {needsVideoFile && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-900/20 p-3">
            <p className="text-xs font-semibold text-amber-900 dark:text-amber-100">Add the video file for the MP4</p>
            <p className="text-xs text-amber-900/80 dark:text-amber-100/80 mt-0.5">
              The {platformName} video plays in the preview but cannot go into the MP4. Upload the video file the business sends (or downloads from their own account) and it goes in with its sound.
            </p>
            <label className="flex items-start gap-2 mt-2 text-xs text-gray-800 dark:text-gray-100">
              <input type="checkbox" className="mt-0.5 w-4 h-4" checked={videoConsent} onChange={(e) => setVideoConsent(e.target.checked)} />
              <span>This is the business’s own video, and they agreed to NowOpen using it.</span>
            </label>
            <div className="mt-2"><VideoFileButton ctx={ctx} consent={videoConsent} className={btnPrimary} /></div>
          </div>
        )}
      </div>

      {stills && (
        <div aria-hidden style={{ position: 'fixed', left: -60000, top: 0, pointerEvents: 'none' }}>
          <div ref={(el) => { stillNodes.current[`${stills}-cover`] = el?.firstElementChild as HTMLElement | null; }}>
            <SpotlightCanvas project={p} format={stills} variant="motion-cover" qr={qr} profileUrl={profileUrl} claimed={claimed} urlFor={urlFor} />
          </div>
          <div ref={(el) => { stillNodes.current[`${stills}-end`] = el?.firstElementChild as HTMLElement | null; }}>
            <SpotlightCanvas project={p} format={stills} variant="end-card" qr={qr} profileUrl={profileUrl} claimed={claimed} urlFor={urlFor} />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The Instagram video shown in the preview, put into the MP4 with its sound.
 *
 * The browser may not read Instagram's files itself, so the spotlight-public
 * function passes the post's own file through (nothing is stored). It lives in
 * memory for this one export. When Instagram does not share a post's file
 * (it withholds some Reels), the MP4 falls back to the photos and says so.
 */
async function withInstagramVideo(
  p: SpotlightProject, live: Record<string, LiveSource> | undefined,
  local: Record<string, string>, held: Record<string, Blob>, say: (s: string | null) => void,
): Promise<SpotlightProject> {
  if (p.media.some((m) => m.kind === 'video' && !m.embed && m.storagePath)) return p; // their own file leads
  const embed = p.media.find((m) => m.kind === 'video' && m.embed);
  if (!embed) return p;
  const withoutEmbeds = { ...p, media: p.media.filter((m) => !(m.kind === 'video' && m.embed)) };
  const source = live?.[embed.id];
  if (!source || source.kind !== 'video' || !source.src) {
    toast('Instagram does not share this post’s video file, so the MP4 uses the photos. Upload the video file to include it.', { icon: 'ℹ️' });
    return withoutEmbeds;
  }
  say('Fetching the video from Instagram…');
  const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'video', url: source.src } });
  if (error || !(data instanceof Blob) || data.size < 1000) {
    toast(`The video could not be added (${error?.message ?? 'no file'}), so the MP4 uses the photos.`, { icon: 'ℹ️' });
    return withoutEmbeds;
  }
  const blob = data.type ? data : new Blob([data], { type: 'video/mp4' });
  const path = `local:video-${embed.id}`;
  local[path] = URL.createObjectURL(blob);
  held[path] = blob;
  const dims = await new Promise<{ w: number; h: number; ms: number } | null>((res) => {
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => res({ w: v.videoWidth, h: v.videoHeight, ms: Math.round((v.duration || 0) * 1000) });
    v.onerror = () => res(null);
    v.src = local[path];
  });
  if (!dims) { toast('The video file from Instagram could not be read, so the MP4 uses the photos.', { icon: 'ℹ️' }); return withoutEmbeds; }
  return {
    ...p,
    media: p.media.map((m) => (m.id === embed.id
      ? { ...m, embed: null, url: null, storagePath: path, width: dims.w || m.width, height: dims.h || m.height, durationMs: dims.ms || m.durationMs }
      : m)),
  };
}

