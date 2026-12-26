import { useRef, useState } from 'react';
import { Check, Loader2, Upload, Wand2 } from 'lucide-react';

import { buildQuickEdit, QUICK_PURPOSES, QUICK_STYLES, type QuickMedia, type QuickPurpose, type QuickStyle } from '../../lib/studio/videoQuickEdit';
import type { VideoDocument } from '../../lib/studio/videoDocument';
import { ACCEPT_ATTR } from '../../lib/studio/videoAssets';
import { assetName } from './VideoTimeline';
import { chip, field, Modal, solid, ghost } from './studioUi';

const FRAMES: [string, number, number][] = [['Tall 9:16', 1080, 1920], ['Portrait 4:5', 1080, 1350], ['Square 1:1', 1080, 1080], ['Wide 16:9', 1920, 1080]];

/**
 * Quick Edit: files, a few answers, a finished first cut. What comes out is an
 * ordinary project, so nothing here is a dead end.
 */
export default function QuickEditDialog({ start, takeFiles, onDone, onClose, accent, name }: {
  /** Files already in the project. */
  start: QuickMedia[];
  takeFiles: (files: File[]) => Promise<QuickMedia[]>;
  onDone: (doc: VideoDocument) => void;
  onClose: () => void;
  accent?: string | null;
  name?: string;
}) {
  const [media, setMedia] = useState<QuickMedia[]>(start.filter((m) => m.asset.kind !== 'audio' && !m.asset.link?.platform));
  const [off, setOff] = useState<Set<string>>(new Set());
  const [logo, setLogo] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [purpose, setPurpose] = useState<QuickPurpose>('ad');
  const [style, setStyle] = useState<QuickStyle>('clean');
  const [size, setSize] = useState<[number, number]>([1080, 1920]);
  const [seconds, setSeconds] = useState(30);
  const [t, setT] = useState({ headline: '', support: '', cta: '', script: '' });
  const [music, setMusic] = useState(true);
  const [clipSound, setClipSound] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const add = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try { const got = (await takeFiles(files)).filter((m) => m.asset.kind !== 'audio'); setMedia((m) => [...m, ...got]); } finally { setBusy(false); }
  };
  const chosen = media.filter((m) => !off.has(m.assetId) && m.assetId !== logo);
  const make = () => onDone(buildQuickEdit(chosen, {
    purpose, style, width: size[0], height: size[1], seconds, ...t, title: t.headline || name || QUICK_PURPOSES[purpose].label,
    accent: accent ?? undefined, logo: media.find((m) => m.assetId === logo), music, clipSound,
  }));
  return (
    <Modal title="Quick Edit" onClose={onClose} wide>
      <div className="space-y-5" data-testid="quick-edit">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Your clips and pictures</h3>
          <div className="flex flex-wrap gap-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(Array.from(e.dataTransfer.files)); }}>
            {media.map((m) => (
              <button key={m.assetId} type="button" aria-pressed={!off.has(m.assetId)} className={`${chip(!off.has(m.assetId))} inline-flex max-w-[12rem] items-center gap-1`} onClick={() => setOff((s) => { const n = new Set(s); if (!n.delete(m.assetId)) n.add(m.assetId); return n; })}>
                {!off.has(m.assetId) && <Check size={12} />}<span className="truncate">{assetName(m.asset)}</span>
              </button>
            ))}
            <button type="button" className={ghost} disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Add files</button>
            <input ref={input} data-testid="quick-files" type="file" multiple hidden accept={ACCEPT_ATTR} onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void add(f); }} />
          </div>
          {media.some((m) => m.asset.kind === 'image') && <label className="flex items-center gap-2 text-xs">Logo <select className={`${field} max-w-xs`} value={logo} onChange={(e) => setLogo(e.target.value)}><option value="">No logo</option>{media.filter((m) => m.asset.kind === 'image').map((m) => <option key={m.assetId} value={m.assetId}>{assetName(m.asset)}</option>)}</select></label>}
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">What is it for?</h3>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">{(Object.keys(QUICK_PURPOSES) as QuickPurpose[]).map((k) => <button key={k} type="button" aria-pressed={purpose === k} className={chip(purpose === k)} onClick={() => { const q = QUICK_PURPOSES[k]; setPurpose(k); setSize([q.w, q.h]); setSeconds(q.seconds); }}>{QUICK_PURPOSES[k].label}</button>)}</div>
          <div className="flex flex-wrap items-center gap-1.5">{FRAMES.map(([l, w, h]) => <button key={l} type="button" aria-pressed={size[0] === w && size[1] === h} className={chip(size[0] === w && size[1] === h)} onClick={() => setSize([w, h])}>{l}</button>)}
            <label className="ml-auto flex items-center gap-2 text-xs">Length <input type="range" min={5} max={90} step={1} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className="accent-green-500" /> {seconds} s</label></div>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Style</h3>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">{(Object.keys(QUICK_STYLES) as QuickStyle[]).map((k) => <button key={k} type="button" aria-pressed={style === k} className={`${chip(style === k)} text-left`} onClick={() => setStyle(k)}><span className="block font-semibold">{QUICK_STYLES[k].label}</span><span className="block text-[11px] text-gray-400">{QUICK_STYLES[k].note}</span></button>)}</div>
        </section>
        <section className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Headline<input className={field} maxLength={80} value={t.headline} onChange={(e) => setT({ ...t, headline: e.target.value })} placeholder="Fresh bread every morning" /></label>
          <label className="text-xs">Smaller line<input className={field} maxLength={100} value={t.support} onChange={(e) => setT({ ...t, support: e.target.value })} placeholder="Baked in Yaba" /></label>
          <label className="text-xs">Button at the end<input className={field} maxLength={40} value={t.cta} onChange={(e) => setT({ ...t, cta: e.target.value })} placeholder="Order on WhatsApp" /></label>
          <label className="text-xs">What is said, for captions<textarea rows={2} className={field} value={t.script} onChange={(e) => setT({ ...t, script: e.target.value })} placeholder="Leave empty for no captions" /></label>
        </section>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} /> Add music and sound effects</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={clipSound} onChange={(e) => setClipSound(e.target.checked)} /> Keep the sound of my clips</label>
          <button type="button" data-testid="quick-make" className={`${solid} ml-auto`} disabled={!chosen.length || busy} onClick={make}><Wand2 size={15} /> Make my video</button>
        </div>
        <p className="text-[11px] text-gray-400">{chosen.length ? 'You can change every part of it afterwards.' : 'Add at least one clip or picture to begin.'}</p>
      </div>
    </Modal>
  );
}
