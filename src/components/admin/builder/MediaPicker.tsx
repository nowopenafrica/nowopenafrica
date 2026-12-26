import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Film, Loader2, X } from 'lucide-react';

import EmbedThumb from '../../EmbedThumb';
import { ui } from '../../promote/admin/PlacementDraftForm';
import { embedLink } from '../../../../supabase/functions/_shared/builderMedia';
import { addFromLink, type Place } from '../../../lib/builderMaterials';
import { findLinkedMedia, placeLabel, placesFor, setSupplied, type BuilderSession, type BuilderSource, type LinkedMedia, type LinkToOpen } from '../../../lib/businessBuilder';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const keyOf = (m: LinkedMedia) => `${m.url} ${m.file ?? ''}`;
const KIND = { image: 'Photo', video: 'Video', embed: 'Linked post' } as const;

function Tile({ m }: { m: LinkedMedia }) {
  const [broken, setBroken] = useState(false);
  const still = m.thumb ?? (m.kind === 'image' ? m.file : null);
  const box = 'aspect-square w-full rounded bg-gray-100 object-contain dark:bg-gray-800';
  // The picture's own site serves it, and is not told which page asked.
  if (still && !broken) return <img src={still} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={box} />;
  if (embedLink(m.url)) return <div className={`relative overflow-hidden ${box}`}><EmbedThumb url={m.url} alt="" /></div>;
  if (m.kind === 'video' && m.file && !broken) return <video src={`${m.file}#t=0.1`} muted playsInline preload="metadata" onError={() => setBroken(true)} className={box} />;
  return <span className={`flex items-center justify-center p-2 text-center text-xs text-gray-600 dark:text-gray-300 ${box}`}>No preview. It can still be added.</span>;
}

/** The photos and videos behind a website or Instagram link. The person ticks what to take and says where it goes. */
export default function MediaPicker({ session, source, place = null, sources, onPage, onChanged, onClose }: {
  session: BuilderSession;
  source: LinkToOpen;
  /** Where the person already said these go. */
  place?: Place;
  sources: BuilderSource[];
  /** Addresses the page's gallery already shows. */
  onPage: string[];
  onChanged: () => Promise<void>;
  onClose: (said?: string) => void;
}) {
  const [found, setFound] = useState<LinkedMedia[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [chosen, setChosen] = useState<ReadonlyMap<string, Place>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const instagram = source.kind === 'instagram';
  const agreed = session.supplied_by_business;
  const { id, kind, label, url } = source;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => before?.focus();
  }, []);

  const load = useCallback(() => {
    let live = true;
    setFound(null); setProblems([]); setChosen(new Map());
    findLinkedMedia(session.id, { id, kind, label, url }).then((m) => { if (live) setFound(m); }, (e) => { if (live) { setFound([]); setProblems([errText(e)]); } });
    return () => { live = false; };
  }, [session.id, id, kind, label, url]);
  // Agreement changes what Instagram offers. A website's list is the same either way.
  const asks = instagram && agreed;
  useEffect(() => load(), [load, asks]);

  const here = new Set([...sources.filter((s) => ['image', 'video', 'embed'].includes(s.kind)).map((s) => s.url), ...onPage.map((u) => embedLink(u) ?? u)].filter(Boolean));
  const isHere = (m: LinkedMedia) => here.has(m.url);
  const firstPlace = (m: LinkedMedia): Place => (place && placesFor(m.kind, m.url).includes(place) && !((place === 'logo' || place === 'cover') && [...chosen.values()].includes(place)) ? place : m.kind !== 'image' ? 'gallery'
    : m.hint === 'logo' && ![...chosen.values()].includes('logo') ? 'logo' : null);
  const set = (k: string, p: Place) => setChosen((c) => new Map(c).set(k, p));
  const toggle = (m: LinkedMedia) => setChosen((c) => { const n = new Map(c); if (!n.delete(keyOf(m))) n.set(keyOf(m), firstPlace(m)); return n; });
  const sorted = [...chosen.values()].filter((p) => p === null).length;

  const add = async () => {
    const list = (found ?? []).filter((m) => chosen.has(keyOf(m)));
    const wrong: string[] = [];
    const left = new Map(chosen);
    for (const [n, m] of list.entries()) {
      setBusy(`Adding ${n + 1} of ${list.length}…`);
      try {
        const note = await addFromLink(session.id, { url: m.url, file: m.kind === 'embed' ? null : m.file, pass: m.pass, label: m.alt, place: chosen.get(keyOf(m)) ?? null });
        if (note) wrong.push(note);
        left.delete(keyOf(m));
      } catch (e) { wrong.push(`${m.alt || KIND[m.kind]}: ${errText(e)}`); }
    }
    await onChanged();
    setBusy(null);
    const added = list.length - left.size;
    if (!wrong.length) { onClose(`${added} added.${sorted < added ? ' Look in the sections you chose.' : ''}${sorted ? ` Press Read materials and the AI will sort ${sorted === added ? (added === 1 ? 'it' : 'them') : `the other ${sorted}`}.` : ''}`); return; }
    setChosen(left); // what failed stays ticked, to try again
    setProblems([...(added ? [`${added} done.`] : []), ...wrong]);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={() => !busy && onClose()}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={`Photos and videos from ${source.label}`} tabIndex={-1} onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) onClose();
          if (e.key !== 'Tab') return;
          const f = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
          const edge = e.shiftKey ? f[0] : f[f.length - 1];
          if (document.activeElement === edge || document.activeElement === e.currentTarget) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0])?.focus(); }
        }}
        className="flex max-h-[94vh] w-full max-w-4xl flex-col rounded-t-2xl bg-white outline-none sm:rounded-2xl dark:bg-gray-900">
        <div className="flex items-start gap-3 p-5 pb-2">
          <div className="mr-auto min-w-0">
            <h2 className="font-coolvetica text-xl text-gray-900 dark:text-white">Choose photos and videos</h2>
            <p className="text-sm text-gray-700 [overflow-wrap:anywhere] dark:text-gray-300">From {source.label}. Nothing goes on the page until you approve it.</p>
          </div>
          <button aria-label="Close" disabled={!!busy} onClick={() => onClose()} className="flex h-[44px] w-[44px] shrink-0 items-center justify-center text-gray-600 dark:text-gray-300"><X size={20} /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          {instagram && !agreed && (
            <label className="mb-4 flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-800 dark:bg-gray-800 dark:text-gray-200">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-green-700" checked={false} disabled={!!busy}
                onChange={() => { setBusy('Saving…'); setSupplied(session.id, true).then(onChanged, (e) => setProblems([errText(e)])).finally(() => setBusy(null)); }} />
              <span><strong className="block">The business has agreed to NowOpen using its photos and videos.</strong>
                Tick this only if they have. Instagram lets us copy files, for a logo, cover or product, only with the business's agreement. Until then, posts can be added to the gallery as links that play from Instagram.</span>
            </label>
          )}
          <div role="status">
            {problems.map((p, n) => <p key={n} className="mb-2 text-sm text-amber-800 dark:text-amber-300">{p}</p>)}
            {!found && <p className="flex items-center gap-2 py-10 text-sm text-gray-700 dark:text-gray-300"><Loader2 size={16} className="animate-spin" /> Looking for photos and videos…</p>}
            {found?.length === 0 && !problems.length && <p className="py-6 text-sm text-gray-700 dark:text-gray-300">No photos or videos found on this page. Some sites only load them for visitors. Paste a photo's own link instead, or upload the files.</p>}
          </div>
          {!!found?.length && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {found.map((m) => {
                const k = keyOf(m);
                const on = chosen.has(k);
                const words = m.alt || KIND[m.kind];
                const places = placesFor(m.kind, m.url);
                return (
                  <li key={k} className="min-w-0">
                    <button type="button" aria-pressed={on} aria-label={`${KIND[m.kind]}: ${words}`} disabled={!!busy || isHere(m)} onClick={() => toggle(m)}
                      className={`relative block w-full rounded-lg border-2 p-0.5 disabled:opacity-50 ${on ? 'border-green-700' : 'border-gray-200 dark:border-gray-700'}`}>
                      <Tile m={m} />
                      {on && <span className="absolute left-1.5 top-1.5 rounded bg-green-700 p-1 text-white"><Check size={14} /></span>}
                      {m.kind !== 'image' && <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-xs font-semibold text-white"><Film size={12} /> {KIND[m.kind]}</span>}
                    </button>
                    <p className="mt-1 truncate text-xs text-gray-700 dark:text-gray-300" title={m.alt}>{isHere(m) ? 'Already added' : m.alt || '\u00a0'}</p>
                    {on && (
                      <select aria-label={`Where ${words} goes`} disabled={!!busy} className={`${ui.field} mt-1 min-h-[44px]`} value={chosen.get(k) ?? ''} onChange={(e) => set(k, (e.target.value || null) as Place)}>
                        {m.kind === 'image' && <option value="">Let the AI sort it</option>}
                        {places.map((p) => <option key={p} value={p}>{placeLabel(p, m.kind !== 'image')}</option>)}
                      </select>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 p-4 dark:border-gray-700">
          <p className="mr-auto text-sm text-gray-700 dark:text-gray-300">{chosen.size ? `${chosen.size} chosen${sorted ? `, ${sorted} for the AI to sort` : ''}` : 'Tick the ones to use'}</p>
          <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy} onClick={() => onClose()}>Cancel</button>
          <button className={`${ui.primary} min-h-[44px]`} disabled={!!busy || !chosen.size} onClick={() => void add()}>{busy ? <><Loader2 size={16} className="animate-spin" /> {busy}</> : 'Add chosen'}</button>
        </div>
      </div>
    </div>
  );
}
