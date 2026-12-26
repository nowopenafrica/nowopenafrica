import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Loader2, Mic, Pause, Play, Plus, Search, Send, Square, Trash2, Upload, X } from 'lucide-react';

import { SHAPE_KINDS, TRANSITION_TYPES, videoDurationMs, videoId, type Clip, type ClipEffects, type VideoDocument } from '../../lib/studio/videoDocument';
import { BACKGROUNDS, CAPTION_LOOKS, TITLE_CATEGORY_LABELS, TITLE_PRESETS, textStyle, type TitleCategory } from '../../lib/studio/videoTitles';
import { FILTER_PRESETS, TRANSITION_LABELS } from '../../lib/studio/videoEffects';
import { MOTION_PRESETS, type MotionDirection } from '../../lib/studio/videoKeyframes';
import { searchSounds, SOUND_CATEGORY_LABELS, SOUNDS, soundUrl } from '../../lib/studio/soundLibrary';
import { SHAPE_LABELS } from '../../lib/studio/videoShapes';
import { ACCEPT_ATTR } from '../../lib/studio/videoAssets';
import { captionClips, parseSubtitles, timeScript, toSrt } from '../../lib/studio/videoCaptions';
import { joinAll, joinClips, placeClips, removeAsset } from '../../lib/studio/videoArrange';
import { updateClip } from '../../lib/studio/videoEdit';
import { ASSISTANT_EXAMPLES, planEdit, runPlan, type AssistantContext, type AssistantStep } from '../../lib/studio/videoAssistant';
import { hearSpeech, SPEECH_LANGUAGES, speechCues, speechStatus, WEAK_LANGUAGES, type HeardWord, type SpeechStatus } from '../../lib/studio/speechCaptions';
import { localBlob } from '../../lib/studio/videoLocalStore';
import { fetchStockVideos, type StockClip } from '../../lib/stockFootage';
import type { RemixBrand } from '../../lib/create/brandRemix';
import type { IconElement } from '../../lib/studio/icons';
import type { Playhead } from '../../lib/studio/videoPlayhead';
import { downloadBlob } from '../../lib/studio';
import { formatTime } from '../../lib/studio/videoDocument';
import { useFilmstrip } from '../../lib/studio/videoThumbs';
import RemixForBusiness from '../create/RemixForBusiness';
import LookThumb from './LookThumb';
import { assetName } from './VideoTimeline';
import { chip, dragProps, Empty, field, ghost, iconBtn, Section, solid, type DragItem } from './studioUi';

const IconBrowser = lazy(() => import('../studio/IconBrowser'));

/** What every panel may do. All of it ends in one place in the page, where edits become undo steps. */
export interface EditorApi {
  doc: VideoDocument;
  selected: string[];
  /** The one selected clip, or null. */
  clip: Clip | null;
  playhead: Playhead;
  busy: boolean;
  signedIn: boolean;
  urlFor: (path: string) => string;
  edit: (doc: VideoDocument, key?: string) => void;
  select: (ids: string[]) => void;
  /** The same as dropping it at the playhead. */
  add: (item: DragItem) => void;
  addFiles: (files: File[], as?: 'voice') => void;
  addLink: (url: string, name?: string) => Promise<boolean>;
  assistant: () => AssistantContext;
  say: (text: string) => void;
  /** The frame on screen, for previews. */
  snapshot: () => Promise<HTMLImageElement | null>;
}
type P = { ed: EditorApi };

function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="relative block">
      <Search size={14} className="absolute left-2.5 top-2.5 text-gray-500" aria-hidden />
      <input type="search" aria-label={label} placeholder={label} className={`${field} pl-8`} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
function usePicture(ed: EditorApi) {
  const [pic, setPic] = useState<HTMLImageElement | null>(null);
  const take = useRef(ed.snapshot);
  useEffect(() => { let live = true; void take.current().then((i) => { if (live) setPic(i); }); return () => { live = false; }; }, []);
  return pic;
}
const tile = 'group overflow-hidden rounded-md border border-white/10 bg-white/5 text-left text-[11px] text-gray-200 hover:border-green-500 focus-visible:border-green-500';

// ── media ───────────────────────────────────────────────────────────────────

export function MediaPanel({ ed, children }: P & { children?: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [over, setOver] = useState(false);
  const used = JSON.stringify(ed.doc.tracks);
  const list = Object.entries(ed.doc.assets).filter(([, a]) => assetName(a).toLowerCase().includes(q.trim().toLowerCase())).reverse();
  return (
    <div className="space-y-3">
      <button type="button" data-testid="upload-media" disabled={ed.busy} onClick={() => input.current?.click()}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); ed.addFiles(Array.from(e.dataTransfer.files)); }}
        className={`flex w-full flex-col items-center gap-1 rounded-lg border-2 border-dashed px-3 py-5 text-sm ${over ? 'border-green-400 bg-green-500/10' : 'border-white/20 hover:border-green-500'}`}>
        {ed.busy ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}
        <span className="font-semibold">Add videos, pictures or sound</span>
        <span className="text-xs text-gray-400">Drop files here, or press to choose</span>
      </button>
      <input ref={input} data-testid="media-files" type="file" multiple hidden accept={ACCEPT_ATTR} onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) ed.addFiles(f); }} />
      {children}
      {Object.keys(ed.doc.assets).length > 0 && <SearchBox value={q} onChange={setQ} label="Search this project’s media" />}
      <ul className="grid grid-cols-2 gap-2">
        {list.map(([id, a]) => (
          <li key={id} className="relative">
            <button type="button" {...dragProps({ kind: 'asset', id })} onClick={() => ed.add({ kind: 'asset', id })} className={`${tile} w-full`} title={`Add ${assetName(a)}`}>
              <AssetThumb ed={ed} id={id} />
              <span className="block truncate px-1.5 pt-1">{assetName(a)}</span>
              <span className="block px-1.5 pb-1 text-gray-400">{a.kind === 'image' ? (a.width ? `${a.width}×${a.height}` : 'Picture') : a.durationMs ? formatTime(a.durationMs) : a.kind}{used.includes(`"${id}"`) ? ' · in use' : ''}</span>
            </button>
            {!used.includes(`"${id}"`) && <button type="button" aria-label={`Take ${assetName(a)} out of this project`} className="absolute right-1 top-1 rounded bg-black/70 p-1 text-gray-200 hover:text-white" onClick={() => ed.edit(removeAsset(ed.doc, id))}><Trash2 size={12} /></button>}
          </li>
        ))}
      </ul>
      {!list.length && Object.keys(ed.doc.assets).length > 0 && <Empty>Nothing in this project matches “{q}”.</Empty>}
    </div>
  );
}

function AssetThumb({ ed, id }: P & { id: string }) {
  const a = ed.doc.assets[id];
  const strip = useFilmstrip(a, ed.urlFor);
  const ref = useRef<HTMLCanvasElement>(null);
  const ready = strip && strip.done > 0;
  useEffect(() => { if (ready && ref.current) ref.current.getContext('2d')?.drawImage(strip.canvas, 0, 0, strip.w, strip.h, 0, 0, strip.w, strip.h); }, [ready, strip]);
  return <span className="grid aspect-video place-items-center overflow-hidden bg-black/50 text-xl">{ready ? <canvas ref={ref} width={strip.w} height={strip.h} className="h-full w-full object-contain" /> : a.kind === 'audio' ? '♪' : a.link?.platform ? '▶' : <Loader2 size={14} className="animate-spin text-gray-500" />}</span>;
}

export function StockPanel({ ed }: P) {
  const [q, setQ] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'none' | 'failed'>('idle');
  const [clips, setClips] = useState<StockClip[]>([]);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    setState('busy');
    try {
      const r = await fetchStockVideos(q.trim(), { orientation: ed.doc.width > ed.doc.height ? 'landscape' : ed.doc.width === ed.doc.height ? 'square' : 'portrait', perPage: 20 });
      setClips(r);
      setState(r.length ? 'idle' : 'none');
    } catch { setState('failed'); }
  };
  return (
    <div className="space-y-3">
      <form onSubmit={(e) => void go(e)} className="flex gap-2"><div className="flex-1"><SearchBox value={q} onChange={setQ} label="Search free stock videos" /></div><button className={solid} disabled={state === 'busy'}>{state === 'busy' ? <Loader2 size={14} className="animate-spin" /> : 'Search'}</button></form>
      {state === 'none' && <Empty>Nothing came back. Try other words. If every search is empty, stock video is not connected on this site yet; your own uploads always work.</Empty>}
      {state === 'failed' && <Empty>The stock library did not answer. Check your connection and try again.</Empty>}
      <ul className="grid grid-cols-2 gap-2">{clips.map((c) => <li key={c.id}><button type="button" disabled={ed.busy} className={`${tile} w-full`} onClick={() => void ed.addLink(c.url, `Stock: ${q}`)}><img src={c.preview} alt="" loading="lazy" className="aspect-video w-full object-cover" /><span className="block px-1.5 py-1">{c.duration} s · {c.width}×{c.height}</span></button></li>)}</ul>
      <p className="text-[11px] text-gray-500">Free to use, from Pexels. Adding one needs you to be signed in, so it can be copied into your files.</p>
    </div>
  );
}

// ── sound ───────────────────────────────────────────────────────────────────

export function AudioPanel({ ed, kind }: P & { kind: 'music' | 'sfx' }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [on, setOn] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { player.current?.pause(); }, []);
  useEffect(() => { player.current?.pause(); setOn(null); setCat('all'); }, [kind]);
  const cats = [...new Set(SOUNDS.filter((s) => s.kind === kind).map((s) => s.category))];
  const list = searchSounds(q, kind, cat);
  const listen = (id: string) => {
    player.current?.pause();
    if (on === id) { setOn(null); return; }
    setOn(id);
    /* Let the button show first: music takes a moment to make the first time. */
    setTimeout(() => {
      const url = soundUrl(id);
      if (!url) return;
      const el = new Audio(url);
      el.volume = 0.8;
      el.onended = () => setOn((x) => (x === id ? null : x));
      player.current = el;
      void el.play().catch(() => setOn(null));
    }, 20);
  };
  return (
    <div className="space-y-3">
      {kind === 'music' && <VoiceRecorder ed={ed} />}
      <SearchBox value={q} onChange={setQ} label={kind === 'music' ? 'Search music' : 'Search sound effects'} />
      <div className="flex flex-wrap gap-1">{['all', ...cats].map((c) => <button key={c} type="button" aria-pressed={cat === c} className={chip(cat === c)} onClick={() => setCat(c)}>{c === 'all' ? 'All' : SOUND_CATEGORY_LABELS[c as keyof typeof SOUND_CATEGORY_LABELS]}</button>)}</div>
      <ul className="space-y-1">
        {list.map((s) => (
          <li key={s.id} {...dragProps({ kind: 'sound', id: s.id })} className="flex items-center gap-2 rounded-md bg-white/5 p-1.5 hover:bg-white/10">
            <button type="button" className={iconBtn} aria-label={`${on === s.id ? 'Stop' : 'Listen to'} ${s.name}`} onClick={() => listen(s.id)}>{on === s.id ? <Pause size={15} /> : <Play size={15} />}</button>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm">{s.name}</span><span className="block truncate text-[11px] text-gray-400">{SOUND_CATEGORY_LABELS[s.category]} · {s.seconds < 1 ? `${s.seconds.toFixed(1)} s` : formatTime(s.seconds * 1000)}</span></span>
            <button type="button" className={iconBtn} aria-label={`Add ${s.name}`} onClick={() => ed.add({ kind: 'sound', id: s.id })}><Plus size={16} /></button>
          </li>
        ))}
      </ul>
      {!list.length && <Empty>No sound matches. Try “whoosh”, “rain”, “afro” or “calm”.</Empty>}
      <p className="text-[11px] text-gray-500">Made by NowOpen. Free to use in any video, including paid adverts. No credit needed.</p>
    </div>
  );
}

function VoiceRecorder({ ed }: P) {
  const rec = useRef<MediaRecorder | null>(null);
  const [since, setSince] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { if (since === null) return; const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, [since]);
  useEffect(() => () => { rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const parts: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setSince(null); const t = (r.mimeType || 'audio/webm').split(';')[0]; if (parts.length) ed.addFiles([new File(parts, 'Voice recording', { type: t })], 'voice'); };
      rec.current = r;
      r.start();
      setSince(Date.now());
    } catch { ed.say('The microphone could not be used. Allow it in the browser, then try again.'); }
  };
  return since === null
    ? <button type="button" className={`${ghost} w-full`} onClick={() => void start()}><Mic size={15} /> Record your voice</button>
    : <button type="button" className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-red-600 px-3 py-1.5 text-sm font-semibold text-white" onClick={() => rec.current?.stop()}><Square size={13} /> Stop · {formatTime(Date.now() - since)}</button>;
}

// ── words ───────────────────────────────────────────────────────────────────

export function TextPanel({ ed, stickers }: P & { stickers?: boolean }) {
  const [cat, setCat] = useState<TitleCategory | 'all'>('all');
  const cats = [...new Set(TITLE_PRESETS.map((t) => t.category))].filter((c) => c !== 'sticker');
  const list = TITLE_PRESETS.filter((t) => (stickers ? t.category === 'sticker' : t.category !== 'sticker' && (cat === 'all' || t.category === cat)));
  return (
    <div className="space-y-3">
      {!stickers && (
        <>
          <button type="button" data-testid="add-text" className={`${solid} w-full`} onClick={() => ed.add({ kind: 'title', id: 'plain' })}><Plus size={15} /> Add words</button>
          <div className="flex flex-wrap gap-1">{(['all', ...cats] as const).map((c) => <button key={c} type="button" aria-pressed={cat === c} className={chip(cat === c)} onClick={() => setCat(c)}>{c === 'all' ? 'All' : TITLE_CATEGORY_LABELS[c]}</button>)}</div>
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        {list.map((t) => <button key={t.key} type="button" data-title={t.key} {...dragProps({ kind: 'title', id: t.key })} className={tile} onClick={() => ed.add({ kind: 'title', id: t.key })}><LookThumb look={{ kind: 'title', preset: t }} /><span className="block truncate px-1.5 py-1">{t.name}</span></button>)}
      </div>
    </div>
  );
}

/** Captions made by listening to the video. */
function SpeechSection({ ed, onWords }: P & { onWords: (words: HeardWord[]) => void }) {
  const [status, setStatus] = useState<SpeechStatus | null | 'asking'>('asking');
  const [language, setLanguage] = useState('');
  const [only, setOnly] = useState(false);
  const [stage, setStage] = useState('');
  const [problem, setProblem] = useState('');
  const job = useRef<AbortController | null>(null);
  const { signedIn, clip } = ed;
  useEffect(() => {
    let live = true;
    void speechStatus().then((s) => { if (live) setStatus(s); });
    return () => { live = false; };
  }, [signedIn]);
  useEffect(() => () => job.current?.abort(), []);
  const one = only && clip ? clip.id : undefined;
  const left = status && status !== 'asking' ? status.runsLeft : undefined;
  const go = async () => {
    const mine = new AbortController();
    job.current = mine;
    setProblem('');
    setStage('Getting the sound ready');
    const r = await hearSpeech(ed.doc, { urlFor: ed.urlFor, blobFor: localBlob }, { clipId: one, language: language || undefined, signal: mine.signal, onStage: setStage });
    if (job.current !== mine) return;
    job.current = null;
    setStage('');
    if (!r.ok) {
      /* A stopped or failed go may still have been counted: show the true number. */
      void speechStatus().then((s) => { if (s) setStatus(s); });
      if (!r.cancelled) setProblem(r.message);
      return;
    }
    if (r.runsLeft !== null) setStatus((s) => (s && s !== 'asking' ? { ...s, runsLeft: r.runsLeft! } : s));
    if (r.words.length) onWords(r.words); else setProblem('No speech was heard. If someone is talking, choose the language and try again.');
  };
  return (
    <Section title="From speech">
      {status === 'asking' ? <p className="text-xs text-gray-400">Checking…</p>
        : !status?.configured ? <p className="text-xs text-gray-400" data-testid="speech-off">Captions from speech are not available right now. Your script or a subtitle file works below.</p>
          : !signedIn ? <p className="text-xs text-gray-400">Sign in to have captions made from what is said.</p>
            : (
              <>
                <label className="block text-xs">Language spoken
                  <select className={field} value={language} disabled={!!stage} onChange={(e) => setLanguage(e.target.value)}>
                    <option value="">Find out by itself</option>
                    {SPEECH_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <button type="button" aria-pressed={!one} disabled={!!stage} className={chip(!one)} onClick={() => setOnly(false)}>Whole video</button>
                  <button type="button" aria-pressed={!!one} disabled={!!stage || !clip} className={chip(!!one)} onClick={() => setOnly(true)}>The selected clip</button>
                </div>
                {stage ? (
                  <div className="flex items-center gap-2 text-xs" role="status"><Loader2 size={14} className="animate-spin" /><span className="flex-1">{stage}…</span><button type="button" className={ghost} onClick={() => job.current?.abort()}>Stop</button></div>
                ) : <button type="button" className={`${solid} w-full`} disabled={left === 0} onClick={() => void go()}>Make captions from speech</button>}
                {stage && <p className="text-[11px] text-gray-400">Keep this panel open until it finishes.</p>}
                {problem && <p role="alert" className="text-xs text-amber-300">{problem}</p>}
                {WEAK_LANGUAGES.has(language) && <p className="text-xs text-amber-300">This language is harder to hear correctly. Read every line before you share the video.</p>}
                <p className="text-[11px] text-gray-500">{left === undefined ? '' : left === 0 ? 'None left today. They come back within 24 hours. ' : `${left} left today. `}Up to 5 minutes at a time. The sound goes to our speech service (Groq) and NowOpen does not keep it. Check names and prices: it can mishear.</p>
              </>
            )}
    </Section>
  );
}

export function CaptionsPanel({ ed }: P) {
  const [script, setScript] = useState('');
  const [per, setPer] = useState(5);
  const [look, setLook] = useState('pop');
  const file = useRef<HTMLInputElement>(null);
  const { doc } = ed;
  const track = doc.tracks.find((t) => t.kind === 'caption' && t.clips.length > 0);
  const total = videoDurationMs(doc);
  /* Speech takes a while to come back: the captions go into the video as it is then, not as it was. */
  const now = useRef(ed);
  now.current = ed;
  const put = (clips: ReturnType<typeof captionClips>) => {
    const { doc, edit, say } = now.current;
    /* New captions take the old ones' place; Undo brings them back. */
    const clean = { ...doc, tracks: doc.tracks.map((t) => (t.kind === 'caption' && !t.locked ? { ...t, clips: [] } : t)) };
    edit(placeClips(clean, clips, { kind: 'caption', trackName: 'Captions' }));
    say(`${clips.length} ${clips.length === 1 ? 'caption' : 'captions'} added. Undo brings back what was there before.`);
  };
  const cues = (track?.clips ?? []).flatMap((c) => (c.type === 'text' ? [{ startMs: c.startMs, endMs: c.startMs + c.durationMs, text: c.text }] : []));
  return (
    <div className="space-y-4">
      <SpeechSection ed={ed} onWords={(words) => put(captionClips(speechCues(words, per), look, now.current.doc))} />
      <label className="flex items-center gap-2 text-xs">Words per line <input type="range" min={1} max={9} value={per} onChange={(e) => setPer(Number(e.target.value))} className="flex-1 accent-green-500" /> {per}</label>
      <Section title="From your script">
        <textarea aria-label="Caption script" rows={5} className={field} placeholder="Paste or type what is said. It is timed across the video, and you can drag each line afterwards." value={script} onChange={(e) => setScript(e.target.value)} />
        <button type="button" className={`${ghost} w-full`} disabled={!script.trim() || !total} onClick={() => { const c = timeScript(script, 0, total, per); if (c.length) put(captionClips(c, look, doc)); else ed.say('The video is too short for that many words.'); }}>Add captions</button>
        {!total && <p className="text-xs text-gray-400">Add a clip first, so the captions know how long the video is.</p>}
      </Section>
      <Section title="Look">
        <div className="grid grid-cols-2 gap-1">
          {CAPTION_LOOKS.map((l) => <button key={l.key} type="button" aria-pressed={look === l.key} className={chip(look === l.key)} onClick={() => {
            setLook(l.key);
            if (!track) return;
            const wide = Math.min(1, (doc.height / doc.width) * 0.95);
            ed.edit({ ...doc, tracks: doc.tracks.map((t) => (t.id === track.id ? { ...t, clips: t.clips.map((c) => (c.type === 'text' ? { ...c, style: textStyle({ ...l.style, size: l.style.size * wide }), transform: { ...c.transform, y: l.y } } : c)) } : t)) });
          }}>{l.name}</button>)}
        </div>
      </Section>
      <Section title="Subtitle files">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={ghost} onClick={() => file.current?.click()}><Upload size={14} /> Open file</button>
          <button type="button" className={ghost} disabled={!cues.length} onClick={() => downloadBlob(new Blob([toSrt(cues)], { type: 'application/x-subrip' }), 'captions.srt')}><Download size={14} /> Save file</button>
        </div>
        <input ref={file} type="file" hidden accept=".srt,.vtt,text/vtt" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then((t) => { const c = parseSubtitles(t); if (c.length) put(captionClips(c, look, doc)); else ed.say('No captions were found in that file. It should be an .srt or .vtt subtitle file.'); }); }} />
      </Section>
    </div>
  );
}

// ── graphics ────────────────────────────────────────────────────────────────

export function ElementsPanel({ ed, tab }: P & { tab: 'shapes' | 'icons' | 'backgrounds' }) {
  if (tab === 'backgrounds') return (
    <div className="grid grid-cols-3 gap-2">
      {BACKGROUNDS.map((b) => <button key={b.name} type="button" {...dragProps({ kind: 'background', id: b.name })} className={tile} onClick={() => ed.add({ kind: 'background', id: b.name })}><span className="block aspect-square" style={{ background: b.to ? `linear-gradient(${b.angle! + 90}deg, ${b.fill}, ${b.to})` : b.fill }} /><span className="block truncate px-1.5 py-1">{b.name}</span></button>)}
    </div>
  );
  if (tab === 'icons') return <Icons ed={ed} />;
  return (
    <div className="grid grid-cols-3 gap-2">
      {SHAPE_KINDS.filter((k) => k !== 'icon').map((k) => <button key={k} type="button" {...dragProps({ kind: 'shape', id: k })} className={tile} onClick={() => ed.add({ kind: 'shape', id: k })}><ShapeThumb kind={k} /><span className="block truncate px-1.5 py-1 text-center">{SHAPE_LABELS[k]}</span></button>)}
    </div>
  );
}

function ShapeThumb({ kind }: { kind: (typeof SHAPE_KINDS)[number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    void import('../../lib/studio/videoCompositor').then(({ drawVideoFrame }) => drawVideoFrame(ctx, {
      schemaVersion: 2, title: '', width: 90, height: 60, fps: 30, assets: {},
      tracks: [{ id: 'g', kind: 'graphic', name: '', muted: false, locked: false, hidden: false, clips: [{ id: 's', type: 'shape', shape: kind, startMs: 0, durationMs: 1000, fill: '#4ade80', transform: { x: 0.25, y: 0.15, w: 0.5, h: 0.7, rotation: 0, opacity: 1 }, ...(kind === 'ring' ? { stroke: { color: '#4ade80', width: 0.05 } } : {}) }] }],
    }, 1, { media: () => null }));
  }, [kind]);
  return <canvas ref={ref} width={90} height={60} aria-hidden className="block w-full bg-black/40" />;
}

function Icons({ ed }: P) {
  const insert = (name: string, icon: IconElement[]) => {
    const w = ed.doc.width > ed.doc.height ? 0.12 : 0.24;
    const h = (w * ed.doc.width) / ed.doc.height;
    const id = videoId('c');
    ed.edit(placeClips(ed.doc, [{ id, type: 'shape', shape: 'icon', name, icon, startMs: Math.round(ed.playhead.ms), durationMs: 3000, fill: '#ffffff', transform: { x: 0.5 - w / 2, y: 0.5 - h / 2, w, h, rotation: 0, opacity: 1 } }]));
    ed.select([id]);
  };
  return <Suspense fallback={<Loader2 className="mx-auto animate-spin" />}><div className="-mx-1"><IconBrowser onInsert={insert} onClose={() => undefined} /></div></Suspense>;
}

// ── looks ───────────────────────────────────────────────────────────────────

export function TransitionsPanel({ ed }: P) {
  const pic = usePicture(ed);
  const [ms, setMs] = useState(600);
  const main = ed.doc.tracks.find((t) => t.kind === 'video' && t.clips.length > 1);
  const pick = (id: string) => {
    if (ed.clip) { ed.add({ kind: 'transition', id }); return; }
    if (!main) { ed.say('Transitions join two clips that sit next to each other. Add a second clip first.'); return; }
    const next = joinAll(ed.doc, main.id, id as never, ms);
    if (next === ed.doc) ed.say('No two clips touch yet. Slide them together, then try again.'); else ed.edit(next);
  };
  const joined = ed.clip?.transitionIn;
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-300">{ed.clip ? 'Joins the selected clip to the one before it.' : 'Joins every clip on the main track. Select one clip to change only that join.'}</p>
      <label className="flex items-center gap-2 text-xs">Length <input type="range" min={100} max={2000} step={50} value={joined?.ms ?? ms} onChange={(e) => { const v = Number(e.target.value); setMs(v); if (ed.clip && joined) ed.edit(joined.over ? joinClips(ed.doc, ed.clip.id, joined.type, v) : updateClip(ed.doc, ed.clip.id, { transitionIn: { ...joined, ms: v } }), 'tr-len'); }} className="flex-1 accent-green-500" /> {((joined?.ms ?? ms) / 1000).toFixed(2)} s</label>
      <div className="grid grid-cols-2 gap-2">
        {TRANSITION_TYPES.map((t) => <button key={t} type="button" data-transition={t} aria-pressed={joined?.type === t} {...dragProps({ kind: 'transition', id: t })} className={`${tile} ${joined?.type === t ? '!border-green-500' : ''}`} onClick={() => pick(t)}><LookThumb look={{ kind: 'transition', type: t }} picture={pic} /><span className="block truncate px-1.5 py-1">{t === 'cut' ? 'None' : TRANSITION_LABELS[t]}</span></button>)}
      </div>
    </div>
  );
}

export const EFFECT_LAYERS: { key: string; name: string; fx: ClipEffects }[] = [
  { key: 'glow', name: 'Glow', fx: { glow: 0.6 } }, { key: 'fringe', name: 'Colour fringe', fx: { rgbSplit: 0.5 } }, { key: 'glitch', name: 'Glitch', fx: { glitch: 0.6 } }, { key: 'pixel', name: 'Pixelate', fx: { pixelate: 0.35 } },
  { key: 'bulge', name: 'Lens bulge', fx: { lens: 0.6 } }, { key: 'pinch', name: 'Lens pinch', fx: { lens: -0.5 } }, { key: 'leak', name: 'Light leak', fx: { leak: 0.8 } }, { key: 'blur', name: 'Blur', fx: { blur: 0.012 } },
  { key: 'sharp', name: 'Sharpen', fx: { sharpen: 0.7 } }, { key: 'vignette', name: 'Dark edges', fx: { vignette: 0.7 } }, { key: 'grain', name: 'Film grain', fx: { grain: 0.6 } }, { key: 'mono', name: 'Black and white', fx: { grayscale: 100, contrast: 115 } },
];

export function EffectsPanel({ ed, tab }: P & { tab: 'filters' | 'effects' }) {
  const pic = usePicture(ed);
  const media = ed.clip?.type === 'media' ? ed.clip : null;
  return tab === 'filters' ? (
    <div className="space-y-3">
      <p className="text-xs text-gray-300">{media ? 'Changes the selected clip.' : 'Select a clip to colour only that one, or press a filter to colour the whole video.'}</p>
      <div className="grid grid-cols-2 gap-2">{Object.entries(FILTER_PRESETS).map(([k, f]) => <button key={k} type="button" data-filter={k} aria-pressed={(media?.effects?.preset ?? 'none') === k} {...dragProps({ kind: 'filter', id: k })} className={`${tile} ${media && (media.effects?.preset ?? 'none') === k ? '!border-green-500' : ''}`} onClick={() => ed.add({ kind: 'filter', id: k })}><LookThumb look={{ kind: 'effects', effects: { preset: k } }} picture={pic} /><span className="block truncate px-1.5 py-1">{f.label}</span></button>)}</div>
    </div>
  ) : (
    <div className="space-y-3">
      <p className="text-xs text-gray-300">An effect is its own layer: it changes everything under it for as long as it lasts. Drag it, stretch it, or animate its strength.</p>
      <div className="grid grid-cols-2 gap-2">{EFFECT_LAYERS.map((f) => <button key={f.key} type="button" data-effect={f.key} {...dragProps({ kind: 'adjust', id: f.key })} className={tile} onClick={() => ed.add({ kind: 'adjust', id: f.key })}><LookThumb look={{ kind: 'effects', effects: f.fx }} picture={pic} /><span className="block truncate px-1.5 py-1">{f.name}</span></button>)}</div>
    </div>
  );
}

export function MotionPanel({ ed, options, setOptions }: P & { options: { ms: number; direction: MotionDirection; intensity: number }; setOptions: (o: { ms: number; direction: MotionDirection; intensity: number }) => void }) {
  const can = ed.clip && 'transform' in ed.clip;
  return (
    <div className="space-y-3">
      {!can && <Empty>Select a picture, words or a shape, then choose how it moves.</Empty>}
      <div className="grid grid-cols-4 gap-1" role="group" aria-label="Direction">{(['left', 'right', 'up', 'down'] as const).map((d) => <button key={d} type="button" aria-pressed={options.direction === d} className={chip(options.direction === d)} onClick={() => setOptions({ ...options, direction: d })}>{{ left: 'Left', right: 'Right', up: 'Top', down: 'Bottom' }[d]}</button>)}</div>
      <label className="flex items-center gap-2 text-xs"><span className="w-14">Length</span><input type="range" min={150} max={3000} step={50} value={options.ms} onChange={(e) => setOptions({ ...options, ms: Number(e.target.value) })} className="flex-1 accent-green-500" /><span className="w-10 text-right">{(options.ms / 1000).toFixed(2)} s</span></label>
      <label className="flex items-center gap-2 text-xs"><span className="w-14">Strength</span><input type="range" min={0.2} max={2} step={0.1} value={options.intensity} onChange={(e) => setOptions({ ...options, intensity: Number(e.target.value) })} className="flex-1 accent-green-500" /><span className="w-10 text-right">{Math.round(options.intensity * 100)}%</span></label>
      {(['in', 'out', 'whole'] as const).map((w) => (
        <Section key={w} title={{ in: 'Entrance', out: 'Exit', whole: 'All the way through' }[w]}>
          <div className="grid grid-cols-2 gap-2">{MOTION_PRESETS.filter((m) => m.when === w).map((m) => <button key={m.key} type="button" data-motion={m.key} disabled={!can} {...dragProps({ kind: 'motion', id: m.key })} className={`${tile} disabled:opacity-50`} onClick={() => ed.add({ kind: 'motion', id: m.key })}><LookThumb look={{ kind: 'motion', preset: m.key }} /><span className="block truncate px-1.5 py-1">{m.label}</span></button>)}</div>
        </Section>
      ))}
      <p className="text-[11px] text-gray-500">Each one writes ordinary keyframes. Change them under Animate on the right.</p>
    </div>
  );
}

// ── brand ───────────────────────────────────────────────────────────────────

export function BrandPanel({ ed, brand, setBrand }: P & { brand: RemixBrand | null; setBrand: (b: RemixBrand) => void }) {
  const words = (text: string, y: number, size: number) => {
    const id = videoId('c');
    ed.edit(placeClips(ed.doc, [{ id, type: 'text', text, startMs: Math.round(ed.playhead.ms), durationMs: 3000, transform: { x: 0.06, y, w: 0.88, h: 0.08, rotation: 0, opacity: 1 }, style: textStyle({ size }) }]));
    ed.select([id]);
  };
  const c = ed.clip;
  return (
    <div className="space-y-3">
      <RemixForBusiness compact run={(b) => { setBrand(b); return { filled: [b.name, ...(b.accent ? ['your colour'] : []), ...(b.logoUrl ? ['your logo'] : [])], skipped: b.logoWithheld ? [{ label: 'Logo', why: b.logoWithheld }] : [] }; }} />
      {brand && (
        <div className="space-y-2">
          {brand.logoUrl && <button type="button" className={`${ghost} w-full`} disabled={ed.busy} onClick={() => void ed.addLink(brand.logoUrl!, 'Logo')}><Plus size={14} /> Add logo</button>}
          <button type="button" className={`${ghost} w-full`} onClick={() => words(brand.name, 0.42, 0.09)}><Plus size={14} /> Add “{brand.name}”</button>
          {[brand.tagline, brand.contact, brand.website, brand.address].filter((x): x is string => !!x).map((x) => <button key={x} type="button" className={`${ghost} w-full !justify-start truncate`} onClick={() => words(x, 0.82, 0.04)}><Plus size={14} className="shrink-0" /> <span className="truncate">{x}</span></button>)}
          {brand.accent && <button type="button" className={`${ghost} w-full`} disabled={!c || (c.type !== 'text' && c.type !== 'shape')} onClick={() => { if (c?.type === 'text') ed.edit(updateClip(ed.doc, c.id, { style: { ...c.style, color: brand.accent! } } as never)); else if (c?.type === 'shape') ed.edit(updateClip(ed.doc, c.id, { fill: brand.accent! } as never)); }}><span className="h-4 w-4 rounded" style={{ background: brand.accent }} /> Use your colour on the selection</button>}
        </div>
      )}
    </div>
  );
}

// ── assistant ───────────────────────────────────────────────────────────────

type Line = { who: 'you' | 'studio'; text: string };
export function AssistantPanel({ ed }: P) {
  const [text, setText] = useState('');
  const [log, setLog] = useState<Line[]>([]);
  const [ask, setAsk] = useState<AssistantStep[] | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const now = useRef(ed);
  now.current = ed;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [log, ask, busy]);
  const reply = (t: string) => setLog((l) => [...l, { who: 'studio', text: t }]);
  const run = async (steps: AssistantStep[]) => {
    setAsk(null);
    setBusy(true);
    const before = now.current.doc;
    try {
      const r = await runPlan(steps, before, now.current.assistant());
      if (now.current.doc !== before) { reply('You changed the video while I was working, so I left it as it is. Ask again when you are ready.'); return; }
      if (r.done.length) now.current.edit(r.doc);
      reply([r.done.length ? `Done: ${r.done.join('; ')}. Undo takes it all back.` : '', r.idle.length ? `Nothing to change for: ${r.idle.join('; ')}.` : ''].filter(Boolean).join(' '));
    } catch (e) { reply(`That did not work: ${e instanceof Error ? e.message : 'something went wrong'}. Your video is unchanged.`); } finally { setBusy(false); }
  };
  const send = (t: string) => {
    if (!t.trim() || busy) return;
    setText('');
    setLog((l) => [...l, { who: 'you', text: t }]);
    const p = planEdit(t, ed.doc, ed.assistant());
    if (!p.ok) { setAsk(null); reply(p.say); return; }
    if (p.steps.some((s) => s.destructive)) setAsk(p.steps); else void run(p.steps);
  };
  const ideas = useMemo(() => ASSISTANT_EXAMPLES, []);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="assistant">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-live="polite">
        {!log.length && <p className="text-xs leading-relaxed text-gray-300">Say what you want changed. I edit the video itself, so everything stays yours to adjust. Free, and nothing leaves your device.</p>}
        {!log.length && <div className="flex flex-wrap gap-1">{ideas.map((i) => <button key={i} type="button" className={chip(false)} onClick={() => setText(i)}>{i}</button>)}</div>}
        {log.map((l, i) => <p key={i} className={`max-w-[92%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${l.who === 'you' ? 'ml-auto bg-green-700 text-white' : 'bg-white/10'}`}>{l.text}</p>)}
        {ask && (
          <div className="space-y-2 rounded-lg border border-yellow-400/50 bg-yellow-400/10 p-3 text-sm">
            <p>This takes something out of the video:</p>
            <ul className="list-disc pl-5">{ask.map((s) => <li key={s.label}>{s.label}</li>)}</ul>
            <div className="flex gap-2"><button type="button" className={solid} onClick={() => void run(ask)}><Check size={14} /> Go ahead</button><button type="button" className={ghost} onClick={() => { setAsk(null); reply('Left as it was.'); }}><X size={14} /> Leave it</button></div>
          </div>
        )}
        {busy && <p className="flex items-center gap-2 text-sm text-gray-300"><Loader2 size={14} className="animate-spin" /> Working on it…</p>}
        <div ref={end} />
      </div>
      <form className="flex shrink-0 gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input aria-label="Tell the assistant what to change" className={field} placeholder="Add dissolve transitions" value={text} onChange={(e) => setText(e.target.value)} />
        <button className={solid} aria-label="Send" disabled={busy || !text.trim()}><Send size={15} /></button>
      </form>
    </div>
  );
}
