import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Headphones, Lock, Mic, MoreVertical, Trash2, Unlock, Volume2, VolumeX } from 'lucide-react';

import {
  clipEndMs, formatTime, isEmbedAsset, speedOf, TRACK_ACCEPTS, videoDurationMs, type AudioRole, type Clip, type Track, type VideoAsset, type VideoDocument,
} from '../../lib/studio/videoDocument';
import { moveClip, snapMs, snapPoints, trimClip } from '../../lib/studio/videoEdit';
import { deleteTrack, expandGroups, moveMany, moveTrack, overwriteClip, patchTrack, reorderClip } from '../../lib/studio/videoArrange';
import { motionKitNow } from '../../lib/studio/motionTemplateClip';
import { assetLabel } from '../../lib/studio/videoAssets';
import { SHAPE_LABELS } from '../../lib/studio/videoShapes';
import { PEAK_MS, useFilmstrip, useWaveform } from '../../lib/studio/videoThumbs';
import type { Playhead } from '../../lib/studio/videoPlayhead';
import { canDrop, droppedItem, type DragItem } from './studioUi';

/*
 * The multitrack timeline. Top row = front of the picture, as in every editor
 * people know; sound sits underneath. Only clips in view are drawn, and the
 * playhead moves without re-rendering the lanes, so a long project stays light.
 */

export type DropMode = 'free' | 'insert' | 'overwrite';
const HEADER_PX = 148;
const HEADER_SMALL_PX = 92;
const SNAP_PX = 8;
const DEFAULT_H: Record<Track['kind'], number> = { video: 56, overlay: 46, text: 34, audio: 44, graphic: 34, caption: 34, effect: 30 };
const TINT: Record<Track['kind'], string> = {
  video: 'bg-sky-900 border-sky-500/70', overlay: 'bg-violet-900 border-violet-500/70', text: 'bg-amber-800 border-amber-500/70', audio: 'bg-emerald-900 border-emerald-500/70',
  graphic: 'bg-rose-900 border-rose-500/70', caption: 'bg-orange-800 border-orange-500/70', effect: 'bg-fuchsia-900 border-fuchsia-500/70',
};
export const laneHeight = (t: Track) => t.height ?? DEFAULT_H[t.kind];

export function clipLabel(doc: Pick<VideoDocument, 'assets'>, c: Clip): string {
  if (c.name) return c.name;
  switch (c.type) {
    case 'text': return c.text.split('\n')[0] || 'Text';
    case 'motion-scene': return c.scene.elements?.title?.text ?? c.scene.text;
    case 'motion-template': return `Template: ${motionKitNow()?.templateById(c.instance.templateId)?.name ?? c.instance.templateId}`;
    case 'shape': return SHAPE_LABELS[c.shape];
    case 'adjustment': return 'Effect layer';
    default: return assetName(doc.assets[c.assetId]);
  }
}
export function assetName(a: VideoAsset | undefined): string {
  if (!a) return 'Missing media';
  if (a.name) return a.name;
  if (a.link?.platform && !a.path) return `${a.link.platform === 'youtube' ? 'YouTube' : a.link.platform[0].toUpperCase() + a.link.platform.slice(1)} video`;
  if (!a.path) return a.kind === 'video' ? 'Clip from link' : a.kind === 'image' ? 'Image from link' : 'Sound from link';
  return assetLabel(a.kind, a.path);
}

interface Props {
  doc: VideoDocument;
  selected: string[];
  playhead: Playhead;
  pps: number;
  onZoom: (pps: number) => void;
  snap: boolean;
  dropMode: DropMode;
  compact?: boolean;
  urlFor: (path: string) => string;
  onSelect: (ids: string[]) => void;
  onSeek: (ms: number) => void;
  onLive: (doc: VideoDocument) => void;
  /** A drag ended. `base` is the project before it began. */
  onCommit: (base: VideoDocument) => void;
  onEdit: (doc: VideoDocument, key?: string) => void;
  onDropItem: (item: DragItem, trackId: string | null, ms: number, clipId: string | null) => void;
  onDropFiles: (files: File[], trackId: string | null, ms: number) => void;
}

type Drag =
  | { mode: 'move'; id: string; ids: string[]; base: VideoDocument; x0: number; start0: number; trackId: string; moved: boolean; last: VideoDocument; slot?: boolean; dropMs: number; over: string }
  | { mode: 'start' | 'end'; id: string; base: VideoDocument; x0: number; edge0: number; moved: boolean }
  | { mode: 'seek' }
  | { mode: 'box'; x0: number; y0: number };

export default function VideoTimeline(p: Props) {
  const drag = useRef<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, width: 1200 });
  const [guide, setGuide] = useState<number | null>(null);
  const [box, setBox] = useState<{ l: number; t: number; w: number; h: number } | null>(null);
  const [ghost, setGhost] = useState<{ track: string; ms: number } | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const header = p.compact ? HEADER_SMALL_PX : HEADER_PX;
  const total = Math.max(videoDurationMs(p.doc) + 5000, 15_000, ((view.width - header) / p.pps) * 1000);
  const width = Math.ceil((total / 1000) * p.pps);
  /* Front first; sound keeps its own order below. */
  const rows = [...p.doc.tracks.filter((t) => t.kind !== 'audio').reverse(), ...p.doc.tracks.filter((t) => t.kind === 'audio')];

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () => setView((v) => {
      /* In steps, so scrolling does not re-render on every pixel. */
      const left = Math.floor(el.scrollLeft / 200) * 200;
      return v.left === left && v.width === el.clientWidth ? v : { left, width: el.clientWidth };
    });
    read();
    el.addEventListener('scroll', read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', read); ro.disconnect(); };
  }, []);

  /* Ctrl + wheel zooms around the pointer. Not passive, or the browser zooms the page instead. */
  const { onZoom, pps } = p;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const x = e.clientX - el.getBoundingClientRect().left - header;
      const at = (el.scrollLeft + x) / pps;
      const next = Math.min(400, Math.max(4, pps * Math.exp(-e.deltaY * 0.002)));
      onZoom(next);
      requestAnimationFrame(() => { el.scrollLeft = at * next - x; });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [pps, onZoom, header]);

  const msAt = (clientX: number) => {
    const r = lanes.current?.getBoundingClientRect();
    return r ? Math.max(0, ((clientX - r.left - header) / p.pps) * 1000) : 0;
  };
  const threshold = (SNAP_PX / p.pps) * 1000;
  const overTrack = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest('[data-track-id]') as HTMLElement | null)?.dataset.trackId ?? null;

  const { selected, doc, onSelect } = p;
  const down = useCallback((e: React.PointerEvent, track: Track, clip: Clip, mode: 'move' | 'start' | 'end') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    const family = expandGroups(doc, [clip.id]);
    const was = selected.includes(clip.id);
    const ids = add ? (was ? selected.filter((i) => !family.includes(i)) : [...new Set([...selected, ...family])]) : was ? selected : family;
    if (ids !== selected) onSelect(ids);
    if (track.locked || (add && was)) return;
    lanes.current?.setPointerCapture(e.pointerId);
    drag.current = mode === 'move'
      ? { mode, id: clip.id, ids, base: doc, x0: e.clientX, start0: clip.startMs, trackId: track.id, moved: false, last: doc, dropMs: clip.startMs, over: track.id }
      : { mode, id: clip.id, base: doc, x0: e.clientX, edge0: mode === 'start' ? clip.startMs : clipEndMs(clip), moved: false };
  }, [doc, selected, onSelect]);

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'seek') { p.onSeek(msAt(e.clientX)); return; }
    if (d.mode === 'box') {
      const r = lanes.current!.getBoundingClientRect();
      setBox({ l: Math.min(d.x0, e.clientX) - r.left, t: Math.min(d.y0, e.clientY) - r.top, w: Math.abs(e.clientX - d.x0), h: Math.abs(e.clientY - d.y0) });
      return;
    }
    const dx = e.clientX - d.x0;
    /* A click that wobbles is not a drag. */
    if (!d.moved && Math.abs(dx) < 4 && (d.mode !== 'move' || overTrack(e.clientX, e.clientY) === d.trackId)) return;
    d.moved = true;
    const delta = (dx / p.pps) * 1000;
    const pts = p.snap && !e.altKey ? snapPoints(d.base, d.id, p.playhead.ms) : [];
    if (d.mode !== 'move') {
      const at = snapMs(d.edge0 + delta, pts, threshold);
      setGuide(pts.includes(at) ? at : null);
      p.onLive(trimClip(d.base, d.id, d.mode, at));
      return;
    }
    const clip = d.base.tracks.flatMap((t) => t.clips).find((c) => c.id === d.id)!;
    let start = d.start0 + delta;
    const s1 = snapMs(start, pts, threshold);
    const s2 = snapMs(start + clip.durationMs, pts, threshold) - clip.durationMs;
    const snapped = Math.abs(s1 - start) <= Math.abs(s2 - start) ? s1 : s2;
    setGuide(snapped !== start ? (snapped === s1 && pts.includes(s1) ? s1 : snapped + clip.durationMs) : null);
    start = Math.max(0, snapped);
    d.dropMs = start;
    d.over = overTrack(e.clientX, e.clientY) ?? d.over;
    if (d.ids.length > 1) {
      const next = moveMany(d.base, d.ids, Math.max(start - d.start0, -Math.min(...d.base.tracks.flatMap((t) => t.clips).filter((c) => d.ids.includes(c.id)).map((c) => c.startMs))));
      if (next !== d.base) { d.last = next; p.onLive(next); }
      return;
    }
    const target = d.base.tracks.find((t) => t.id === d.over);
    if (p.dropMode !== 'free' && target && !target.locked && TRACK_ACCEPTS[target.kind].includes(clip.type)) {
      setGhost({ track: target.id, ms: p.dropMode === 'insert' ? Math.max(0, msAt(e.clientX)) : start });
      return;
    }
    let next = moveClip(d.base, d.id, start, d.over);
    if (next === d.base && d.over !== d.trackId) next = moveClip(d.base, d.id, start, d.trackId);
    /* No room there. On the main picture track the clip slots in between the others; the line shows where. */
    d.slot = next === d.base && start !== d.start0 && target?.kind === 'video';
    setGhost(d.slot && target ? { track: target.id, ms: slotAt(target, d.id, msAt(e.clientX)) } : null);
    if (d.slot) { d.last = d.base; p.onLive(d.base); } else if (next !== d.base || start === d.start0) { d.last = next; p.onLive(next); }
  };

  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setGuide(null);
    setGhost(null);
    if (!d || d.mode === 'seek') return;
    if (d.mode === 'box') {
      const r = lanes.current!.getBoundingClientRect();
      const [l, rgt, t, b] = [Math.min(d.x0, e.clientX), Math.max(d.x0, e.clientX), Math.min(d.y0, e.clientY), Math.max(d.y0, e.clientY)];
      setBox(null);
      if (rgt - l < 5 && b - t < 5) { p.onSelect([]); p.onSeek(msAt(e.clientX)); return; }
      const hit: string[] = [];
      let top = r.top + 24;
      for (const row of rows) {
        const h = laneHeight(row);
        if (top < b && top + h > t && !row.locked) for (const c of row.clips) if (c.startMs < msAt(rgt) && clipEndMs(c) > msAt(l)) hit.push(c.id);
        top += h;
      }
      p.onSelect(expandGroups(p.doc, hit));
      return;
    }
    if (!d.moved) return;
    if (e.type === 'pointercancel') { p.onLive(d.base); return; }
    if (d.mode === 'move' && d.ids.length === 1 && (p.dropMode !== 'free' || d.slot)) {
      const clip = d.base.tracks.flatMap((t) => t.clips).find((c) => c.id === d.id)!;
      const target = d.base.tracks.find((t) => t.id === d.over);
      if (!target || !TRACK_ACCEPTS[target.kind].includes(clip.type)) return;
      if (p.dropMode === 'insert' || d.slot) p.onLive(reorderClip(d.base, d.id, msAt(e.clientX), d.over));
      else p.onLive(overwriteClip({ ...d.base, tracks: d.base.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== d.id) })) }, d.over, { ...clip, startMs: Math.round(d.dropMs) }));
    }
    p.onCommit(d.base);
  };

  const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * p.pps >= 64) ?? 120;
  const from = Math.max(0, view.left / p.pps - 2);
  const to = (view.left + view.width) / p.pps + 6;
  const ticks: number[] = [];
  for (let s = Math.floor(from / step) * step; s <= Math.min(to, total / 1000); s += step) ticks.push(Math.round(s * 100) / 100);

  return (
    <div ref={scroller} className="h-full overflow-auto overscroll-contain bg-[#101216] text-xs text-gray-200 select-none" data-testid="timeline-scroller"
      onDragOver={(e) => { if (canDrop(e)) { e.preventDefault(); setGhost({ track: overTrack(e.clientX, e.clientY) ?? '', ms: msAt(e.clientX) }); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGhost(null); }}
      onDrop={(e) => {
        e.preventDefault();
        setGhost(null);
        const track = overTrack(e.clientX, e.clientY);
        const at = p.snap ? snapMs(msAt(e.clientX), snapPoints(p.doc, null, p.playhead.ms), threshold) : msAt(e.clientX);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) { p.onDropFiles(files, track, at); return; }
        const item = droppedItem(e);
        const clip = (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-clip-id]') as HTMLElement | null)?.dataset.clipId ?? null;
        if (item) p.onDropItem(item, track, at, clip);
      }}>
      <div ref={lanes} className="relative" style={{ width: width + header }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        {/* Ruler */}
        <div className="sticky top-0 z-20 flex h-6 border-b border-white/10 bg-[#16181d]">
          <div className="sticky left-0 z-10 shrink-0 border-r border-white/10 bg-[#16181d]" style={{ width: header }} />
          <div className="relative flex-1 cursor-pointer touch-none" data-testid="timeline-ruler"
            onPointerDown={(e) => { lanes.current?.setPointerCapture(e.pointerId); drag.current = { mode: 'seek' }; p.onSeek(msAt(e.clientX)); }}>
            {ticks.map((s) => (
              <span key={s} className="pointer-events-none absolute top-0 h-full border-l border-white/15 pl-1 text-[10px] leading-6 text-gray-400" style={{ left: s * p.pps }}>
                {step < 1 ? `${s}s` : formatTime(s * 1000).replace(/\.0$/, '')}
              </span>
            ))}
          </div>
        </div>
        {rows.map((t) => (
          <div key={t.id} className="flex border-b border-white/5" style={{ height: laneHeight(t) }}>
            <TrackHead track={t} doc={p.doc} width={header} compact={p.compact} onEdit={p.onEdit} open={menu === t.id} setOpen={(o) => setMenu(o ? t.id : null)} />
            <div data-track-id={t.id} data-testid={`lane-${t.kind}`} className={`relative flex-1 ${t.locked ? 'bg-[repeating-linear-gradient(135deg,transparent_0_8px,rgba(255,255,255,.04)_8px_16px)]' : ''} ${t.hidden || t.muted ? 'opacity-45' : ''}`}
              onPointerDown={(e) => { if (e.button !== 0 || e.pointerType === 'touch') { if (e.pointerType === 'touch') p.onSelect([]); return; } lanes.current?.setPointerCapture(e.pointerId); drag.current = { mode: 'box', x0: e.clientX, y0: e.clientY }; }}>
              {t.clips.filter((c) => c.startMs / 1000 < to && clipEndMs(c) / 1000 > from).map((c) => (
                <ClipView key={c.id} doc={p.doc} track={t} clip={c} pps={p.pps} on={p.selected.includes(c.id)} height={laneHeight(t) - 6} urlFor={p.urlFor} down={down} pick={p.onSelect}
                  asset={'assetId' in c ? p.doc.assets[c.assetId] : undefined} seenFrom={from} seenTo={to} />
              ))}
              {ghost?.track === t.id && <span aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-green-400" style={{ left: (ghost.ms / 1000) * p.pps }} />}
            </div>
          </div>
        ))}
        {/* Room under the last track to drop things on. */}
        <div className="h-10" onPointerDown={() => p.onSelect([])} />
        {guide !== null && <span aria-hidden className="pointer-events-none absolute inset-y-0 z-20 w-px bg-yellow-300" style={{ left: header + (guide / 1000) * p.pps }} />}
        {box && <span aria-hidden className="pointer-events-none absolute z-30 border border-green-400 bg-green-400/10" style={{ left: box.l, top: box.t, width: box.w, height: box.h }} />}
        <PlayheadLine playhead={p.playhead} pps={p.pps} header={header} scroller={scroller} busy={drag} />
      </div>
    </div>
  );
}

/** Where a clip dropped at `ms` would slot in: before the clip whose middle is past the pointer. */
function slotAt(t: Track, id: string, ms: number): number {
  let at = 0;
  for (const c of t.clips) { if (c.id === id) continue; if (ms > c.startMs + c.durationMs / 2) at = clipEndMs(c); else break; }
  return at;
}

function PlayheadLine({ playhead, pps, header, scroller, busy }: { playhead: Playhead; pps: number; header: number; scroller: React.RefObject<HTMLDivElement>; busy: React.RefObject<Drag | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const x = (playhead.ms / 1000) * pps;
      if (ref.current) ref.current.style.transform = `translateX(${x}px)`;
      const el = scroller.current;
      if (!el || busy.current) return;
      /* Turn the page when the playhead leaves the view. */
      const seen = el.clientWidth - header;
      if (x < el.scrollLeft || x > el.scrollLeft + seen - 8) el.scrollLeft = Math.max(0, x - (x < el.scrollLeft ? seen * 0.2 : 40));
    };
    place();
    return playhead.subscribe(place);
  }, [playhead, pps, header, scroller, busy]);
  return (
    <div ref={ref} aria-hidden data-testid="playhead" className="pointer-events-none absolute inset-y-0 z-10 w-px bg-red-500" style={{ left: header }}>
      <span className="absolute -left-[5px] top-0 h-3 w-[11px] rounded-b bg-red-500" />
    </div>
  );
}

function TrackHead({ track: t, doc, width, compact, onEdit, open, setOpen }: { track: Track; doc: VideoDocument; width: number; compact?: boolean; onEdit: Props['onEdit']; open: boolean; setOpen: (o: boolean) => void }) {
  const [asking, setAsking] = useState(false);
  const patch = (x: Partial<Track>, key?: string) => onEdit(patchTrack(doc, t.id, x), key);
  const hasSound = t.kind === 'audio' || t.kind === 'video' || t.kind === 'overlay';
  const at = doc.tracks.indexOf(t);
  const btn = 'rounded p-1 text-gray-300 hover:bg-white/10';
  const row = 'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-white/10 disabled:opacity-40';
  /* Up on screen is forward for pictures, and earlier in the list for sound. */
  const up = t.kind === 'audio' ? -1 : 1;
  return (
    <div className="sticky left-0 z-[15] flex shrink-0 items-center gap-0.5 border-r border-white/10 bg-[#16181d] pl-2 pr-0.5" style={{ width }}>
      <span className="min-w-0 flex-1 truncate" title={t.name}>{t.name}{t.solo ? ' · solo' : ''}</span>
      {!compact && hasSound && <button type="button" className={btn} aria-pressed={t.muted} aria-label={t.muted ? `Unmute ${t.name}` : `Mute ${t.name}`} onClick={() => patch({ muted: !t.muted })}>{t.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>}
      {!compact && t.kind !== 'audio' && <button type="button" className={btn} aria-pressed={t.hidden} aria-label={t.hidden ? `Show ${t.name}` : `Hide ${t.name}`} onClick={() => patch({ hidden: !t.hidden })}>{t.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>}
      <button type="button" className={btn} aria-pressed={t.locked} aria-label={t.locked ? `Unlock ${t.name}` : `Lock ${t.name}`} onClick={() => patch({ locked: !t.locked })}>{t.locked ? <Lock size={13} /> : <Unlock size={13} />}</button>
      <button type="button" className={btn} aria-expanded={open} aria-label={`${t.name} settings`} onClick={() => { setOpen(!open); setAsking(false); }}><MoreVertical size={13} /></button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onPointerDown={() => setOpen(false)} />
          <div className="absolute left-2 top-full z-40 w-60 space-y-2 rounded-lg border border-white/15 bg-[#1d2027] p-2 shadow-2xl" role="dialog" aria-label={`${t.name} settings`}>
            <input aria-label="Track name" className="w-full rounded border border-white/15 bg-black/30 px-2 py-1" value={t.name} maxLength={40} onChange={(e) => patch({ name: e.target.value }, `name:${t.id}`)} />
            {hasSound && (
              <label className="block px-1">Track level {Math.round((t.volume ?? 1) * 100)}%
                <input type="range" className="w-full accent-green-500" min={0} max={2} step={0.05} value={t.volume ?? 1} onChange={(e) => patch({ volume: Number(e.target.value) }, `vol:${t.id}`)} />
              </label>
            )}
            {t.kind === 'audio' && (
              <>
                <div className="grid grid-cols-3 gap-1" role="group" aria-label="What this track holds">
                  {(['music', 'voice', 'sfx'] as AudioRole[]).map((r) => <button key={r} type="button" aria-pressed={t.role === r} className={`rounded border px-1 py-1 ${t.role === r ? 'border-green-500 bg-green-600/20' : 'border-white/15'}`} onClick={() => patch({ role: t.role === r ? undefined : r })}>{r === 'sfx' ? 'Effects' : r === 'voice' ? 'Voice' : 'Music'}</button>)}
                </div>
                {t.role !== 'voice' && (
                  <label className="block px-1">Drop under a voice by {Math.round((t.duck ?? 0) * 100)}%
                    <input type="range" className="w-full accent-green-500" min={0} max={1} step={0.05} value={t.duck ?? 0} onChange={(e) => patch({ duck: Number(e.target.value) || undefined }, `duck:${t.id}`)} />
                  </label>
                )}
              </>
            )}
            <label className="block px-1">Height
              <input type="range" className="w-full accent-green-500" min={26} max={120} step={2} value={laneHeight(t)} onChange={(e) => patch({ height: Number(e.target.value) }, `h:${t.id}`)} />
            </label>
            <div>
              {compact && hasSound && <button type="button" className={row} onClick={() => patch({ muted: !t.muted })}>{t.muted ? <Volume2 size={13} /> : <VolumeX size={13} />} {t.muted ? 'Unmute' : 'Mute'}</button>}
              {compact && t.kind !== 'audio' && <button type="button" className={row} onClick={() => patch({ hidden: !t.hidden })}>{t.hidden ? <Eye size={13} /> : <EyeOff size={13} />} {t.hidden ? 'Show' : 'Hide'}</button>}
              {hasSound && <button type="button" className={row} aria-pressed={!!t.solo} onClick={() => patch({ solo: t.solo ? undefined : true })}><Headphones size={13} /> {t.solo ? 'Stop solo' : 'Solo: hear only this'}</button>}
              <button type="button" className={row} onClick={() => onEdit(moveTrack(doc, t.id, at + up))}><ArrowUp size={13} /> Move up</button>
              <button type="button" className={row} onClick={() => onEdit(moveTrack(doc, t.id, at - up))}><ArrowDown size={13} /> Move down</button>
              <button type="button" className={`${row} text-red-300`} disabled={t.locked || doc.tracks.length <= 1}
                onClick={() => { if (t.clips.length && !asking) { setAsking(true); return; } onEdit(deleteTrack(doc, t.id)); setOpen(false); }}>
                <Trash2 size={13} /> {asking ? `Yes, delete it and its ${t.clips.length} clip${t.clips.length === 1 ? '' : 's'}` : 'Delete track'}
              </button>
            </div>
          </div>
        </>
      )}
      {t.role === 'voice' && !compact && <Mic size={11} className="text-green-400" aria-label="Voice track" />}
    </div>
  );
}

interface ClipProps {
  doc: VideoDocument; asset?: VideoAsset; track: Track; clip: Clip; pps: number; on: boolean; height: number; urlFor: (p: string) => string; seenFrom: number; seenTo: number;
  down: (e: React.PointerEvent, t: Track, c: Clip, mode: 'move' | 'start' | 'end') => void; pick: (ids: string[]) => void;
}
const same = (a: ClipProps, b: ClipProps) => a.clip === b.clip && a.asset === b.asset && a.pps === b.pps && a.on === b.on && a.height === b.height && a.down === b.down && a.track.locked === b.track.locked && a.track.kind === b.track.kind
  /* Long clips draw only the part in view. */
  && ((a.clip.durationMs / 1000) * a.pps < 1500 || (a.seenFrom === b.seenFrom && a.seenTo === b.seenTo));

const ClipView = memo(function ClipView({ doc, track, clip: c, pps, on, height, down, asset, urlFor, seenFrom, seenTo, pick }: ClipProps) {
  const w = Math.max(6, (c.durationMs / 1000) * pps);
  const name = clipLabel(doc, c);
  const x0 = Math.max(0, (seenFrom - c.startMs / 1000) * pps - 100);
  const x1 = Math.min(w, (seenTo - c.startMs / 1000) * pps + 100);
  const keys = c.keyframes ? [...new Set(c.keyframes.map((k) => k.tMs))] : [];
  const missing = 'assetId' in c && (!asset || (!asset.path && !asset.link && !asset.builtin));
  return (
    <div data-clip-id={c.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`${name}, ${formatTime(c.startMs)} to ${formatTime(clipEndMs(c))}`} title={`${name} · ${(c.durationMs / 1000).toFixed(1)} s`}
      className={`absolute top-[3px] touch-none overflow-hidden rounded border text-white ${TINT[track.kind]} ${on ? 'z-[5] outline outline-2 outline-green-400' : ''} ${track.locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'} ${missing ? 'border-red-500' : ''}`}
      style={{ left: (c.startMs / 1000) * pps, width: w, height }}
      onPointerDown={(e) => down(e, track, c, 'move')}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); pick([c.id]); } }}>
      {asset && !isEmbedAsset(asset) && x1 > x0 && (c.type === 'media' || c.type === 'audio') && <ClipPicture clip={c} asset={asset} pps={pps} x0={x0} x1={x1} height={height} urlFor={urlFor} />}
      <span className="pointer-events-none absolute left-0 right-0 top-0 truncate bg-gradient-to-b from-black/70 to-transparent px-2 pb-1 text-[11px] leading-4">
        {c.groupId ? '⛓ ' : ''}{speedOf(c) !== 1 ? `${speedOf(c)}× ` : ''}{c.type === 'media' && c.reverse ? '◀ ' : ''}{c.type === 'media' && c.freeze ? '❄ ' : ''}{name}
      </span>
      {c.transitionIn && c.transitionIn.type !== 'cut' && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 bg-white/25 [clip-path:polygon(0_0,100%_0,0_100%)]" style={{ width: Math.min(w, (c.transitionIn.ms / 1000) * pps) }} />}
      {c.transitionOut && c.transitionOut.type !== 'cut' && <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 bg-white/25 [clip-path:polygon(0_0,100%_0,100%_100%)]" style={{ width: Math.min(w, (c.transitionOut.ms / 1000) * pps) }} />}
      {keys.map((k) => <span key={k} aria-hidden className="pointer-events-none absolute bottom-0.5 h-1.5 w-1.5 -translate-x-1/2 rotate-45 bg-yellow-300" style={{ left: (k / 1000) * pps }} />)}
      {!track.locked && w > 18 && (['start', 'end'] as const).map((edge) => (
        <span key={edge} aria-hidden data-edge={edge} className={`absolute inset-y-0 w-2.5 cursor-ew-resize ${edge === 'start' ? 'left-0' : 'right-0'} ${on ? 'bg-green-400/70' : 'hover:bg-white/40'}`} onPointerDown={(e) => down(e, track, c, edge)} />
      ))}
    </div>
  );
}, same);

/** Thumbnails for pictures, a wave for sound, drawn for the visible stretch only. */
function ClipPicture({ clip, asset, pps, x0, x1, height, urlFor }: { clip: Extract<Clip, { type: 'media' | 'audio' }>; asset: VideoAsset; pps: number; x0: number; x1: number; height: number; urlFor: (p: string) => string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strip = useFilmstrip(clip.type === 'media' ? asset : undefined, urlFor);
  const wave = useWaveform(asset, urlFor, asset.kind === 'audio' || (asset.kind === 'video' && !(clip.type === 'media' && (clip.freeze || clip.reverse))));
  const w = Math.ceil(x1 - x0);
  const done = strip?.done;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || w <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(w * dpr);
    el.height = Math.round(height * dpr);
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const speed = speedOf(clip);
    const src = (x: number) => { const l = (x / pps) * 1000; return clip.type === 'media' && clip.freeze ? clip.inMs : clip.type === 'media' && clip.reverse ? clip.inMs + (clip.durationMs - l) * speed : clip.inMs + l * speed; };
    if (strip) {
      const tw = (strip.w * height) / strip.h;
      for (let x = Math.floor(x0 / tw) * tw; x < x1; x += tw) {
        const i = strip.count === 1 ? 0 : Math.min(strip.done - 1, Math.max(0, Math.floor(src(x + tw / 2) / strip.stepMs)));
        ctx.drawImage(strip.canvas, i * strip.w, 0, strip.w, strip.h, x - x0, 0, tw, height);
      }
    }
    if (wave) {
      const H = strip ? height * 0.36 : height - 16;
      const mid = strip ? height : 16 + H / 2;
      const vol = Math.min(1.4, clip.volume ?? 1);
      ctx.fillStyle = strip ? 'rgba(110,231,183,.85)' : '#6ee7b7';
      for (let x = 0; x < w; x += 2) {
        const a = Math.floor(src(x0 + x) / PEAK_MS);
        const b = Math.max(a + 1, Math.ceil(src(x0 + x + 2) / PEAK_MS));
        let m = 0;
        for (let i = a; i < b; i++) m = Math.max(m, wave[i] ?? 0);
        const l = ((x0 + x) / pps) * 1000;
        const fade = Math.min(1, clip.fadeInMs ? l / clip.fadeInMs : 1, clip.fadeOutMs ? (clip.durationMs - l) / clip.fadeOutMs : 1);
        const h = Math.max(1, Math.min(H, m * H * vol * Math.max(0, fade)));
        if (strip) ctx.fillRect(x, mid - h, 1.4, h); else ctx.fillRect(x, mid - h / 2, 1.4, h);
      }
    }
  }, [clip, strip, done, wave, pps, x0, x1, w, height]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute top-0" style={{ left: x0, width: w, height }} />;
}
