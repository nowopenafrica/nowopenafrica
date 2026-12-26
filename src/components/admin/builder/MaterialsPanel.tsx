import { useRef, useState } from 'react';
import MediaPicker from './MediaPicker';
import MediaThumb from './MediaThumb';
import { FileSpreadsheet, FileText, Film, Globe, Images, Instagram, Loader2, RotateCcw, StickyNote, Trash2, Upload } from 'lucide-react';

import { Pill, ui } from '../../promote/admin/PlacementDraftForm';
import { addFile, addFromLink, addLink, addNote, removeSource, type Place } from '../../../lib/builderMaterials';
import { embedLink, isPictureLink, isVideoLink, OPENS_A_PAGE } from '../../../../supabase/functions/_shared/builderMedia';
import { nameAcrossFile } from '../../../../supabase/functions/_shared/businessBuilder';
import { KIND_LABEL, keepPicture, repeatsOf, retrySource, setSupplied, type BuilderItem, type BuilderSession, type BuilderSource, type ItemKind } from '../../../lib/businessBuilder';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const STATUS = {
  waiting: { tone: 'gray', words: 'Not read yet' }, read: { tone: 'green', words: 'Read' }, failed: { tone: 'red', words: 'Not read' },
} as const;

/** Everything the draft is made from: add, see what happened to it, remove. */
export default function MaterialsPanel({ session, sources, items, pictures, reading, onChanged, owner, onPage = [] }: {
  session: BuilderSession;
  sources: BuilderSource[];
  items: BuilderItem[];
  pictures: Record<string, string>;
  reading: boolean;
  onChanged: () => Promise<void>;
  owner?: boolean;
  /** What the page's gallery already shows. */
  onPage?: string[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState('');
  const [direct, setDirect] = useState('');
  const [place, setPlace] = useState<Place>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [otherPage, setOtherPage] = useState<{ url: string; place: Place } | null>(null);
  const picked = sources.find((s) => s.id === picking);
  const pickFrom = picked ?? (otherPage ? { kind: 'page', url: otherPage.url, label: otherPage.url.replace(/^https?:\/\/(www\.)?/i, '') } : undefined);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [over, setOver] = useState(false);

  const repeats = repeatsOf(sources, items);

  const run = async (label: string, work: () => Promise<string[]>) => {
    setBusy(label);
    let said: string[];
    try { said = await work(); } catch (e) { said = [errText(e)]; }
    setMessages(said);
    await onChanged();
    setBusy(null);
  };

  const files = (list: File[]) => run('Uploading…', async () => {
    const said: string[] = [];
    for (const [n, f] of list.entries()) {
      setBusy(`Uploading ${n + 1} of ${list.length}…`);
      try {
        const r = await addFile(session.id, f);
        if (r.note) said.push(r.note);
        if (!r.added && r.duplicates) said.push(`${f.name} is already here.`);
      } catch (e) { said.push(errText(e)); }
    }
    return said;
  });

  const one = (url: string, where: Place) => run('Fetching…', async () => {
    let said: string | null;
    try { said = await addFromLink(session.id, { url, place: where }); } catch (e) {
      if (!(e instanceof Error) || !e.message.startsWith(OPENS_A_PAGE)) throw e;
      setOtherPage({ url: url.trim(), place: where }); // a shop, a portfolio, an article: choose from what is on it
      setDirect('');
      return [];
    }
    setLink(''); setDirect('');
    return [said ?? (where || embedLink(url) || isVideoLink(url) ? 'Added to the draft.' : 'Added. Press Read materials and the AI will sort it.')];
  });

  return (
    <section className={ui.card} aria-label="Materials">
      <h2 className="font-coolvetica text-lg text-gray-900 dark:text-white">Materials</h2>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) void files([...e.dataTransfer.files]); }}
        className={`mt-3 rounded-lg border border-dashed p-3 text-center ${over ? 'border-green-700 bg-green-50 dark:bg-green-900/20' : 'border-gray-300 dark:border-gray-600'}`}
      >
        <input
          ref={input} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,application/pdf,.docx,.xlsx,.pptx,.csv" aria-label="Choose files"
          onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; if (l.length) void files(l); }}
        />
        <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {busy ?? 'Add files'}
        </button>
        <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">Pictures, PDF, Word, Excel, PowerPoint or CSV. Up to 25 MB each. Hidden sheets and columns are never read.</p>
      </div>

      <form className="mt-3 flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (!link.trim()) return;
        if (embedLink(link) || isPictureLink(link) || isVideoLink(link)) { void one(link, null); return; }
        void run('Adding…', async () => {
          const id = await addLink(session.id, link);
          setLink('');
          if (!id) return ['That link is already here. Use its “Get photos and videos” button below.'];
          setPicking(id);
          return [];
        });
      }}>
        <input className={`${ui.field} min-h-[44px]`} aria-label="Website or Instagram link" placeholder="Website or Instagram link" value={link} onChange={(e) => setLink(e.target.value)} />
        <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy || !link.trim()}>Add</button>
      </form>
      <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">We read the words, and you choose which photos and videos to take. Instagram works for business and creator accounts. For Facebook and TikTok pages, upload screenshots.</p>

      <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); if (direct.trim()) void one(direct, place); }}>
        <input className={`${ui.field} min-h-[44px]`} aria-label="Any other link" placeholder="Any other link: photo, video or page" value={direct} onChange={(e) => setDirect(e.target.value)} />
        <div className="flex gap-2">
          <select className={`${ui.field} min-h-[44px]`} aria-label="Where the photo or video goes" value={place ?? ''} onChange={(e) => setPlace((e.target.value || null) as Place)}>
            <option value="">Let the AI sort it</option>
            {(['logo', 'cover', 'gallery', 'project', 'product', 'service'] as ItemKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
          <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy || !direct.trim()}>Add</button>
        </div>
      </form>
      <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">For photos and videos only. A picture or MP4, a Google Drive or Dropbox share link, a YouTube, Vimeo, TikTok, Instagram or Facebook video, or a page such as an online shop or portfolio, where you choose what to take.</p>

      <form className="mt-3 space-y-2" onSubmit={(e) => {
        e.preventDefault();
        if (note.trim()) void run('Adding…', async () => { const added = await addNote(session.id, note); setNote(''); return added ? [] : ['That note is already here.']; });
      }}>
        <textarea className={ui.field} rows={3} aria-label="Notes" placeholder={owner ? 'Type it yourself: prices, opening hours, what is new' : 'Notes, a WhatsApp message, anything you know'} value={note} maxLength={20000} onChange={(e) => setNote(e.target.value)} />
        <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy || !note.trim()}>Add note</button>
      </form>

      {messages.length > 0 && (
        <ul role="status" className="mt-3 space-y-1 text-sm text-amber-800 dark:text-amber-300">{messages.map((m, i) => <li key={i}>{m}</li>)}</ul>
      )}

      <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-800">
        {nameAcrossFile(sources).map((s) => {
          const twin = repeats.get(s.id);
          const Icon = s.kind === 'website' ? Globe : s.kind === 'instagram' ? Instagram : s.kind === 'note' ? StickyNote : s.kind === 'video' || s.kind === 'embed' ? Film : /\.(xlsx|csv)/i.test(s.label) ? FileSpreadsheet : FileText;
          return (
            <li key={s.id} id={`source-${s.id}`} className="flex gap-3 py-3">
              {pictures[s.id]
                ? <MediaThumb src={pictures[s.id]} alt="" small className="h-12 w-12 shrink-0 rounded object-cover" />
                : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-gray-100 text-gray-500 dark:bg-gray-800"><Icon size={18} /></span>}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-gray-900 dark:text-white" title={s.label}>{s.label}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {s.kind === 'video' || s.kind === 'embed' ? <Pill tone="gray">{s.kind === 'video' ? 'Video' : 'Linked post'}</Pill> : <Pill tone={STATUS[s.status].tone}>{STATUS[s.status].words}</Pill>}
                  {s.reading?.namesBusiness === false && <Pill tone="amber">Does not name this business</Pill>}
                </div>
                {(s.kind === 'website' || s.kind === 'instagram') && (
                  <button className={`${ui.btn} mt-2 min-h-[44px]`} disabled={!!busy} aria-label={`Get photos and videos from ${s.label}`} onClick={() => setPicking(s.id)}><Images size={15} /> Get photos and videos</button>
                )}
                {twin && <p className="mt-1 text-xs text-gray-700 dark:text-gray-300">Same picture as {sources.find((x) => x.id === twin)?.label ?? 'another'}, so only one is used.</p>}
                {(twin || s.keep_both) && (
                  <button className="min-h-[44px] text-xs font-semibold text-gray-800 underline disabled:opacity-40 dark:text-gray-200" disabled={!!busy || reading}
                    onClick={() => void run('Saving…', async () => { await keepPicture(s.id, !!twin); return ['Press Refresh draft to update the page.']; })}>{twin ? 'Use both' : 'Use only one copy'}</button>
                )}
                {s.error && <p className="mt-1 text-xs text-red-700 dark:text-red-300">{s.error}</p>}
                {!!s.reading?.dropped.length && (
                  <details className="mt-1 text-xs text-gray-600 dark:text-gray-300">
                    <summary className="cursor-pointer py-1">{s.reading.dropped.length} left out, not in the material</summary>
                    <ul className="list-disc pl-4">{s.reading.dropped.map((d, i) => <li key={i}>{d}</li>)}</ul>
                  </details>
                )}
              </div>
              <div className="flex shrink-0">
                {s.status === 'failed' && (
                  <button aria-label={`Try ${s.label} again`} title="Try again" disabled={!!busy || reading} className="flex h-[44px] w-[44px] items-center justify-center text-gray-500 hover:text-gray-900 disabled:opacity-40 dark:hover:text-white"
                    onClick={() => void run('Working…', async () => { await retrySource(s.id); return []; })}><RotateCcw size={16} /></button>
                )}
                <button aria-label={`Remove ${s.label}`} title="Remove" disabled={!!busy || reading} className="flex h-[44px] w-[44px] items-center justify-center text-gray-500 hover:text-red-700 disabled:opacity-40"
                  onClick={() => void run('Removing…', async () => { await removeSource(s.id); return []; })}><Trash2 size={16} /></button>
              </div>
            </li>
          );
        })}
      </ul>

      {!owner && <label className="mt-3 flex min-h-[44px] cursor-pointer items-start gap-3 text-sm text-gray-800 dark:text-gray-200">
        <input type="checkbox" className="mt-0.5 h-5 w-5 accent-green-700" checked={session.supplied_by_business} disabled={!!busy}
          onChange={(e) => { const v = e.target.checked; void run('Saving…', async () => { await setSupplied(session.id, v); return []; }); }} />
        <span>The business gave us these pictures, or agreed to us using them. Leave this off if you found them yourself.</span>
      </label>}
      {pickFrom && (
        <MediaPicker session={session} source={pickFrom} place={picked ? null : otherPage?.place} sources={sources} onPage={onPage} onChanged={onChanged}
          onClose={(said) => { setPicking(null); setOtherPage(null); if (said) setMessages([said]); }} />
      )}
    </section>
  );
}
