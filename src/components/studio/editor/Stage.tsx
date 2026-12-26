import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DesignPage } from '../../../lib/studio/designDocument';

/** 'fit' follows the window; a number is screen pixels per design pixel. */
export type Zoom = number | 'fit';
export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 8;
const RULER = 20;

/**
 * The desk the page lies on: zoom, pan, rulers.
 *
 * Zoom is the page's LAYOUT width, not a CSS transform, so every pointer
 * calculation stays right by construction and panning is the scrolling the
 * browser already does. Zooming keeps whatever is under the pointer there.
 */
export default function Stage({ page, zoom, onZoom, rulers, onGuide, onScale, children }: {
  page: DesignPage; zoom: Zoom; onZoom: (z: Zoom) => void; rulers: boolean;
  onGuide: (axis: 'x' | 'y', at: number) => void; onScale: (scale: number) => void; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const [space, setSpace] = useState(false);
  const [pull, setPull] = useState<{ axis: 'x' | 'y'; at: number } | null>(null);
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => setRoom((was) => (was.w === el.clientWidth && was.h === el.clientHeight ? was : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const pad = typeof window !== 'undefined' && window.innerWidth < 640 ? 44 : 100;
  const fit = Math.max(MIN_ZOOM, Math.min((room.w - pad) / page.width, (room.h - pad) / page.height));
  const scale = zoom === 'fit' ? fit : zoom;
  const canvas = () => box.current?.querySelector('[data-testid="design-canvas"] > div')?.getBoundingClientRect() ?? null;

  const scaleRef = useRef(scale); scaleRef.current = scale;
  const zoomAt = useCallback((next: number, x: number, y: number) => {
    const r = canvas();
    if (r?.width) anchor.current = { fx: (x - r.left) / r.width, fy: (y - r.top) / r.height, x, y };
    onZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next)));
  }, [onZoom]);

  const track = useCallback(() => {
    const [r, b] = [canvas(), box.current?.getBoundingClientRect()];
    if (r && b) setOrigin((was) => (was.x === r.left - b.left && was.y === r.top - b.top ? was : { x: r.left - b.left, y: r.top - b.top }));
  }, []);
  useLayoutEffect(() => {
    const [el, r, a] = [box.current, canvas(), anchor.current];
    if (el && r && a) { el.scrollLeft += r.left + a.fx * r.width - a.x; el.scrollTop += r.top + a.fy * r.height - a.y; }
    anchor.current = null;
    track();
  }, [scale, room, page.width, page.height, rulers, track]);
  useEffect(() => onScale(scale), [scale, onScale]);

  /* Ctrl + wheel, trackpad pinch and two fingers all zoom. Not passive: the browser would zoom the site. */
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomAt(scaleRef.current * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.006), e.clientX, e.clientY);
    };
    let pinch: { d: number; s: number } | null = null;
    const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => { if (e.touches.length === 2) pinch = { d: spread(e.touches), s: scaleRef.current }; };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2) { pinch = null; return; }
      e.preventDefault();
      /* The second finger may have landed on something that went away as it did, and so never said it started. */
      if (!pinch) { pinch = { d: spread(e.touches), s: scaleRef.current }; return; }
      zoomAt((pinch.s * spread(e.touches)) / pinch.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
    };
    const end = () => { pinch = null; };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); };
  }, [zoomAt]);

  /* Hold Space, or the middle button, to drag the desk about. */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName) || t.isContentEditable) return;
      e.preventDefault(); setSpace(true);
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setSpace(false); };
    const away = () => setSpace(false);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', away);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', away); };
  }, []);
  const pan = (e: React.PointerEvent) => {
    const el = box.current;
    if (!el || !(space || e.button === 1)) return;
    e.preventDefault(); e.stopPropagation();
    const from = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop };
    const move = (m: PointerEvent) => { el.scrollLeft = from.l - (m.clientX - from.x); el.scrollTop = from.t - (m.clientY - from.y); };
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
  };

  const drawGuide = (axis: 'x' | 'y') => (e: React.PointerEvent) => {
    e.preventDefault();
    const where = (m: { clientX: number; clientY: number }) => { const r = canvas(); return r ? (axis === 'x' ? (m.clientX - r.left) / r.width : (m.clientY - r.top) / r.height) : -1; };
    const move = (m: PointerEvent) => setPull({ axis, at: where(m) });
    const stop = (m: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop);
      setPull(null);
      const at = where(m);
      if (m.type === 'pointerup' && at >= 0 && at <= 1) onGuide(axis, at);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', stop);
  };

  return (
    <div className="relative min-h-0 min-w-0 flex-1 bg-[#0b0c0f]">
      <div ref={box} onScroll={track} onPointerDownCapture={pan} data-testid="stage"
        className={`absolute overflow-auto overscroll-contain ${space ? 'cursor-grab [&_*]:!cursor-grab' : ''}`}
        style={{ inset: rulers ? `${RULER}px 0 0 ${RULER}px` : 0, '--canvas-w': `${Math.max(16, Math.round(page.width * scale))}px` } as React.CSSProperties}>
        {children}
      </div>
      {rulers && (
        <>
          <Ruler axis="x" length={page.width} scale={scale} origin={origin.x} size={room.w} onPointerDown={drawGuide('y')} />
          <Ruler axis="y" length={page.height} scale={scale} origin={origin.y} size={room.h} onPointerDown={drawGuide('x')} />
          <div className="absolute left-0 top-0 bg-[#16181d]" style={{ width: RULER, height: RULER }} />
          {pull && <div aria-hidden className={`pointer-events-none absolute z-10 bg-cyan-400 ${pull.axis === 'x' ? 'bottom-0 top-0 w-px' : 'left-0 right-0 h-px'}`} style={pull.axis === 'x' ? { left: RULER + origin.x + pull.at * page.width * scale } : { top: RULER + origin.y + pull.at * page.height * scale }} />}
        </>
      )}
    </div>
  );
}

function Ruler({ axis, length, scale, origin, size, onPointerDown }: { axis: 'x' | 'y'; length: number; scale: number; origin: number; size: number; onPointerDown: (e: React.PointerEvent) => void }) {
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => s * scale >= 50) ?? 10000;
  const first = Math.floor(-origin / scale / step) * step;
  const marks = Array.from({ length: Math.ceil(size / (step * scale)) + 2 }, (_, i) => first + i * step);
  const across = axis === 'x';
  return (
    <svg role="img" aria-label={`${across ? 'Top' : 'Side'} ruler. Drag from it to add a guide.`} onPointerDown={onPointerDown}
      className={`absolute touch-none bg-[#16181d] text-gray-400 ${across ? 'right-0 top-0 cursor-row-resize' : 'bottom-0 left-0 cursor-col-resize'}`}
      style={across ? { left: RULER, height: RULER, width: size } : { top: RULER, width: RULER, height: size }}>
      <rect {...(across ? { x: origin, y: 0, width: length * scale, height: RULER } : { x: 0, y: origin, width: RULER, height: length * scale })} fill="#22252c" />
      {marks.map((m) => {
        const at = origin + m * scale;
        return across
          ? <g key={m}><line x1={at} x2={at} y1={12} y2={RULER} stroke="currentColor" /><text x={at + 3} y={10} fontSize={9} fill="currentColor">{m}</text></g>
          : <g key={m}><line x1={12} x2={RULER} y1={at} y2={at} stroke="currentColor" /><text x={9} y={at + 3} fontSize={9} fill="currentColor" transform={`rotate(-90 9 ${at + 3})`}>{m}</text></g>;
      })}
    </svg>
  );
}
