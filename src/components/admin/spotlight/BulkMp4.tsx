/**
 * Download many spotlights as one zip of MP4s.
 *
 * Rendered here, in this browser, one at a time: the same renderer as a single
 * export, with each business's own Instagram video and sound passed through
 * for the moment it is needed (nothing is stored). A spotlight that fails is
 * reported and skipped; the rest still arrive.
 */
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { zipSync } from 'fflate';
import { Download, Loader2, X } from 'lucide-react';
import { downloadBlob, generateQr } from '../../../lib/studio';
import { fillMissingFacts, hasContact, profileUrlFor } from '../../../lib/spotlight/facts';
import { freshFacts } from '../../../lib/spotlight/research';
import { exportFileName, IMAGE_FORMATS, SPOTLIGHT_FORMATS, VIDEO_SECONDS, type ImageFormat, type VideoSeconds } from '../../../lib/spotlight/formats';
import { readyForExport } from '../../../lib/spotlight/instagramAssets';
import { listingBits, type QueueRow } from '../../../lib/spotlight/autopilot';
import { factText, type SpotlightProject } from '../../../lib/spotlight/types';
import { saveProject, urlForMedia } from '../../../lib/spotlight/store';
import { capturePng, supportsMp4 } from './exportRun';
import { renderSpotlightMp4 } from './mp4Render';
import { measureFitted } from './measureText';
import SpotlightCanvas from './SpotlightCanvas';
import { btnPrimary, btnQuiet, hint, input } from './ui';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** Wait until every picture inside a node has loaded (or failed), so the capture is complete. */
async function picturesLoaded(node: HTMLElement) {
  await Promise.all([...node.querySelectorAll('img')].map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))));
}

/** One slow or broken spotlight must not stall the whole zip. */
function within<T>(ms: number, what: string, p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} took too long`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

interface Stage { project: SpotlightProject; qr: string | null; profileUrl: string | null; claimed: boolean }

/**
 * Fetch contact details for a spotlight that has none, exactly as Studio does
 * when one is opened, and use them for this download. Drafts and spotlights
 * waiting for review also keep them (a save would send an approved one back
 * to draft, so approved spotlights only get them in the file).
 */
async function withFreshContacts(row: QueueRow, say: (s: string) => void): Promise<QueueRow> {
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

export default function BulkMp4({ rows, onDone }: { rows: QueueRow[]; onDone?: () => void }) {
  const [format, setFormat] = useState<ImageFormat>('story');
  const [seconds, setSeconds] = useState<VideoSeconds>(15);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; frac: number } | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const cancel = useRef(false);
  const coverRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const run = async () => {
    if (!rows.length || busy) return;
    if (!supportsMp4()) { toast.error('This browser cannot make MP4 files. Use Chrome or Edge.'); return; }
    cancel.current = false;
    const files: Record<string, [Uint8Array, { level: 0 }]> = {};
    const failed: string[] = [];
    const photoOnly: string[] = [];
    const bits = await listingBits(rows.map((r) => r.businessId).filter((x): x is string => !!x));
    for (let i = 0; i < rows.length; i++) {
      if (cancel.current) break;
      const row = rows[i];
      const name = factText(row.facts, 'name') || row.title;
      setProgress({ done: i, total: rows.length, frac: 0 });
      try {
        const listing = row.businessId ? bits[row.businessId] ?? null : null;
        // Same as opening it in Studio: a spotlight with no phone, WhatsApp, email or hours gets them fetched first.
        const source = await withFreshContacts(row, (s) => setBusy(`${name}: ${s}`));
        setBusy(`${name}: getting their video and pictures…`);
        const { project, live, alternates } = await readyForExport(source, listing?.logo_url ?? null);
        const profileUrl = profileUrlFor(listing);
        const qr = profileUrl ? await generateQr(profileUrl, { size: 640, dark: '#111827' }).catch(() => null) : null;
        setStage({ project, qr, profileUrl, claimed: listing?.claim_status === 'claimed' });
        await nextFrame();
        await document.fonts?.ready;
        await nextFrame();
        const cover = coverRef.current?.firstElementChild as HTMLElement | null;
        const end = endRef.current?.firstElementChild as HTMLElement | null;
        const page = pageRef.current?.firstElementChild as HTMLElement | null;
        if (!cover || !end) throw new Error('the cover could not be drawn');
        await Promise.all([picturesLoaded(cover), picturesLoaded(end), page ? picturesLoaded(page) : Promise.resolve()]);
        setBusy(`${name}: drawing the cover and end card…`);
        const cBlob = await within(60_000, 'drawing the cover', capturePng(cover, format));
        const eBlob = await within(60_000, 'drawing the end card', capturePng(end, format));
        const dBlob = page ? await within(60_000, 'drawing the details page', capturePng(page, format)).catch(() => null) : null;
        const headline = page ? measureFitted(page, 'headline', SPOTLIGHT_FORMATS[format]) : null;
        const blob = await renderSpotlightMp4({
          project, format, seconds, cover: cBlob, end: eBlob, details: dBlob, headline, liveSources: live, alternates,
          say: (s) => setBusy(s ? `${name}: ${s.charAt(0).toLowerCase()}${s.slice(1)}` : null),
          progress: (fr) => setProgress({ done: i, total: rows.length, frac: fr }),
          note: (n) => { if (/uses the photos/.test(n) && !photoOnly.includes(name)) photoOnly.push(name); },
        });
        let file = exportFileName(name, 'mp4', undefined, `${format}-${seconds}s`);
        for (let n = 2; files[file]; n++) file = file.replace(/(-\d+)?\.mp4$/, `-${n}.mp4`);
        files[file] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
      } catch (e) {
        // html-to-image rejects with a DOM Event when a picture cannot be read, which has no message.
        const why = e instanceof Error ? e.message
          : (e as Event)?.type ? `a picture could not be read (${((e as Event).target as HTMLImageElement | null)?.src?.slice(0, 80) ?? (e as Event).type})`
          : String(e);
        console.error('Bulk MP4 failed for', name, e);
        failed.push(`${name} (${why || 'failed'})`);
      } finally {
        setStage(null);
      }
    }
    setProgress(null);
    const count = Object.keys(files).length;
    if (count) {
      setBusy('Packing the zip…');
      const zip = zipSync(files);
      downloadBlob(new Blob([zip], { type: 'application/zip' }), `nowopen-spotlights-${format}-${seconds}s-${new Date().toISOString().slice(0, 10)}.zip`);
    }
    setBusy(null);
    const pictures = photoOnly.length ? ` Pictures only (Instagram shared no video file): ${photoOnly.join(', ')}.` : '';
    if (failed.length) toast.error(`${count} MP4${count === 1 ? '' : 's'} downloaded.${pictures} Not made: ${failed.join('; ')}`, { duration: 12000 });
    else if (count) toast.success(`${count} MP4${count === 1 ? '' : 's'} downloaded.${pictures}`, { duration: photoOnly.length ? 10000 : 4000 });
    onDone?.();
  };

  const total = progress ? ((progress.done + progress.frac) / progress.total) : 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className={`${input} w-auto`} value={format} onChange={(e) => setFormat(e.target.value as ImageFormat)} disabled={!!busy} aria-label="MP4 shape">
        {IMAGE_FORMATS.map((f) => <option key={f} value={f}>{SPOTLIGHT_FORMATS[f].label}</option>)}
      </select>
      <select className={`${input} w-auto`} value={seconds} onChange={(e) => setSeconds(Number(e.target.value) as VideoSeconds)} disabled={!!busy} aria-label="MP4 length">
        {VIDEO_SECONDS.map((s) => <option key={s} value={s}>{s} seconds</option>)}
      </select>
      <button type="button" className={btnPrimary} disabled={!rows.length || !!busy} onClick={() => void run()}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download {rows.length || ''} MP4{rows.length === 1 ? '' : 's'} (zip)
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
          <div ref={coverRef}><SpotlightCanvas project={stage.project} format={format} variant="motion-cover" qr={stage.qr} profileUrl={stage.profileUrl} claimed={stage.claimed} urlFor={urlForMedia} /></div>
          <div ref={endRef}><SpotlightCanvas project={stage.project} format={format} variant="end-card" qr={stage.qr} profileUrl={stage.profileUrl} claimed={stage.claimed} urlFor={urlForMedia} /></div>
          <div ref={pageRef}><SpotlightCanvas project={stage.project} format={format} qr={stage.qr} profileUrl={stage.profileUrl} claimed={stage.claimed} urlFor={urlForMedia} /></div>
        </div>
      )}
    </div>
  );
}
