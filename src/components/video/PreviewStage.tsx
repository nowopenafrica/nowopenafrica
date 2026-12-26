import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Grid3x3, Maximize, Pause, Play, Repeat, ScanLine, SkipBack, SkipForward } from 'lucide-react';

import { clipEndMs, formatTimecode, isEmbedAsset, videoDurationMs, type Clip, type KeyframeProp, type Transform, type VideoDocument } from '../../lib/studio/videoDocument';
import { clipAtPoint, clipOutlineAt, drawVideoFrame, maskAt, scaledDoc, transformAt } from '../../lib/studio/videoCompositor';
import { expandGroups } from '../../lib/studio/videoArrange';
import { findClip, updateClip } from '../../lib/studio/videoEdit';
import { editValues, hasKeys } from '../../lib/studio/videoKeyframes';
import { simplify } from '../../lib/studio/videoShapes';
import { usePlayhead, type Playhead } from '../../lib/studio/videoPlayhead';
import type { MediaPool } from '../../lib/studio/videoMediaPool';
import EmbedLayer from './EmbedLayer';
import { iconBtn } from './studioUi';

/*
 * The preview: the export's own painter at screen size, and the handles that
 * move, size and turn the selected layer. It repaints only when something
 * changed (an edit, a seek, a file finishing loading), so an idle editor
 * costs nothing.
 */

export type Quality = 'auto' | 'full' | 'half' | 'quarter';
export type StageMode = 'layer' | 'mask' | 'draw-mask';

interface Props {
  doc: VideoDocument;
  playhead: Playhead;
  pool: MediaPool;
  /** Bumped by the pool when a file has loaded or finished seeking. */
  wake: React.MutableRefObject<() => void>;
  playing: boolean;
  setPlaying: (on: boolean) => void;
  onSeek: (ms: number) => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onLive: (doc: VideoDocument) => void;
  onCommit: (base: VideoDocument) => void;
  mode: StageMode;
  onModeDone: () => void;
  onEditWords: () => void;
  onEmbedDuration: (assetId: string, ms: number) => void;
  compact?: boolean;
}

type Drag =
  | { kind: 'move'; base: VideoDocument; x0: number; y0: number; moved: boolean }
  | { kind: 'size'; base: VideoDocument; x0: number; y0: number; sx: number; sy: number; moved: boolean }
  | { kind: 'turn'; base: VideoDocument; moved: boolean }
  | { kind: 'draw'; points: [number, number][] };

const SCALE: Record<Exclude<Quality, 'auto'>, number> = { full: 1, half: 0.5, quarter: 0.25 };
const HANDLES: [number, number, string][] = [[-1, -1, 'nwse-resize'], [0, -1, 'ns-resize'], [1, -1, 'nesw-resize'], [1, 0, 'ew-resize'], [1, 1, 'nwse-resize'], [0, 1, 'ns-resize'], [-1, 1, 'nesw-resize'], [-1, 0, 'ew-resize']];

export default function PreviewStage(p: Props) {
  const { doc, playhead, pool, playing } = p;
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ w: 640, h: 480 });
  const [zoom, setZoom] = useState(0);
  const [quality, setQuality] = useState<Quality>('auto');
  const [safe, setSafe] = useState(false);
  const [grid, setGrid] = useState(false);
  const [loop, setLoop] = useState(false);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [drawn, setDrawn] = useState<[number, number][]>([]);
  const drag = useRef<Drag | null>(null);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = Math.max(0.02, Math.min((room.w - 24) / doc.width, (room.h - 24) / doc.height));
  const scale = zoom || fit;
  const W = Math.round(doc.width * scale);
  const H = Math.round(doc.height * scale);

  // ── painting ───────────────────────────────────────────────────────────
  const live = useRef({ doc, playing, W, quality, loop, setPlaying: p.setPlaying });
  live.current = { doc, playing, W, quality, loop, setPlaying: p.setPlaying };
  const dirty = useRef(true);
  const { wake } = p;
  useEffect(() => { dirty.current = true; }, [doc, W, quality, playing]);
  useEffect(() => {
    wake.current = () => { dirty.current = true; };
    const off = playhead.subscribe(() => { dirty.current = true; });
    void document.fonts?.ready.then(() => { dirty.current = true; });
    const fonts = () => { dirty.current = true; };
    document.fonts?.addEventListener?.('loadingdone', fonts);
    let raf = 0;
    let last = performance.now();
    let slow = 0;
    let cut = 1;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const s = live.current;
      const gone = Math.min(250, now - last);
      last = now;
      if (s.playing) {
        const end = videoDurationMs(s.doc);
        let next = playhead.ms + gone;
        if (next >= end) { if (s.loop && end > 0) next = 0; else { next = end; s.setPlaying(false); } }
        playhead.set(next);
      } else cut = 1;
      if (!dirty.current && !s.playing) return;
      dirty.current = false;
      const el = canvas.current;
      const ctx = el?.getContext('2d');
      if (!el || !ctx) return;
      pool.sync(s.doc, playhead.ms, s.playing);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const want = Math.min(1, (s.W * dpr) / s.doc.width) * (s.quality === 'auto' ? cut : SCALE[s.quality]);
      const small = scaledDoc(s.doc, want);
      if (el.width !== small.width || el.height !== small.height) { el.width = small.width; el.height = small.height; }
      const t0 = performance.now();
      /* The very end shows the last frame, not black. */
      drawVideoFrame(ctx, small, Math.min(playhead.ms, Math.max(0, videoDurationMs(s.doc) - 1)), { media: pool.media, hole: (id) => isEmbedAsset(s.doc.assets[id]) });
      if (s.playing && s.quality === 'auto') {
        slow = slow * 0.9 + (performance.now() - t0) * 0.1;
        if (slow > 14 && cut > 0.4) { cut *= 0.75; slow = 6; }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); off(); document.fonts?.removeEventListener?.('loadingdone', fonts); };
  }, [playhead, pool, wake]);

  // ── handles ────────────────────────────────────────────────────────────
  const one = p.selected.length === 1 ? findClip(doc, p.selected[0]) : null;
  const at = (e: { clientX: number; clientY: number }) => { const r = frame.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };

  const boxIn = useCallback((d: VideoDocument, id: string) => {
    const c = findClip(d, id)?.clip;
    if (!c || !('transform' in c)) return null;
    const t = transformAt(c, playhead.ms - c.startMs);
    if (p.mode === 'mask' && c.mask) {
      const m = maskAt(c, c.mask, playhead.ms - c.startMs);
      return { x: t.x + m.x * t.w, y: t.y + m.y * t.h, w: m.w * t.w, h: m.h * t.h, rotation: m.rotation, mask: t };
    }
    return { ...t, mask: null };
  }, [playhead, p.mode]);

  const write = (base: VideoDocument, id: string, box: { x: number; y: number; w: number; h: number; rotation: number }, textScale = 1): VideoDocument => {
    const c = findClip(base, id)!.clip;
    const local = playhead.ms - c.startMs;
    const was = boxIn(base, id)!;
    const vals: Partial<Record<KeyframeProp, number>> = {};
    if (was.mask) {
      const t = was.mask;
      Object.assign(vals, { 'mask.x': (box.x - t.x) / t.w, 'mask.y': (box.y - t.y) / t.h, 'mask.w': box.w / t.w, 'mask.h': box.h / t.h, 'mask.rotation': box.rotation });
    } else for (const k of ['x', 'y', 'w', 'h', 'rotation'] as const) if (box[k] !== was[k]) vals[k] = box[k];
    let next = editValues(base, id, vals, local);
    if (textScale !== 1 && c.type === 'text' && !was.mask) next = updateClip(next, id, { style: { ...c.style, size: Math.min(0.6, Math.max(0.008, c.style.size * textScale)) } } as never);
    return next;
  };

  const begin = (e: React.PointerEvent, d: Drag) => { e.stopPropagation(); area.current?.setPointerCapture(e.pointerId); drag.current = d; };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const q = at(e);
    if (p.mode === 'draw-mask') { begin(e, { kind: 'draw', points: [[q.x, q.y]] }); return; }
    if (playing) p.setPlaying(false);
    const cur = one && boxIn(doc, one.clip.id);
    const inside = cur && Math.abs(q.x - cur.x - cur.w / 2) < cur.w / 2 && Math.abs(q.y - cur.y - cur.h / 2) < cur.h / 2;
    const hit = clipAtPoint(doc, playhead.ms, q.x, q.y);
    if (p.mode === 'mask' && inside) { begin(e, { kind: 'move', base: doc, x0: e.clientX, y0: e.clientY, moved: false }); return; }
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    let ids = p.selected;
    if (hit) {
      const family = expandGroups(doc, [hit.clip.id]);
      if (add) ids = ids.includes(hit.clip.id) ? ids.filter((i) => !family.includes(i)) : [...ids, ...family];
      else if (!ids.includes(hit.clip.id)) ids = family;
    } else if (!add) ids = [];
    if (ids !== p.selected) p.onSelect(ids);
    if (hit && ids.length) begin(e, { kind: 'move', base: doc, x0: e.clientX, y0: e.clientY, moved: false });
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'draw') { const q = at(e); d.points.push([q.x, q.y]); setDrawn(d.points.slice()); return; }
    if (d.kind !== 'turn' && !d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return;
    d.moved = true;
    if (d.kind === 'move') {
      let dx = (e.clientX - d.x0) / W;
      let dy = (e.clientY - d.y0) / H;
      if (e.shiftKey) { if (Math.abs(dx * W) > Math.abs(dy * H)) dy = 0; else dx = 0; }
      const ids = p.selected.filter((id) => { const r = findClip(d.base, id); return r && !r.track.locked && playhead.ms >= r.clip.startMs && playhead.ms < clipEndMs(r.clip); });
      const lead = ids.map((id) => boxIn(d.base, id)).find(Boolean);
      const hint = { x: null as number | null, y: null as number | null };
      if (lead && !e.altKey) {
        const others = d.base.tracks.flatMap((t) => (t.hidden ? [] : t.clips)).filter((c) => !ids.includes(c.id)).map((c) => clipOutlineAt(c, playhead.ms)).filter((b): b is NonNullable<typeof b> => !!b && !b.rotation);
        const near = (pos: number, size: number, marks: number[], px: number) => {
          let best = { by: 0, gap: 7 / px, mark: null as number | null };
          for (const m of marks) for (const off of [0, size / 2, size]) { const gap = m - (pos + off); if (Math.abs(gap) < best.gap) best = { by: gap, gap: Math.abs(gap), mark: m }; }
          return best;
        };
        const sx = near(lead.x + dx, lead.w, [0, 0.5, 1, 0.05, 0.95, ...others.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w])], W);
        const sy = near(lead.y + dy, lead.h, [0, 0.5, 1, 0.05, 0.95, ...others.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h])], H);
        dx += sx.by; dy += sy.by; hint.x = sx.mark; hint.y = sy.mark;
      }
      setGuides(hint);
      p.onLive(ids.reduce((acc, id) => { const b = boxIn(d.base, id); return b ? write(acc, id, { ...b, x: b.x + dx, y: b.y + dy }) : acc; }, d.base));
      return;
    }
    const id = p.selected[0];
    const b = boxIn(d.base, id);
    if (!b) return;
    if (d.kind === 'turn') {
      const r = frame.current!.getBoundingClientRect();
      let a = (Math.atan2(e.clientY - r.top - (b.y + b.h / 2) * H, e.clientX - r.left - (b.x + b.w / 2) * W) * 180) / Math.PI + 90;
      if (a > 180) a -= 360;
      const mark = Math.round(a / 45) * 45;
      if (e.shiftKey ? true : Math.abs(a - mark) < 4) a = e.shiftKey ? Math.round(a / 15) * 15 : mark;
      p.onLive(write(d.base, id, { ...b, rotation: Math.round(a * 10) / 10 }));
      return;
    }
    /* Work in the layer's own turned axes, in pixels, so a rotated layer sizes the way it looks. */
    const rad = (b.rotation * Math.PI) / 180;
    const [mx, my] = [e.clientX - d.x0, e.clientY - d.y0];
    const lx = mx * Math.cos(rad) + my * Math.sin(rad);
    const ly = -mx * Math.sin(rad) + my * Math.cos(rad);
    const from = e.altKey ? 2 : 1;
    const [w0, h0] = [b.w * W, b.h * H];
    let w = Math.max(12, w0 + d.sx * lx * from);
    let h = Math.max(12, h0 + d.sy * ly * from);
    const clip = findClip(d.base, id)!.clip;
    const corner = d.sx !== 0 && d.sy !== 0;
    const keep = corner && p.mode !== 'mask' && !e.shiftKey;
    if (keep) { const k = Math.max(w / w0, h / h0); w = w0 * k; h = h0 * k; }
    const [ox, oy] = e.altKey ? [0, 0] : [(d.sx * (w - w0)) / 2, (d.sy * (h - h0)) / 2];
    const cx = (b.x + b.w / 2) * W + ox * Math.cos(rad) - oy * Math.sin(rad);
    const cy = (b.y + b.h / 2) * H + ox * Math.sin(rad) + oy * Math.cos(rad);
    p.onLive(write(d.base, id, { x: (cx - w / 2) / W, y: (cy - h / 2) / H, w: w / W, h: h / H, rotation: b.rotation }, keep && clip.type === 'text' ? w / w0 : 1));
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setGuides({ x: null, y: null });
    if (!d) return;
    if (d.kind === 'draw') {
      setDrawn([]);
      const b = one && boxIn(doc, one.clip.id);
      const pts = simplify(d.points);
      if (one && b && pts.length >= 3) {
        const [x0, x1] = [Math.min(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[0]))];
        const [y0, y1] = [Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[1]))];
        if (x1 - x0 > 0.01 && y1 - y0 > 0.01) {
          const t = transformAt(one.clip as Clip & { transform: Transform }, playhead.ms - one.clip.startMs);
          p.onLive(updateClip(doc, one.clip.id, { mask: { feather: one.clip.mask?.feather ?? 0, invert: one.clip.mask?.invert, kind: 'free', rotation: 0, x: (x0 - t.x) / t.w, y: (y0 - t.y) / t.h, w: (x1 - x0) / t.w, h: (y1 - y0) / t.h, points: pts.map(([x, y]) => [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)]) } }));
          p.onCommit(doc);
        }
      }
      p.onModeDone();
      return;
    }
    if (d.moved) p.onCommit(d.base);
  };

  const full = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void area.current?.parentElement?.requestFullscreen?.(); };
  const step = (n: number) => p.onSeek(Math.round((Math.round((playhead.ms * doc.fps) / 1000) + n) * 1000) / doc.fps);
  const tall = doc.height > doc.width * 1.2;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b0c0f]">
      <div ref={area} className={`relative grid min-h-0 flex-1 touch-none place-items-center ${zoom ? 'overflow-auto' : 'overflow-hidden'}`} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerDown={(e) => { if (e.target === e.currentTarget && p.mode !== 'draw-mask') p.onSelect([]); }}>
        <div ref={frame} className={`relative m-3 bg-black shadow-[0_0_0_1px_rgba(255,255,255,.12)] ${p.mode === 'draw-mask' ? 'cursor-crosshair' : ''}`} style={{ width: W, height: H }} onPointerDown={onDown}
          onDoubleClick={() => { if (one?.clip.type === 'text') p.onEditWords(); }}>
          {Object.values(doc.assets).some(isEmbedAsset) && <Embeds doc={doc} playhead={playhead} playing={playing} onDuration={p.onEmbedDuration} />}
          <canvas ref={canvas} data-testid="preview-canvas" aria-label={`Preview of ${doc.title}, ${doc.width} by ${doc.height}`} className="absolute inset-0 h-full w-full" />
          {grid && <div aria-hidden className="pointer-events-none absolute inset-0 opacity-50" style={{ backgroundImage: 'linear-gradient(#fff8 1px,transparent 1px),linear-gradient(90deg,#fff8 1px,transparent 1px)', backgroundSize: '33.333% 33.333%', backgroundPosition: '-1px -1px' }} />}
          {safe && (tall ? (
            <div aria-hidden className="pointer-events-none absolute border border-dashed border-yellow-300" style={{ left: '4%', right: '14%', top: '10%', bottom: '20%' }}><span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] text-yellow-200">Clear of app buttons</span></div>
          ) : (
            <><div aria-hidden className="pointer-events-none absolute inset-[5%] border border-dashed border-yellow-300" /><div aria-hidden className="pointer-events-none absolute inset-[10%] border border-dashed border-yellow-300/60" /></>
          ))}
          {guides.x !== null && <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-green-400" style={{ left: `${guides.x * 100}%` }} />}
          {guides.y !== null && <span aria-hidden className="pointer-events-none absolute inset-x-0 h-px bg-green-400" style={{ top: `${guides.y * 100}%` }} />}
          {drawn.length > 1 && <svg aria-hidden viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full"><polyline points={drawn.map((q) => q.join(',')).join(' ')} fill="rgba(74,222,128,.2)" stroke="#4ade80" strokeWidth={2} vectorEffect="non-scaling-stroke" /></svg>}
          {!playing && p.mode !== 'draw-mask' && p.selected.map((id) => (
            <Outline key={id} doc={doc} id={id} playhead={playhead} boxIn={boxIn} solo={p.selected.length === 1} touch={p.compact}
              onSize={(e, sx, sy) => begin(e, { kind: 'size', base: doc, x0: e.clientX, y0: e.clientY, sx, sy, moved: false })} onTurn={(e) => begin(e, { kind: 'turn', base: doc, moved: false })} />
          ))}
        </div>
        {p.mode !== 'layer' && <p className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-black/80 px-3 py-1 text-xs text-white">{p.mode === 'mask' ? 'Moving the mask' : 'Draw round what should stay'}</p>}
      </div>
      <div className="flex h-11 shrink-0 items-center gap-0.5 border-t border-white/10 bg-[#16181d] px-2 text-xs text-gray-300">
        <Clock doc={doc} playhead={playhead} />
        <div className="flex flex-1 items-center justify-center gap-0.5">
          <button type="button" className={iconBtn} aria-label="Go to start" title="Go to start (Home)" onClick={() => p.onSeek(0)}><SkipBack size={16} /></button>
          <button type="button" className={iconBtn} aria-label="Back one frame" title="Back one frame (←)" onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <button type="button" className="mx-1 grid h-9 w-9 place-items-center rounded-full bg-green-600 text-white hover:bg-green-500" aria-label={playing ? 'Pause' : 'Play'} title="Play or pause (Space)" onClick={() => p.setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} className="ml-0.5" />}</button>
          <button type="button" className={iconBtn} aria-label="Forward one frame" title="Forward one frame (→)" onClick={() => step(1)}><ChevronRight size={18} /></button>
          <button type="button" className={iconBtn} aria-label="Go to end" title="Go to end (End)" onClick={() => p.onSeek(videoDurationMs(doc))}><SkipForward size={16} /></button>
          {!p.compact && <button type="button" className={`${iconBtn} ${loop ? 'text-green-400' : ''}`} aria-pressed={loop} aria-label="Loop" title="Play again from the start at the end" onClick={() => setLoop(!loop)}><Repeat size={15} /></button>}
        </div>
        <div className="flex items-center gap-0.5">
          {!p.compact && (
            <>
              <button type="button" className={`${iconBtn} ${safe ? 'text-green-400' : ''}`} aria-pressed={safe} aria-label="Safe areas" title="Safe areas" onClick={() => setSafe(!safe)}><ScanLine size={15} /></button>
              <button type="button" className={`${iconBtn} ${grid ? 'text-green-400' : ''}`} aria-pressed={grid} aria-label="Grid" title="Grid" onClick={() => setGrid(!grid)}><Grid3x3 size={15} /></button>
              <select aria-label="Preview quality" title="Preview only. The export is always full quality." className="h-8 rounded-md border border-white/15 bg-[#16181d] px-1" value={quality} onChange={(e) => setQuality(e.target.value as Quality)}>
                <option value="auto">Auto</option><option value="full">Full</option><option value="half">Half</option><option value="quarter">Quarter</option>
              </select>
              <select aria-label="Preview zoom" className="h-8 rounded-md border border-white/15 bg-[#16181d] px-1" value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
                <option value={0}>Fit</option>{[0.25, 0.5, 0.75, 1, 1.5, 2].map((z) => <option key={z} value={z}>{z * 100}%</option>)}
              </select>
            </>
          )}
          <button type="button" className={iconBtn} aria-label="Full screen" title="Full screen" onClick={full}><Maximize size={15} /></button>
        </div>
      </div>
    </div>
  );
}

function Embeds({ doc, playhead, playing, onDuration }: { doc: VideoDocument; playhead: Playhead; playing: boolean; onDuration: Props['onEmbedDuration'] }) {
  return <EmbedLayer doc={doc} ms={usePlayhead(playhead, 100)} playing={playing} onDuration={onDuration} />;
}

function Clock({ doc, playhead }: { doc: VideoDocument; playhead: Playhead }) {
  const ms = usePlayhead(playhead, 1000 / doc.fps);
  return <span className="w-28 shrink-0 tabular-nums sm:w-44" data-testid="timecode">{formatTimecode(ms + 0.01, doc.fps)}<span className="hidden text-gray-500 sm:inline"> / {formatTimecode(videoDurationMs(doc), doc.fps)}</span></span>;
}

function Outline({ doc, id, playhead, boxIn, solo, touch, onSize, onTurn }: {
  doc: VideoDocument; id: string; playhead: Playhead; solo: boolean; touch?: boolean;
  boxIn: (d: VideoDocument, id: string) => { x: number; y: number; w: number; h: number; rotation: number; mask: unknown } | null;
  onSize: (e: React.PointerEvent, sx: number, sy: number) => void; onTurn: (e: React.PointerEvent) => void;
}) {
  const ms = usePlayhead(playhead);
  const r = findClip(doc, id);
  if (!r || r.clip.type === 'audio' || r.clip.type === 'adjustment' || ms < r.clip.startMs || ms >= clipEndMs(r.clip)) return null;
  const b = boxIn(doc, id) ?? { x: 0, y: 0, w: 1, h: 1, rotation: 0, mask: null };
  const can = solo && 'transform' in r.clip && !r.track.locked && !r.track.hidden;
  const animated = 'transform' in r.clip && (['x', 'y', 'w', 'h', 'rotation'] as const).some((k) => hasKeys(r.clip, k));
  const s = touch ? 20 : 11;
  return (
    <div data-testid="selection-box" className={`pointer-events-none absolute border-2 ${b.mask ? 'border-dashed border-yellow-300' : animated ? 'border-yellow-300' : 'border-green-400'}`}
      style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, transform: b.rotation ? `rotate(${b.rotation}deg)` : undefined }}>
      {can && HANDLES.map(([sx, sy, cursor]) => (
        <span key={`${sx}${sy}`} data-handle={`${sx},${sy}`} className="pointer-events-auto absolute touch-none rounded-sm border border-black/60 bg-white" onPointerDown={(e) => onSize(e, sx, sy)}
          style={{ width: s, height: s, left: `calc(${(sx + 1) * 50}% - ${s / 2}px)`, top: `calc(${(sy + 1) * 50}% - ${s / 2}px)`, cursor }} />
      ))}
      {can && <span data-handle="turn" title="Turn" className="pointer-events-auto absolute left-1/2 touch-none cursor-grab rounded-full border border-black/60 bg-white" onPointerDown={onTurn} style={{ width: s + 2, height: s + 2, marginLeft: -(s + 2) / 2, ...(b.y < 0.06 ? { bottom: -30 } : { top: -30 }) }} />}
    </div>
  );
}
