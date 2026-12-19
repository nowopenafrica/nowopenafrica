import { useCallback, useEffect, useState, type RefObject } from 'react';

import type { Corner, Quad } from '../../lib/promote/surface';

const HANDLES: (keyof Quad)[] = ['tl', 'tr', 'br', 'bl'];
const HANDLE_LABEL: Record<keyof Quad, string> = {
  tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left',
};

/**
 * Four draggable corners and the outline between them, laid over a frame.
 *
 * Corners are fractions of the frame, so the frame must show the picture at
 * exactly its own shape (see FullPhoto / the preview's photo frame): a
 * fraction of a cropped box is a fraction of a different picture.
 *
 * Pointer drag, plus arrow keys on a focused handle (shift for bigger
 * steps), because a corner is a position and a mouse is not the only way to
 * give one. The whole board can also be dragged by its middle.
 */
export default function CornerHandles({
  frameRef,
  quad,
  onQuad,
}: {
  frameRef: RefObject<HTMLDivElement>;
  quad: Quad;
  onQuad: (q: Quad) => void;
}) {
  const [dragging, setDragging] = useState<keyof Quad | 'all' | null>(null);
  const [grab, setGrab] = useState<{ x: number; y: number; quad: Quad } | null>(null);

  const toFraction = useCallback((clientX: number, clientY: number): Corner | null => {
    const box = frameRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return null;
    return {
      x: Math.min(1, Math.max(0, (clientX - box.left) / box.width)),
      y: Math.min(1, Math.max(0, (clientY - box.top) / box.height)),
    };
  }, [frameRef]);

  useEffect(() => {
    if (!dragging) return undefined;
    const move = (e: PointerEvent) => {
      e.preventDefault();
      const at = toFraction(e.clientX, e.clientY);
      if (!at) return;
      if (dragging === 'all') {
        if (!grab) return;
        const pts = HANDLES.map((h) => grab.quad[h]);
        /* Clamp the move so no corner leaves the photo. */
        const dx = Math.min(1 - Math.max(...pts.map((p) => p.x)), Math.max(-Math.min(...pts.map((p) => p.x)), at.x - grab.x));
        const dy = Math.min(1 - Math.max(...pts.map((p) => p.y)), Math.max(-Math.min(...pts.map((p) => p.y)), at.y - grab.y));
        const shift = (c: Corner) => ({ x: c.x + dx, y: c.y + dy });
        onQuad({ tl: shift(grab.quad.tl), tr: shift(grab.quad.tr), br: shift(grab.quad.br), bl: shift(grab.quad.bl) });
        return;
      }
      onQuad({ ...quad, [dragging]: at });
    };
    const up = () => { setDragging(null); setGrab(null); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [dragging, grab, onQuad, quad, toFraction]);

  const nudge = (corner: keyof Quad, dx: number, dy: number) => {
    const c = quad[corner];
    onQuad({
      ...quad,
      [corner]: { x: Math.min(1, Math.max(0, c.x + dx)), y: Math.min(1, Math.max(0, c.y + dy)) },
    });
  };

  const points = HANDLES.map((h) => `${quad[h].x * 100},${quad[h].y * 100}`).join(' ');

  return (
    <>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ touchAction: 'none' }}>
        <polygon
          points={points}
          fill="rgba(34,211,238,0.08)"
          stroke="#22d3ee"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          style={{ cursor: dragging === 'all' ? 'grabbing' : 'move' }}
          onPointerDown={(e) => {
            const at = toFraction(e.clientX, e.clientY);
            if (!at) return;
            e.preventDefault();
            setGrab({ ...at, quad });
            setDragging('all');
          }}
        >
          <title>Drag to move the whole board area</title>
        </polygon>
      </svg>
      {HANDLES.map((h) => (
        <button
          key={h}
          type="button"
          aria-label={`${HANDLE_LABEL[h]} corner of the board area`}
          onPointerDown={(e) => { e.preventDefault(); setDragging(h); }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 0.02 : 0.002;
            const moves: Record<string, [number, number]> = {
              ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
            };
            const m = moves[e.key];
            if (m) { e.preventDefault(); nudge(h, m[0], m[1]); }
          }}
          className="absolute z-10 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-cyan-400 text-[9px] font-bold text-gray-900 shadow-lg ring-2 ring-white focus:outline-none focus:ring-4 focus:ring-cyan-300"
          style={{ left: `${quad[h].x * 100}%`, top: `${quad[h].y * 100}%`, cursor: dragging === h ? 'grabbing' : 'grab', touchAction: 'none' }}
        >
          {h.toUpperCase()}
        </button>
      ))}
    </>
  );
}
