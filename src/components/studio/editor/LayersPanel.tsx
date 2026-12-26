import { sanitiseIconElements } from '../../../lib/studio/icons';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Eye, EyeOff, Folder, Lock, Search, Unlock } from 'lucide-react';
import type { DesignObject, DesignPage } from '../../../lib/studio/designDocument';
import { assetUrl, STUDIO_BUCKET } from '../../../lib/studio/designAssets';
import { ancestorsOf, leavesOf } from '../../../lib/studio/hierarchy';
import { layerLabel, moveLayerTo, renameLayer, setLocked, setVisible, siblings } from '../../../lib/studio/layers';
import { mainColour } from '../../../lib/studio/paint';
import { readParts } from '../../../lib/studio/vectors';
import { supabase } from '../../../lib/supabase';

const publicUrl = (p: string) => supabase.storage.from(STUDIO_BUCKET).getPublicUrl(p).data.publicUrl;

interface Row { o: DesignObject; depth: number }
/** The tree as rows, front first, with closed groups folded. */
function rowsOf(page: DesignPage, closed: ReadonlySet<string>, find: string): Row[] {
  const q = find.trim().toLowerCase();
  if (q) return page.objects.filter((o) => layerLabel(o).toLowerCase().includes(q) || (o.type === 'text' && o.text.toLowerCase().includes(q))).map((o) => ({ o, depth: 0 }));
  const out: Row[] = [];
  const walk = (id: string | null, depth: number) => { for (const o of siblings(page, id).reverse()) { out.push({ o, depth }); if (o.type === 'group' && !closed.has(o.id) && depth < 30) walk(o.id, depth + 1); } };
  walk(null, 0);
  return out;
}

const Thumb = memo(function Thumb({ o }: { o: DesignObject }) {
  const box = 'grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded border border-white/10 bg-white/90 text-gray-800';
  if (o.type === 'group') return <span className="grid h-7 w-7 shrink-0 place-items-center text-amber-300"><Folder size={16} /></span>;
  if (o.type === 'image') return <span className={box}><img src={assetUrl(o.assetId, publicUrl)} alt="" loading="lazy" className="h-full w-full object-cover" /></span>;
  if (o.type === 'text') {
    const ink = mainColour(o.gradient ?? o.colour);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
    return <span className={`${box} font-serif text-sm font-bold`} style={{ color: ink, background: r * 0.3 + g * 0.59 + b * 0.11 > 170 ? '#1f2937' : undefined }}>T</span>;
  }
  if (o.type === 'vector') {
    const parts = readParts(o.parts).slice(0, 40);
    return <span className={box}><svg viewBox={`0 0 ${o.box?.[0] ?? 100} ${o.box?.[1] ?? 100}`} className="h-5 w-5">{parts.map((p, i) => <path key={i} d={p.d} fill={p.fill ? mainColour(p.fill) : 'none'} stroke={p.stroke} strokeWidth={p.strokeWidth} fillRule={p.evenOdd ? 'evenodd' : undefined} />)}</svg></span>;
  }
  if (o.type === 'icon') return (
    <span className={box}>
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {sanitiseIconElements(o.elements).map(([Tag, attrs], i) => <Tag key={i} {...attrs} />)}
      </svg>
    </span>
  );
  const s = o as Extract<DesignObject, { type: 'shape' }>;
  return <span className={box}><span className="h-4 w-4 border border-black/20" style={{ background: s.fill, borderRadius: s.shape === 'ellipse' ? '50%' : s.radius ? 4 : 0, clipPath: s.shape === 'polygon' && s.points ? `polygon(${s.points.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(',')})` : undefined }} /></span>;
});

/**
 * Every object, as a tree. It has no list of its own: it reads the page the
 * canvas draws and changes it through the same edit, so the two cannot drift.
 */
export default function LayersPanel({ page, selectedIds, scope, onSelect, mutate, onMenu, rename, onRenamed }: {
  page: DesignPage; selectedIds: string[]; scope: string | null;
  onSelect: (leaves: string[], scope: string | null) => void;
  mutate: (change: (p: DesignPage) => DesignPage) => void;
  onMenu: (at: { x: number; y: number }) => void;
  /** Set from outside to start renaming a layer. */
  rename: string | null; onRenamed: () => void;
}) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [find, setFind] = useState('');
  const [draft, setDraft] = useState<{ id: string; name: string } | null>(null);
  const [drop, setDrop] = useState<{ id: string; place: 'above' | 'below' | 'inside' } | null>(null);
  const dragging = useRef<string | null>(null);
  const last = useRef<string | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const rows = useMemo(() => rowsOf(page, closed, find), [page, closed, find]);
  const chosen = useMemo(() => new Set(selectedIds), [selectedIds]);
  const isOn = (o: DesignObject) => (o.type === 'group' ? (() => { const l = leavesOf(page, o.id); return l.length > 0 && l.every((i) => chosen.has(i)); })() : chosen.has(o.id));

  useEffect(() => { const o = rename && page.objects.find((x) => x.id === rename); if (o) { setDraft({ id: o.id, name: o.name }); onRenamed(); } }, [rename, page, onRenamed]);
  /* Something picked on the canvas is brought into view here. */
  useEffect(() => { if (selectedIds.length === 1) list.current?.querySelector(`[data-layer="${selectedIds[0]}"]`)?.scrollIntoView({ block: 'nearest' }); }, [selectedIds]);

  const choose = (o: DesignObject, e: React.MouseEvent) => {
    const leaves = leavesOf(page, o.id);
    if (e.shiftKey && last.current) {
      const [a, b] = [rows.findIndex((r) => r.o.id === last.current), rows.findIndex((r) => r.o.id === o.id)].sort((x, y) => x - y);
      if (a >= 0) { onSelect([...new Set(rows.slice(a, b + 1).flatMap((r) => leavesOf(page, r.o.id)))], scope); return; }
    }
    last.current = o.id;
    if (e.ctrlKey || e.metaKey) { onSelect(isOn(o) ? selectedIds.filter((i) => !leaves.includes(i)) : [...new Set([...selectedIds, ...leaves])], scope); return; }
    /* Picking a member here opens the groups round it, so the canvas lets it be moved on its own. */
    onSelect(leaves, o.parentId ?? null);
  };
  const finish = () => { if (draft) mutate((p) => renameLayer(p, draft.id, draft.name)); setDraft(null); };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="layers">
      {page.objects.length > 5 && (
        <label className="mx-2 mb-1 flex items-center gap-2 rounded-md border border-white/10 px-2 text-gray-400"><Search size={13} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a layer" aria-label="Find a layer" className="w-full bg-transparent py-1 text-xs text-white outline-none" /></label>
      )}
      <ul ref={list} className="min-h-0 flex-1 overflow-y-auto px-1 pb-2" role="tree" aria-label="Layers" aria-multiselectable>
        {rows.map(({ o, depth }) => {
          const label = layerLabel(o);
          const on = isOn(o);
          const above = ancestorsOf(page, o.id);
          const dim = !o.visible || above.some((g) => !g.visible);
          return (
            <li key={o.id} role="treeitem" aria-selected={on} aria-expanded={o.type === 'group' ? !closed.has(o.id) : undefined} data-layer={o.id}
              draggable={!draft && !find}
              onDragStart={(e) => { dragging.current = o.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', label); }}
              onDragEnd={() => { dragging.current = null; setDrop(null); }}
              onDragOver={(e) => {
                if (!dragging.current || dragging.current === o.id) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const at = (e.clientY - r.top) / r.height;
                const place = o.type === 'group' && at > 0.28 && at < 0.72 ? 'inside' : at < 0.5 ? 'above' : 'below';
                setDrop((d) => (d?.id === o.id && d.place === place ? d : { id: o.id, place }));
              }}
              onDrop={(e) => { e.preventDefault(); const id = dragging.current; if (id && drop) mutate((p) => moveLayerTo(p, id, drop.id, drop.place)); setDrop(null); }}
              onContextMenu={(e) => { e.preventDefault(); if (!on) choose(o, e); onMenu({ x: e.clientX, y: e.clientY }); }}
              className={`group relative flex h-9 items-center gap-1.5 rounded-md pr-1 text-xs [content-visibility:auto] [contain-intrinsic-height:36px] [@media(pointer:coarse)]:h-11 ${on ? 'bg-green-600/25 text-white' : 'text-gray-200 hover:bg-white/5'} ${drop?.id === o.id && drop.place === 'inside' ? 'ring-1 ring-inset ring-green-400' : ''}`}
              style={{ paddingLeft: 4 + depth * 14 }}
            >
              {drop?.id === o.id && drop.place !== 'inside' && <span aria-hidden className={`absolute left-0 right-0 h-0.5 bg-green-400 ${drop.place === 'above' ? 'top-0' : 'bottom-0'}`} />}
              {o.type === 'group' ? (
                <button type="button" aria-label={closed.has(o.id) ? `Open ${label}` : `Close ${label}`} className="grid h-7 w-4 place-items-center text-gray-400"
                  onClick={() => setClosed((was) => { const n = new Set(was); if (!n.delete(o.id)) n.add(o.id); return n; })}><ChevronRight size={13} className={closed.has(o.id) ? '' : 'rotate-90'} /></button>
              ) : <span className="w-4 shrink-0" />}
              <Thumb o={o} />
              {draft?.id === o.id ? (
                <input autoFocus aria-label="Layer name" value={draft.name} maxLength={80} className="min-w-0 flex-1 rounded border border-green-500 bg-black/40 px-1.5 py-0.5 text-white outline-none" onFocus={(e) => e.target.select()}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })} onBlur={finish} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') finish(); if (e.key === 'Escape') setDraft(null); }} />
              ) : (
                <button type="button" onClick={(e) => choose(o, e)} onDoubleClick={() => setDraft({ id: o.id, name: o.name })} title={`${label}. Double-click to rename.`} className={`h-full min-w-0 flex-1 truncate text-left ${dim ? 'opacity-45' : ''}`}>{label}</button>
              )}
              <button type="button" aria-pressed={!o.visible} aria-label={o.visible ? `Hide ${label}` : `Show ${label}`} onClick={() => mutate((p) => setVisible(p, o.id, !o.visible))}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded hover:bg-white/10 ${o.visible ? 'text-gray-400 opacity-0 focus:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100' : 'text-amber-300'}`}>{o.visible ? <Eye size={13} /> : <EyeOff size={13} />}</button>
              <button type="button" aria-pressed={o.locked} aria-label={o.locked ? `Unlock ${label}` : `Lock ${label}`} onClick={() => mutate((p) => setLocked(p, o.id, !o.locked))}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded hover:bg-white/10 ${o.locked ? 'text-amber-300' : 'text-gray-400 opacity-0 focus:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100'}`}>{o.locked ? <Lock size={13} /> : <Unlock size={13} />}</button>
            </li>
          );
        })}
        {!rows.length && <li className="px-3 py-4 text-xs text-gray-400">{find ? 'No layer has that name.' : 'Nothing on this page yet. Add something from the left.'}</li>}
      </ul>
    </div>
  );
}
