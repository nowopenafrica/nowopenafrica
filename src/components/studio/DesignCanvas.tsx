import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { DesignObject, DesignPage, ImageObject, TextObject } from '../../lib/studio/designDocument';
import {
  angleTo, HANDLES, hitTest, pageAspect, pxToNorm, resizeOnPage, rotateAround, snapAngle, withObject, type Handle,
} from '../../lib/studio/editorGeometry';
import { expandSelection } from '../../lib/studio/groups';
import { ancestorsOf, inherited, unitAt } from '../../lib/studio/hierarchy';
import { moveSelection, outerBounds, rotateSelection, scaleSelection, toggleSelection } from '../../lib/studio/selection';
import { snapGaps, snapMove, snapTargets, type Gap, type Guide } from '../../lib/studio/snapping';
import { readCrop } from '../../lib/studio/appearance';
import { mainColour } from '../../lib/studio/paint';
import { pathData, simplify, smoothPath } from '../../lib/studio/vectorPath';
import DesignSurface from './DesignSurface';
import { textCss } from './textDrawing';
import {
  dragHasImage, dropHint, imageFilesFrom, replaceTargetId, type DropHint,
} from '../../lib/studio/dropImage';

/**
 * The editing surface.
 *
 * ── WHY DOM AND NOT CANVAS ───────────────────────────────────────────────
 *
 * The text on this canvas is real text: selectable, translatable, and
 * readable by a screen reader. Canvas text is pixels, and an editor whose
 * content is invisible to assistive technology fails at the first object.
 * See lib/studio/designDocument.ts for the full engine decision.
 *
 * ── WHAT THIS COMPONENT OWNS ─────────────────────────────────────────────
 *
 * Pointer handling and the marks drawn over the page. The page itself is
 * DesignSurface, shared with the exporter so a downloaded file cannot differ
 * from the screen. The marks sit in a layer ABOVE the page rather than inside
 * it: the page clips what hangs off it, and handles clipped with it could not
 * be reached.
 *
 * Every gesture is worked out from the page as it was when the gesture began,
 * never from the last move, so snapping cannot make things drift.
 */

/*
 * Pointer capture keeps a drag alive when the pointer leaves the element. It
 * THROWS when the pointer is no longer active, and an exception here would
 * abort the drag, so losing capture must never cost the gesture.
 */
function capture(el: Element, pointerId: number, take: boolean): void {
  try {
    if (take) el.setPointerCapture?.(pointerId);
    else el.releasePointerCapture?.(pointerId);
  } catch {
    /* The drag still works; it just stops tracking outside the element. */
  }
}

export type CanvasTool = 'select' | 'draw' | 'mask';
export const ITEM_MIME = 'application/x-nowopen-design-item';

interface Props {
  page: DesignPage;
  /** Selected things that draw. Groups are never in here: see hierarchy.ts. */
  selectedIds: string[];
  /** The group that has been opened, if any. */
  scope: string | null;
  onSelect: (ids: string[], scope: string | null) => void;
  onChange: (page: DesignPage) => void;
  /** Called BEFORE the first change of a gesture, so undo returns to what preceded it. */
  onGestureStart: () => void;
  onCommit: () => void;
  /** The gesture turned out to be something else, such as a pinch: put back what it changed. */
  onGestureCancel: () => void;
  accent: string;
  tool?: CanvasTool;
  ink?: { colour: string; width: number };
  /** A finished line, in 0..1 page space already smoothed, on a page.width by page.height sheet. */
  onDrawn?: (points: [number, number][], tool: CanvasTool) => void;
  editingId: string | null;
  onEdit: (id: string | null) => void;
  croppingId: string | null;
  onCrop: (id: string | null) => void;
  /** Words were typed: the box may need to grow. */
  onTyped?: () => void;
  onMenu?: (at: { x: number; y: number }, hit: string | null) => void;
  snap: boolean;
  /** Grid step in page pixels, 0 for none. */
  grid: number;
  margins: boolean;
  lockRatio: boolean;
  /** Drops from a panel. */
  onDropItem?: (data: string, at: { x: number; y: number }, overImageId: string | null) => void;
  /**
   * A picture was dropped. `overImageId` is the picture it landed on, if any:
   * a non-null id means REPLACE, keeping that frame; null means add at `at`.
   */
  onDropFiles?: (files: File[], at: { x: number; y: number }, overImageId: string | null) => void;
}

const SVG_TYPE = 'image/svg+xml';

/** Screen pixels a finger needs to take hold of something, and the size of one handle's target. */
const FINGER = 44;
const GRIP = 36;
/** Two taps this close in time and place are a double tap. */
const TAP_MS = 400;
const TAP_PX = 28;
const underFinger = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

interface Point { nx: number; ny: number }
type Drag = { from: Point; page: DesignPage; moved: boolean } & (
  | { kind: 'move'; beside?: boolean }
  | { kind: 'resize'; handle: Handle }
  | { kind: 'rotate' }
  | { kind: 'crop'; id: string }
  | { kind: 'marquee'; to: Point; keep: string[] }
  | { kind: 'draw'; points: [number, number][] }
  | { kind: 'guide'; axis: 'x' | 'y'; index: number }
);

export default function DesignCanvas(props: Props) {
  const {
    page, selectedIds, scope, onSelect, onChange, onGestureStart, onCommit, onGestureCancel, accent, tool = 'select', ink, onDrawn,
    editingId, onEdit, croppingId, onCrop, onTyped, onMenu, snap, grid, margins, lockRatio, onDropItem, onDropFiles,
  } = props;
  const surface = useRef<HTMLDivElement | null>(null);
  const desk = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const before = useRef<{ ids: string[]; scope: string | null }>({ ids: [], scope: null });
  /* A ref as well as state: on a slow phone the next finger can arrive before the last move has been drawn. */
  const moved = useRef(false);
  const tap = useRef({ at: 0, x: 0, y: 0, opened: 0 });

  const aspect = pageAspect(page);
  const shown = useMemo(() => inherited(page), [page]);
  const selected = shown.objects.filter((o) => selectedIds.includes(o.id));
  const free = selected.filter((o) => !o.locked).map((o) => o.id);
  const single = selected.length === 1 ? selected[0] : null;
  const locked = selected.length > 0 && free.length === 0;

  /** Pointer position in the document's 0..1 space. */
  const pointAt = useCallback((clientX: number, clientY: number): Point | null => {
    const r = surface.current?.getBoundingClientRect();
    return r && r.width ? { nx: pxToNorm(clientX - r.left, r.width), ny: pxToNorm(clientY - r.top, r.height) } : null;
  }, []);
  const size = () => { const r = surface.current?.getBoundingClientRect(); return { pageW: r?.width ?? 0, pageH: r?.height ?? 0 }; };
  const lines = () => ({
    linesX: [...(page.guides?.x ?? []), ...(grid ? steps(page.width, grid) : [])],
    linesY: [...(page.guides?.y ?? []), ...(grid ? steps(page.height, grid) : [])],
  });

  const begin = (e: React.PointerEvent, d: Drag) => {
    if (desk.current) capture(desk.current, e.pointerId, true);
    moved.current = false;
    setDrag(d);
  };
  const pick = (id: string, at: string | null) => expandSelection(page, [id], at);
  /** Clicking outside an opened group closes it. */
  const scopeFor = (id: string) => (scope && ancestorsOf(page, id).some((g) => g.id === scope) ? scope : null);

  /** Drop the gesture as if it had never begun. */
  const abandon = () => {
    if (drag && moved.current && drag.kind !== 'marquee' && drag.kind !== 'draw') onGestureCancel();
    setDrag(null); setGuides([]); setGaps([]); setNote(null);
  };
  /* A second finger means a pinch, whatever the first one landed on. Caught on the way down so a handle cannot take it. */
  const onFinger = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (e.isPrimary) { before.current = { ids: selectedIds, scope }; return; }
    e.stopPropagation();
    tap.current.at = 0;
    if (!drag) return;
    abandon();
    onSelect(before.current.ids, before.current.scope);
  };
  /** Whether a finger is on, or just beside, the selection when that is too small to hit. */
  const nearSelection = (p: Point) => {
    const box = selected.length > 1 ? outerBounds(page, selectedIds) : single;
    const { pageW, pageH } = size();
    if (!box || !free.length || (box.w * pageW >= FINGER && box.h * pageH >= FINGER)) return false;
    const turn = selected.length > 1 ? 0 : single?.rotation ?? 0;
    const d = rotateAround((p.nx - box.x - box.w / 2) * pageW, (p.ny - box.y - box.h / 2) * pageH, 0, 0, -turn);
    return Math.abs(d.x) <= Math.max(FINGER, box.w * pageW) / 2 && Math.abs(d.y) <= Math.max(FINGER, box.h * pageH) / 2;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const p = pointAt(e.clientX, e.clientY);
    if (!p) return;
    if (editingId) { onEdit(null); }
    const from = { from: p, page, moved: false };
    if (tool !== 'select') { e.preventDefault(); begin(e, { ...from, kind: 'draw', points: [[p.nx, p.ny]] }); return; }

    const hit = hitTest(page, p.nx, p.ny);
    if (croppingId) {
      if (hit?.id === croppingId) { e.preventDefault(); begin(e, { ...from, kind: 'crop', id: croppingId }); return; }
      onCrop(null);
    }
    if (e.pointerType === 'touch' && !(hit && selectedIds.includes(hit.id)) && nearSelection(p)) {
      e.preventDefault(); begin(e, { ...from, kind: 'move', beside: true }); return;
    }
    if (!hit) {
      /* A finger on empty space scrolls; a mouse draws a selection box. */
      if (!e.shiftKey) onSelect([], null);
      if (e.pointerType !== 'touch') begin(e, { ...from, kind: 'marquee', to: p, keep: e.shiftKey ? selectedIds : [] });
      return;
    }

    const within = scopeFor(hit.id);
    const ids = pick(hit.id, within);
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      const has = ids.every((i) => selectedIds.includes(i));
      onSelect(ids.reduce((acc, i) => (acc.includes(i) === has ? toggleSelection(acc, i, true) : acc), selectedIds), within);
      return;
    }
    /* Pressing something already selected keeps the whole selection, so it can be dragged. */
    if (!selectedIds.includes(hit.id)) onSelect(ids, within);
    e.preventDefault();
    begin(e, { ...from, kind: 'move' });
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    /* Browsers that also report a finger's double tap as a double click must not open things twice. */
    if (Date.now() - tap.current.opened < 700) return;
    openAt(e);
  };
  const openAt = (e: { clientX: number; clientY: number }) => {
    const p = pointAt(e.clientX, e.clientY);
    const hit = p && tool === 'select' ? hitTest(page, p.nx, p.ny) : null;
    if (!hit) return;
    const within = scopeFor(hit.id);
    const unit = unitAt(page, hit.id, within);
    if (unit !== hit.id) { onSelect(pick(hit.id, unit), unit); return; }
    if (hit.type === 'text') { onSelect([hit.id], within); onEdit(hit.id); }
    else if (hit.type === 'image') { onSelect([hit.id], within); onCrop(hit.id); }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pointAt(e.clientX, e.clientY);
    if (!p) return;
    if (!drag) {
      if (e.pointerType === 'mouse' && tool === 'select' && !editingId) {
        const hit = hitTest(page, p.nx, p.ny);
        setHover(hit && !selectedIds.includes(hit.id) ? unitAt(page, hit.id, scopeFor(hit.id)) : null);
      }
      return;
    }
    let dx = p.nx - drag.from.nx;
    let dy = p.ny - drag.from.ny;
    const { pageW, pageH } = size();
    /* A click with a slightly unsteady hand is a click, not a move. */
    if (!moved.current && Math.hypot(dx * pageW, dy * pageH) < (e.pointerType === 'touch' ? 6 : 3)) return;

    if (drag.kind === 'marquee') { moved.current = true; setDrag({ ...drag, to: p, moved: true }); return; }
    if (drag.kind === 'draw') { moved.current = true; setDrag({ ...drag, moved: true, points: [...drag.points, [p.nx, p.ny]] }); return; }
    if (!moved.current) { moved.current = true; onGestureStart(); setDrag({ ...drag, moved: true }); setHover(null); }

    const start = drag.page;
    if (drag.kind === 'guide') {
      const at = drag.axis === 'x' ? p.nx : p.ny;
      const list = [...(start.guides?.[drag.axis] ?? [])];
      list[drag.index] = at;
      onChange({ ...start, guides: { x: start.guides?.x ?? [], y: start.guides?.y ?? [], [drag.axis]: list } });
      setNote(`${Math.round(at * (drag.axis === 'x' ? page.width : page.height))} px`);
      return;
    }
    if (drag.kind === 'crop') {
      onChange(withObject(start, drag.id, (o) => panCrop(o as ImageObject, dx, dy, desk.current?.querySelector(`[data-object-id="${drag.id}"] img`) ?? null, aspect)));
      return;
    }

    const off = !snap || e.altKey;
    if (drag.kind === 'move') {
      if (!free.length) return;
      if (e.shiftKey) { if (Math.abs(dx * pageW) > Math.abs(dy * pageH)) dy = 0; else dx = 0; }
      const moved = moveSelection(start, free, dx, dy);
      const box = outerBounds(moved, free);
      let next = moved;
      const nextGaps: Gap[] = [];
      let nextGuides: Guide[] = [];
      if (box && !off) {
        const targets = snapTargets(shown.objects, free);
        const hit = snapMove(box, targets, { pageW, pageH, ...lines() });
        nextGuides = hit.guides;
        let [sx, sy] = [hit.dx, hit.dy];
        /* Equal spacing only where nothing lined up: an edge that matches wins. */
        for (const axis of ['x', 'y'] as const) {
          if (hit.guides.some((g) => g.axis === axis)) continue;
          const gap = snapGaps(box, targets, axis, 6 / (axis === 'x' ? pageW : pageH));
          if (!gap) continue;
          if (axis === 'x') sx = gap.delta; else sy = gap.delta;
          nextGaps.push(...gap.gaps);
        }
        if (e.shiftKey) { if (dx === 0) sx = 0; if (dy === 0) sy = 0; }
        if (sx || sy) next = moveSelection(moved, free, sx, sy);
      }
      setGuides(nextGuides); setGaps(nextGaps);
      const at = outerBounds(next, free);
      if (at) setNote(`${Math.round(at.x * page.width)}, ${Math.round(at.y * page.height)}`);
      onChange(next);
      return;
    }

    if (drag.kind === 'rotate') {
      const box = outerBounds(start, free);
      const o = free.length === 1 ? start.objects.find((x) => x.id === free[0]) : null;
      if (o) {
        const raw = angleTo(start, o, p.nx, p.ny);
        /* Shift gives any whole degree: 44 when 45 was meant looks like a slip. */
        const rotation = e.shiftKey ? Math.round(raw) : snapAngle(raw);
        setNote(`${Math.round(rotation)}°`);
        onChange(withObject(start, o.id, (x) => ({ ...x, rotation })));
      } else if (box) {
        const about = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
        const angle = (q: Point) => (Math.atan2((q.ny - about.y) * aspect, q.nx - about.x) * 180) / Math.PI;
        const raw = angle(p) - angle(drag.from);
        const turn = e.shiftKey ? Math.round(raw) : snapAngle(raw);
        setNote(`${Math.round(((turn % 360) + 360) % 360)}°`);
        onChange(rotateSelection(start, free, turn, about));
      }
      return;
    }

    /* resize */
    const { handle } = drag;
    const corner = handle.length === 2;
    const one = free.length === 1 ? start.objects.find((o) => o.id === free[0]) ?? null : null;
    const keeps = one ? (lockRatio || (corner && one.type !== 'shape')) !== e.shiftKey : corner || lockRatio;
    if (!off && !keeps && !one?.rotation) {
      const hit = snapMove({ x: p.nx, y: p.ny, w: 0, h: 0 }, snapTargets(shown.objects, free), { pageW, pageH, ...lines() });
      if (/[ew]/.test(handle)) dx += hit.dx;
      if (/[ns]/.test(handle)) dy += hit.dy;
      setGuides(hit.guides.filter((g) => (g.axis === 'x' ? /[ew]/ : /[ns]/).test(handle)));
    } else setGuides([]);

    let next = start;
    if (one) {
      next = withObject(start, one.id, (o) => {
        const out = resizeOnPage(start, o, handle, dx, dy, keeps);
        /* Pulling a corner of some words makes the words bigger; pulling a side only gives them room. */
        return out.type === 'text' && keeps ? { ...out, size: (o as TextObject).size * (out.w / o.w) } : out;
      });
    } else {
      const b = outerBounds(start, free);
      if (!b) return;
      const fx = handle.includes('w') ? b.x + b.w : handle.includes('e') ? b.x : b.x + b.w / 2;
      const fy = handle.includes('n') ? b.y + b.h : handle.includes('s') ? b.y : b.y + b.h / 2;
      let sx = /[ew]/.test(handle) ? (b.w + (handle.includes('w') ? -dx : dx)) / b.w : 1;
      let sy = /[ns]/.test(handle) ? (b.h + (handle.includes('n') ? -dy : dy)) / b.h : 1;
      if (keeps) { sx = corner ? Math.max(sx, sy) : handle === 'e' || handle === 'w' ? sx : sy; sy = sx; }
      if (sx < 0.02 || sy < 0.02) return;
      next = scaleSelection(start, free, sx, sy, { x: fx, y: fy });
    }
    const at = outerBounds(next, free);
    if (at) setNote(one ? `${Math.round(next.objects.find((o) => o.id === one.id)!.w * page.width)} × ${Math.round(next.objects.find((o) => o.id === one.id)!.h * page.height)}` : `${Math.round(at.w * page.width)} × ${Math.round(at.h * page.height)}`);
    onChange(next);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (desk.current) capture(desk.current, e.pointerId, false);
    setDrag(null); setGuides([]); setGaps([]); setNote(null);
    if (drag.kind === 'marquee' && drag.moved) {
      const [x1, x2] = [drag.from.nx, drag.to.nx].sort((a, b) => a - b);
      const [y1, y2] = [drag.from.ny, drag.to.ny].sort((a, b) => a - b);
      const inside = shown.objects.filter((o) => o.type !== 'group' && o.visible && !o.locked && o.x < x2 && o.x + o.w > x1 && o.y < y2 && o.y + o.h > y1);
      onSelect([...new Set([...drag.keep, ...expandSelection(page, inside.map((o) => o.id), scope)])], scope);
    } else if (drag.kind === 'draw') {
      if (drag.moved && drag.points.length > 2) onDrawn?.(drag.points, tool);
    } else if (drag.kind === 'guide' && moved.current) {
      /* Dragged off the page: gone. */
      const list = (page.guides?.[drag.axis] ?? []).filter((g) => g > -0.01 && g < 1.01);
      onChange({ ...page, guides: { x: page.guides?.x ?? [], y: page.guides?.y ?? [], [drag.axis]: list } });
      onCommit();
    } else if (moved.current) {
      if (drag.kind === 'resize' && single?.type === 'text') onTyped?.();
      onCommit();
    } else if (drag.kind === 'move') {
      const last = tap.current;
      const now = Date.now();
      if (e.pointerType === 'touch') {
        if (now - last.at < TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < TAP_PX) {
          tap.current = { ...last, at: 0, opened: now };
          /* What the first tap touched: the second is often a little off. */
          openAt({ clientX: last.x, clientY: last.y });
          return;
        }
        tap.current = { at: now, x: e.clientX, y: e.clientY, opened: 0 };
      }
      /* A plain click on one of several chosen things, or a tap beside a small one, picks what is really there. */
      if (selectedIds.length > 1 || drag.beside) {
        const hit = hitTest(page, drag.from.nx, drag.from.ny);
        if (hit) onSelect(pick(hit.id, scopeFor(hit.id)), scopeFor(hit.id));
        else if (drag.beside) onSelect([], null);
      }
    } else if (e.pointerType === 'touch' && (drag.kind === 'resize' || drag.kind === 'rotate')) {
      /* A handle can lie over a neighbour: a tap that pulled nothing was meant for what is under it. */
      const hit = hitTest(page, drag.from.nx, drag.from.ny);
      if (hit && !selectedIds.includes(hit.id)) onSelect(pick(hit.id, scopeFor(hit.id)), scopeFor(hit.id));
    }
  };

  /* ── dropping pictures and panel items ─────────────────────────────── */

  /*
   * `dragenter` and `dragover` both have to preventDefault or the browser
   * takes the file and navigates the tab to it, which loses unsaved work.
   */
  const [hint, setHint] = useState<DropHint>({ kind: 'none' });
  const onDragOver = (e: React.DragEvent) => {
    const item = e.dataTransfer.types.includes(ITEM_MIME);
    if (!item && !onDropFiles) return;
    const kinds = Array.from(e.dataTransfer.items ?? []).map((i) => ({ kind: i.kind, type: i.type }));
    const carries = item || dragHasImage(kinds) || kinds.some((k) => k.kind === 'file' && k.type === SVG_TYPE);
    e.preventDefault();
    e.dataTransfer.dropEffect = carries ? 'copy' : 'none';
    const p = pointAt(e.clientX, e.clientY);
    setHint(dropHint(page, p ? { x: p.nx, y: p.ny } : null, carries));
  };
  /* Leaving a CHILD fires dragleave on the parent too; only a real exit counts. */
  const onDragLeave = (e: React.DragEvent) => {
    const next = e.relatedTarget as Node | null;
    if (!next || !desk.current?.contains(next)) setHint({ kind: 'none' });
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setHint({ kind: 'none' });
    const p = pointAt(e.clientX, e.clientY);
    const at = p ? { x: p.nx, y: p.ny } : { x: 0.5, y: 0.5 };
    const over = replaceTargetId(page, at.x, at.y);
    const data = e.dataTransfer.getData(ITEM_MIME);
    if (data) { onDropItem?.(data, at, over); return; }
    const dropped = Array.from(e.dataTransfer.files ?? []);
    /* An SVG is artwork to take apart, not a photo to put in a frame. */
    const art = dropped.find((f) => f.type === SVG_TYPE);
    if (art) { onDropFiles?.([art], at, null); return; }
    const files = imageFilesFrom(dropped);
    if (files.length) onDropFiles?.(files, at, over);
  };

  const target = hint.kind === 'replace' ? page.objects.find((o) => o.id === hint.id) ?? null : null;
  const editing = editingId ? page.objects.find((o) => o.id === editingId && o.type === 'text') as TextObject | undefined : undefined;
  const bounds = selected.length > 1 ? outerBounds(page, selectedIds) : null;
  const hovered = hover ? shown.objects.find((o) => o.id === hover) : null;
  const scoped = scope ? shown.objects.find((o) => o.id === scope) : null;
  const frame = bounds ? { ...bounds, rotation: 0 } : single;
  const busy = drag && drag.moved && drag.kind !== 'marquee';
  const coarse = underFinger();
  /* Under a finger the handles of a small thing stand off it, so there is always room between them to drag it. */
  const standOff = (axis: 'w' | 'h') => (coarse ? `max(0px, (${FINGER + GRIP}px - 100cq${axis}) / 2)` : '0px');
  const rotateAbove = coarse && !!frame && !frame.rotation && frame.y + frame.h > 0.85;

  return (
    <div
      ref={desk}
      className={`grid min-h-full min-w-full select-none place-items-center p-5 sm:p-12 ${tool === 'select' ? '' : 'cursor-crosshair'} ${tool === 'select' && !selectedIds.length ? '' : 'touch-none'}`}
      style={{ width: 'max-content' }}
      onPointerDownCapture={onFinger} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={abandon}
      onPointerLeave={() => setHover(null)} onDoubleClick={onDoubleClick}
      onContextMenu={(e) => {
        if (!onMenu) return;
        e.preventDefault();
        const p = pointAt(e.clientX, e.clientY);
        const hit = p ? hitTest(page, p.nx, p.ny) : null;
        if (hit && !selectedIds.includes(hit.id)) onSelect(pick(hit.id, scopeFor(hit.id)), scopeFor(hit.id));
        onMenu({ x: e.clientX, y: e.clientY }, hit?.id ?? null);
      }}
      onDragEnter={onDragOver} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
      role="application"
      aria-label="Design canvas. Click an object to select it, then use the arrow keys to move it."
      data-testid="design-canvas"
    >
      <div className="relative" style={{ width: 'var(--canvas-w)' }}>
        <DesignSurface ref={surface} page={page} accent={accent} selectedId={single?.id ?? null} hideId={editing?.id ?? null} className="shadow-2xl">
          {editing && (
            <TextEditor
              key={editing.id} t={editing}
              onStart={onGestureStart}
              onText={(text) => { onChange(withObject(page, editing.id, (o) => ({ ...o, text } as TextObject))); onTyped?.(); }}
              onDone={() => { onEdit(null); onCommit(); }}
            />
          )}
        </DesignSurface>

        <div className="pointer-events-none absolute inset-0" style={{ containerType: 'inline-size' }} data-testid="canvas-marks">
          {grid > 0 && (
            <div aria-hidden className="absolute inset-0" style={{
              backgroundImage: 'linear-gradient(to right, rgba(56,189,248,.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,.35) 1px, transparent 1px)',
              backgroundSize: `${(grid / page.width) * 100}cqw ${(grid / page.width) * 100}cqw`,
            }} />
          )}
          {margins && <div aria-hidden className="absolute border border-dashed border-sky-400/80" style={{ left: '5%', right: '5%', top: `${5 / aspect}%`, bottom: `${5 / aspect}%` }} />}
          {(['x', 'y'] as const).map((axis) => (page.guides?.[axis] ?? []).map((at, index) => (
            <div
              key={`${axis}${index}`} role="separator" aria-label={`Guide at ${Math.round(at * (axis === 'x' ? page.width : page.height))} pixels`}
              title="Drag to move. Drag off the page to remove."
              onPointerDown={(e) => { e.stopPropagation(); const p = pointAt(e.clientX, e.clientY); if (p) begin(e, { kind: 'guide', axis, index, from: p, page, moved: false }); }}
              className={`pointer-events-auto absolute ${axis === 'x' ? '-ml-1 h-full w-2 cursor-col-resize' : '-mt-1 h-2 w-full cursor-row-resize'}`}
              style={axis === 'x' ? { left: `${at * 100}%`, top: 0 } : { top: `${at * 100}%`, left: 0 }}
            >
              <span className={`absolute bg-cyan-400 ${axis === 'x' ? 'left-1 h-full w-px' : 'top-1 h-px w-full'}`} />
            </div>
          )))}

          {/* What a drop will do, said before it happens. */}
          {hint.kind !== 'none' && (
            <div aria-hidden className={`absolute inset-0 border-4 ${hint.kind === 'reject' ? 'border-red-500/70 bg-red-500/5' : hint.kind === 'replace' ? 'border-transparent' : 'border-dashed border-green-500/80 bg-green-500/5'}`} />
          )}
          {target && <div aria-hidden className="absolute border-4 border-green-500 bg-green-500/20" style={place(target)} />}

          {hovered && !drag && <div aria-hidden className="absolute border border-green-400" style={place(hovered)} />}
          {scoped && <div aria-hidden className="absolute border border-dashed border-amber-400" style={{ ...place(scoped), margin: -4 }} />}

          {guides.map((g) => (
            <div key={`${g.axis}${g.at}`} aria-hidden className={`absolute ${g.axis === 'x' ? 'w-px' : 'h-px'} ${g.page ? 'bg-sky-400' : 'bg-fuchsia-500'}`}
              /* Only as long as it needs to be, so the line names what it matched. */
              style={g.axis === 'x' ? { left: `${g.at * 100}%`, top: `${g.from * 100}%`, height: `${(g.to - g.from) * 100}%` } : { top: `${g.at * 100}%`, left: `${g.from * 100}%`, width: `${(g.to - g.from) * 100}%` }} />
          ))}
          {gaps.map((g) => (
            <div key={`${g.axis}${g.from}`} aria-hidden className={`absolute grid place-items-center bg-fuchsia-500/20 ${g.axis === 'x' ? 'h-3 -mt-1.5 border-x' : 'w-3 -ml-1.5 border-y'} border-fuchsia-500`}
              style={g.axis === 'x' ? { left: `${g.from * 100}%`, width: `${(g.to - g.from) * 100}%`, top: `${g.at * 100}%` } : { top: `${g.from * 100}%`, height: `${(g.to - g.from) * 100}%`, left: `${g.at * 100}%` }}>
              <span className="whitespace-nowrap rounded bg-fuchsia-600 px-1 text-[10px] leading-4 text-white">{Math.round((g.to - g.from) * (g.axis === 'x' ? page.width : page.height))}</span>
            </div>
          ))}

          {drag?.kind === 'marquee' && drag.moved && (
            <div aria-hidden className="absolute border border-green-500 bg-green-500/10" style={{
              left: `${Math.min(drag.from.nx, drag.to.nx) * 100}%`, top: `${Math.min(drag.from.ny, drag.to.ny) * 100}%`,
              width: `${Math.abs(drag.to.nx - drag.from.nx) * 100}%`, height: `${Math.abs(drag.to.ny - drag.from.ny) * 100}%`,
            }} />
          )}
          {drag?.kind === 'draw' && (
            <svg aria-hidden viewBox={`0 0 ${page.width} ${page.height}`} className="absolute inset-0 h-full w-full overflow-visible">
              <path d={pathData(smoothPath(simplify(drag.points.map(([x, y]) => [x * page.width, y * page.height]), page.width / 1000), false))}
                fill={tool === 'mask' ? 'rgba(34,197,94,.2)' : 'none'} stroke={tool === 'mask' ? '#22c55e' : ink?.colour ?? '#111827'}
                strokeWidth={tool === 'mask' ? page.width / 300 : (ink?.width ?? 0.006) * page.width} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}

          {bounds && selected.map((o) => <div key={o.id} aria-hidden className="absolute border border-green-400/60" style={place(o)} />)}
          {frame && !editing && (
            <div className="absolute" style={{ ...place(frame), containerType: 'size' }}>
              <div aria-hidden className={`absolute inset-0 border-2 ${croppingId ? 'border-amber-400' : locked ? 'border-dashed border-gray-400' : 'border-green-500'}`} />
              {free.length > 0 && !croppingId && tool === 'select' && HANDLES.map((h) => {
                const pos = handleCorner(h);
                const side = h.length === 1;
                return (
                  <button
                    key={h} type="button" tabIndex={-1} aria-label={`Resize from ${h}`}
                    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); const p = pointAt(e.clientX, e.clientY); if (p) begin(e, { kind: 'resize', handle: h, from: p, page, moved: false }); }}
                    /* A comfortable target round a small mark; bigger again under a finger. */
                    className="pointer-events-auto absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9"
                    style={{ left: `calc(${pos.x * 100}% + ${pos.x * 2 - 1} * ${standOff('w')})`, top: `calc(${pos.y * 100}% + ${pos.y * 2 - 1} * ${standOff('h')})`, cursor: turned(h, frame.rotation) }}
                  >
                    <span className={`block border border-green-600 bg-white shadow ${side ? (h === 'n' || h === 's' ? 'h-1.5 w-4 rounded-full' : 'h-4 w-1.5 rounded-full') : 'h-2.5 w-2.5 rounded-sm'}`} />
                  </button>
                );
              })}
              {free.length > 0 && !croppingId && tool === 'select' && (
                <button
                  type="button" tabIndex={-1} aria-label="Rotate" title="Drag to rotate. Hold Shift for any angle."
                  onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); const p = pointAt(e.clientX, e.clientY); if (p) begin(e, { kind: 'rotate', from: p, page, moved: false }); }}
                  className={`pointer-events-auto absolute left-1/2 grid -translate-x-1/2 cursor-grab place-items-center ${coarse ? 'h-9 w-9' : 'h-6 w-6'}`}
                  style={{ [rotateAbove ? 'bottom' : 'top']: coarse ? `calc(100% + ${GRIP / 2}px + ${standOff('h')})` : 'calc(100% + 12px)' }}
                ><span className="grid h-6 w-6 place-items-center rounded-full border border-green-600 bg-white text-[13px] leading-none text-green-700 shadow">↻</span></button>
              )}
            </div>
          )}
          {busy && note && frame && (
            <div className="absolute" style={{ left: `${(frame.x + frame.w / 2) * 100}%`, top: `${(frame.y + frame.h) * 100}%` }}>
              <span className="absolute top-12 -translate-x-1/2 whitespace-nowrap rounded bg-black/85 px-1.5 py-0.5 text-[11px] text-white">{note}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const steps = (length: number, step: number) => Array.from({ length: Math.min(400, Math.floor(length / step)) }, (_, i) => ((i + 1) * step) / length);
const place = (o: { x: number; y: number; w: number; h: number; rotation?: number }): React.CSSProperties => ({
  left: `${o.x * 100}%`, top: `${o.y * 100}%`, width: `${o.w * 100}%`, height: `${o.h * 100}%`,
  transform: o.rotation ? `rotate(${o.rotation}deg)` : undefined,
});

/** Where a handle sits, as a fraction of the SELECTION BOX, which carries the rotation. */
function handleCorner(h: Handle): { x: number; y: number } {
  return { x: h.includes('w') ? 0 : h.includes('e') ? 1 : 0.5, y: h.includes('n') ? 0 : h.includes('s') ? 1 : 0.5 };
}
/** The resize cursor pointing the way the handle really pulls. */
function turned(h: Handle, rotation = 0): string {
  const ring: Handle[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
  return `${ring[(ring.indexOf(h) + Math.round(rotation / 45) + 16) % 8]}-resize`;
}

/** Slide the picture inside its frame, as far as the picture reaches. */
function panCrop(o: ImageObject, dx: number, dy: number, img: Element | null, aspect: number): DesignObject {
  const c = readCrop(o.crop);
  const el = img as HTMLImageElement | null;
  const [nw, nh] = [el?.naturalWidth || 1, el?.naturalHeight || 1];
  const [fw, fh] = [o.w, o.h * aspect];
  const k = (o.fit === 'contain' ? Math.min(fw / nw, fh / nh) : Math.max(fw / nw, fh / nh)) * c.zoom;
  const d = rotateAround(dx, dy * aspect, 0, 0, -(o.rotation || 0));
  const slide = (at: number, by: number, over: number) => (over > 0.001 ? Math.min(1, Math.max(0, at - by / over)) : at);
  return { ...o, crop: { ...c, x: slide(c.x, o.flipX ? -d.x : d.x, nw * k - fw), y: slide(c.y, o.flipY ? -d.y : d.y, nh * k - fh) } };
}

/** Type straight onto the design. One undo step however much is typed. */
function TextEditor({ t, onStart, onText, onDone }: { t: TextObject; onStart: () => void; onText: (text: string) => void; onDone: () => void }) {
  const el = useRef<HTMLTextAreaElement | null>(null);
  const started = useRef(false);
  const css = textCss(t);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.select();
  }, []);
  /* The site forces 16px on phone fields so they do not zoom; here the size is the design. */
  useEffect(() => { el.current?.style.setProperty('font-size', String(css.fontSize), 'important'); }, [css.fontSize]);
  return (
    <textarea
      ref={el} value={t.text} aria-label="Type your words" data-testid="canvas-text-editor" spellCheck
      onChange={(e) => { if (!started.current) { started.current = true; onStart(); } onText(e.target.value); }}
      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone(); } }}
      onBlur={onDone}
      style={{
        ...css, ...place(t), color: t.gradient ? mainColour(t.gradient) : css.color, position: 'absolute', opacity: t.opacity,
        background: 'transparent', border: 0, padding: 0, margin: 0, resize: 'none', overflow: 'hidden', outline: '2px solid #22c55e', userSelect: 'text',
      }}
    />
  );
}
