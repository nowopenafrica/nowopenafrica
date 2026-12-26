import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Pencil, Search, Star, Trash2, Upload, X } from 'lucide-react';
import type { DesignObject, DesignPage } from '../../../lib/studio/designDocument';
import { assetUrl, STUDIO_BUCKET } from '../../../lib/studio/designAssets';
import { dropPiece, listPieces, type SavedPiece } from '../../../lib/studio/designVersions';
import { MASK_LABELS, MASKS, maskPath, type MaskShape } from '../../../lib/studio/appearance';
import { newPolygon, newShape, POLYGON_SHAPES, SHAPE_CHOICES, type ShapeKind } from '../../../lib/studio/shapes';
import { newVectorShape, VECTOR_SHAPES } from '../../../lib/studio/vectors';
import { GRADIENTS, mainColour } from '../../../lib/studio/paint';
import { clampDim, exportNote } from '../../../lib/studio/pageBackground';
import { backgroundToLayer, recolourPattern } from '../../../lib/studio/pictureFrame';
import { PATTERNS, patternSvg } from '../../../lib/design/patterns';
import { PALETTES } from '../../../lib/design/palettes';
import { fontStack } from '../../../lib/design/typefaces';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { chip, Empty, field, ghost, iconBtn, solid } from '../../video/studioUi';
import DesignSurface from '../DesignSurface';
import { ColourField, Fold, PaintField, Slider, Swatch } from './controls';
import { dragItem, newPicture, newText, TEXT_PRESETS } from './items';
import { pieceOn } from './pieces';
import { useKeyList } from './prefs';

export type Insert = (objects: DesignObject[] | null) => void;
export const publicUrl = (p: string) => supabase.storage.from(STUDIO_BUCKET).getPublicUrl(p).data.publicUrl;

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 rounded-md border border-white/15 bg-black/30 px-2 text-gray-400 focus-within:border-green-500">
      <Search size={14} /><input value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} className="w-full bg-transparent py-2 text-sm text-white outline-none" />
      {value && <button type="button" aria-label="Clear the search" onClick={() => onChange('')}><X size={14} /></button>}
    </label>
  );
}

/* ── elements ──────────────────────────────────────────────────────────── */

interface Element { key: string; name: string; words: string; group: string; make: () => DesignObject[] | null; art: React.ReactNode }

export function ElementsPanel({ page, accent, insert, onDraw, ink, setInk, drawing, onFrame }: {
  page: DesignPage; accent: string; insert: Insert; onDraw: () => void; drawing: boolean;
  ink: { colour: string; width: number }; setInk: (i: { colour: string; width: number }) => void; onFrame: (m: MaskShape) => void;
}) {
  const [find, setFind] = useState('');
  const [favs, fav] = useKeyList('favourites', 60);
  const [used, markUsed] = useKeyList('recent', 12);
  const [pieces, setPieces] = useState<SavedPiece[] | null>(null);
  useEffect(() => { let live = true; void listPieces().then((p) => { if (live) setPieces(p); }); return () => { live = false; }; }, []);

  const all = useMemo<Element[]>(() => {
    const svg = (d: string, line = false) => <svg viewBox="-4 -4 108 108" className="h-9 w-9"><path d={d} fill={line ? 'none' : 'currentColor'} stroke={line ? 'currentColor' : 'none'} strokeWidth={6} strokeLinecap="round" fillRule="evenodd" /></svg>;
    return [
      ...SHAPE_CHOICES.map((c): Element => ({
        key: `s:${c.kind}`, name: c.label, words: `${c.label} ${c.hint} box`, group: 'Shapes', make: () => [newShape(c.kind as ShapeKind, page, accent)],
        art: c.kind === 'circle' ? svg('M50 4A46 46 0 1 1 49.9 4Z') : c.kind === 'line' ? svg('M4 50H96', true) : c.kind === 'rounded' ? svg('M22 8H78Q96 8 96 26V74Q96 92 78 92H22Q4 92 4 74V26Q4 8 22 8Z') : svg('M4 8H96V92H4Z'),
      })),
      ...POLYGON_SHAPES.map((p): Element => {
        const tall = 100 / (p.ratio ?? 1);
        return { key: `p:${p.key}`, name: p.name, words: `${p.name} ${p.key}`, group: 'Shapes', make: () => { const s = newPolygon(p.key, page, accent); return s && [s]; }, art: svg(`M${p.points.map(([x, y]) => `${x * 100} ${y * Math.min(100, tall) + (100 - Math.min(100, tall)) / 2}`).join('L')}Z`) };
      }),
      ...VECTOR_SHAPES.map((v): Element => ({ key: `v:${v.key}`, name: v.name, words: `${v.name} ${v.key}`, group: v.line ? 'Lines' : 'Artwork shapes', make: () => { const s = newVectorShape(v.key, page, accent); return s && [s]; }, art: svg(v.d, v.line) })),
    ];
  }, [page, accent]);

  const add = (e: Element) => { insert(e.make()); markUsed(e.key); };
  const grid = (list: Element[]) => (
    <div className="grid grid-cols-4 gap-1.5">
      {list.map((e) => {
        const on = favs.includes(e.key);
        return (
          <div key={e.key} className="group relative">
            <button type="button" {...dragItem(e.make)} onClick={() => add(e)} aria-label={`Add ${e.name}`} title={e.name} className="grid aspect-square w-full place-items-center rounded-md bg-white/5 text-gray-200 hover:bg-white/15">{e.art}</button>
            <button type="button" aria-pressed={on} aria-label={on ? `Remove ${e.name} from favourites` : `Keep ${e.name} in favourites`} onClick={() => fav(e.key, !on)} className={`absolute right-0 top-0 p-1 ${on ? 'text-amber-300' : 'text-gray-300 opacity-0 focus:opacity-100 group-hover:opacity-100'}`}><Star size={11} fill={on ? 'currentColor' : 'none'} /></button>
          </div>
        );
      })}
    </div>
  );
  const q = find.trim().toLowerCase();
  const by = (keys: string[]) => keys.map((k) => all.find((e) => e.key === k)).filter((e): e is Element => !!e);
  const hits = q ? all.filter((e) => e.words.toLowerCase().includes(q)) : [];

  return (
    <div className="space-y-2">
      <SearchBox value={find} onChange={setFind} label="Search shapes and lines" />
      {q ? (hits.length ? grid(hits) : <Empty>Nothing called that here. The Icons panel has many more pictures.</Empty>) : (
        <>
          <Fold title="Draw by hand" start={drawing}>
            <button type="button" aria-pressed={drawing} className={`${drawing ? solid : ghost} w-full`} onClick={onDraw}><Pencil size={14} /> {drawing ? 'Drawing: press to stop' : 'Start drawing'}</button>
            <ColourField name="Pen colour" value={ink.colour} onChange={(colour) => setInk({ ...ink, colour: colour.slice(0, 7) })} />
            <Slider name="Pen thickness" min={1} max={40} value={ink.width * 1000} onChange={(v) => setInk({ ...ink, width: v / 1000 })} />
          </Fold>
          {favs.length > 0 && <Fold title="Favourites">{grid(by(favs))}</Fold>}
          {used.length > 0 && <Fold title="Used lately">{grid(by(used).slice(0, 8))}</Fold>}
          {['Shapes', 'Lines', 'Artwork shapes'].map((g) => <Fold key={g} title={g}>{grid(all.filter((e) => e.group === g))}</Fold>)}
          <Fold title="Picture frames">
            <p className="text-xs text-gray-400">Pick a frame, then choose the picture to put in it.</p>
            <div className="grid grid-cols-4 gap-1.5">
              {MASKS.filter((m) => m !== 'none' && m !== 'custom').map((m) => <button key={m} type="button" onClick={() => onFrame(m)} aria-label={`${MASK_LABELS[m]} frame`} title={MASK_LABELS[m]} className="grid aspect-square place-items-center rounded-md bg-white/5 text-sky-300 hover:bg-white/15"><svg viewBox="-4 -4 108 108" className="h-9 w-9"><path d={maskPath({ shape: m })} fill="currentColor" /></svg></button>)}
            </div>
          </Fold>
          <Fold title="Saved pieces">
            {!pieces?.length && <Empty>Select something, right-click and choose “Save to reuse”. It appears here, on this device, ready for any design.</Empty>}
            <div className="grid grid-cols-2 gap-1.5">
              {pieces?.map((p) => (
                <div key={p.id} className="group relative rounded-md bg-white/5">
                  <button type="button" {...dragItem(() => pieceOn(p, page))} onClick={() => insert(pieceOn(p, page))} className="block w-full overflow-hidden rounded-md p-1.5 text-left hover:bg-white/15" aria-label={`Add ${p.name}`}>
                    <DesignSurface accent={accent} page={{ id: p.id, name: p.name, width: 1000, height: 1000 / (p.ratio || 1), background: 'transparent', objects: p.objects }} />
                    <span className="mt-1 block truncate text-xs">{p.name}</span>
                  </button>
                  <button type="button" aria-label={`Remove ${p.name} from saved pieces`} className="absolute right-1 top-1 rounded bg-black/60 p-1 opacity-0 focus:opacity-100 group-hover:opacity-100" onClick={() => void dropPiece(p.id).then(() => setPieces((was) => was?.filter((x) => x.id !== p.id) ?? null))}><Trash2 size={12} /></button>
                </div>
              ))}
            </div>
          </Fold>
        </>
      )}
    </div>
  );
}

export function TextPanel({ page, insert }: { page: DesignPage; insert: Insert }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-400">Click or drag onto the page. Double-click words on the page to type.</p>
      {TEXT_PRESETS.map((p) => (
        <button key={p.key} type="button" {...dragItem(() => newText(p.key, page))} onClick={() => insert(newText(p.key, page))} aria-label={`Add ${p.name}`} className="flex w-full items-center justify-between gap-2 rounded-md bg-white/5 px-3 py-2.5 text-left hover:bg-white/15">
          <span className="min-w-0 truncate" style={{
            fontFamily: fontStack(p.style.font), fontWeight: p.style.weight, fontSize: Math.min(26, 13 + p.style.size! * 90), textTransform: p.style.upper ? 'uppercase' : undefined, letterSpacing: p.style.tracking ? `${p.style.tracking / 2}em` : undefined,
            ...(p.style.gradient ? { backgroundImage: p.style.gradient, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' } : p.style.highlight ? { background: p.style.highlight.colour, color: '#111827', padding: '0 .3em', borderRadius: '.2em' } : p.style.outline ? { WebkitTextStroke: '1px #111827', color: '#fff' } : {}),
          }}>{p.text.slice(0, 22)}</span>
          <span className="shrink-0 text-[11px] text-gray-400">{p.name}</span>
        </button>
      ))}
    </div>
  );
}

/* ── uploads ───────────────────────────────────────────────────────────── */

const PAGE_SIZE = 40;
export function UploadsPanel({ page, insert, onUpload, uploading, onBackground, refresh }: { page: DesignPage; insert: Insert; onUpload: () => void; uploading: boolean; onBackground: (path: string) => void; refresh: number }) {
  const { user } = useAuth();
  const uid = user?.id;
  const [files, setFiles] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const sizes = useRef(new Map<string, { width: number; height: number }>());
  const load = (offset: number) => {
    if (!uid) return;
    void supabase.storage.from(STUDIO_BUCKET).list(`${uid}/studio`, { limit: PAGE_SIZE, offset, sortBy: { column: 'created_at', order: 'desc' } }).then(({ data, error }) => {
      setFailed(!!error);
      const got = (data ?? []).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f.name)).map((f) => `${uid}/studio/${f.name}`);
      setMore((data ?? []).length === PAGE_SIZE);
      setFiles((was) => (offset ? [...(was ?? []), ...got] : got));
    });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(0), [uid, refresh]);
  if (!uid) return <Empty>Sign in to upload pictures and see the ones you have used before.</Empty>;
  const make = (path: string) => newPicture(path, sizes.current.get(path) ?? { width: 1, height: 1 }, page, 'Picture');
  return (
    <div className="space-y-3">
      <button type="button" className={`${solid} w-full`} disabled={uploading} onClick={onUpload}>{uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload a picture</button>
      <p className="text-xs text-gray-400">PNG, JPG, WebP or GIF, up to 25 MB. You can also drop a file straight onto the page, or onto a picture to replace it.</p>
      {failed && <p className="text-sm text-red-300">Your pictures could not be loaded. <button type="button" className="underline" onClick={() => load(0)}>Try again</button></p>}
      {!files && !failed && <Loader2 size={16} className="mx-auto animate-spin text-gray-400" />}
      {files && !files.length && <Empty>No pictures yet. The ones you upload stay here for your next design.</Empty>}
      <div className="grid grid-cols-2 gap-1.5">
        {files?.map((f, i) => (
          <div key={f} className="group relative">
            <button type="button" {...dragItem(() => make(f))} onClick={() => insert(make(f))} aria-label={`Add picture ${i + 1}`} className="block aspect-square w-full overflow-hidden rounded-md bg-white/5 hover:ring-2 hover:ring-green-500">
              <img src={assetUrl(f, publicUrl)} alt="" loading="lazy" className="h-full w-full object-contain" onLoad={(e) => sizes.current.set(f, { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} />
            </button>
            <button type="button" onClick={() => onBackground(f)} className="absolute bottom-1 left-1 right-1 rounded bg-black/75 py-1 text-[11px] opacity-0 focus:opacity-100 group-hover:opacity-100">Use as background</button>
          </div>
        ))}
      </div>
      {more && <button type="button" className={`${ghost} w-full`} onClick={() => load(files?.length ?? 0)}>Show more</button>}
    </div>
  );
}

/* ── background ────────────────────────────────────────────────────────── */

const SOLIDS = [...new Set(PALETTES.map((p) => p.colours.ground))].slice(0, 28);
export function BackgroundPanel({ page, accent, mutate, onUpload, busy, onUrl }: { page: DesignPage; accent: string; mutate: (c: (p: DesignPage) => DesignPage) => void; onUpload: () => void; busy: boolean; onUrl: (url: string) => boolean }) {
  const [url, setUrl] = useState('');
  const [tint, setTint] = useState(/#[0-9a-f]{6}\b/i.exec(page.pattern?.svg ?? '')?.[0] ?? accent);
  const media = page.backgroundMedia?.assetId ? page.backgroundMedia : null;
  const paint = (css: string) => mutate((p) => ({ ...p, background: css }));
  const note = media && exportNote(media);
  const media_ = (patch: Partial<NonNullable<DesignPage['backgroundMedia']>>) => mutate((p) => (p.backgroundMedia ? { ...p, backgroundMedia: { ...p.backgroundMedia, ...patch } } : p));
  return (
    <div>
      <Fold title="Picture or film">
        <button type="button" className={`${ghost} w-full`} disabled={busy} onClick={onUpload}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload a background</button>
        <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (onUrl(url)) setUrl(''); }}><input className={field} aria-label="Link to a picture or film" placeholder="Or paste a link" value={url} onChange={(e) => setUrl(e.target.value)} /><button className={ghost} disabled={!url.trim()}>Use</button></form>
        {media && (
          <>
            <Slider name="Darken" min={0} max={90} step={5} unit="%" value={clampDim(media.dim ?? 0) * 100} onChange={(v) => media_({ dim: clampDim(v / 100) })} />
            <div className="flex gap-1">{([['cover', 'Fill'], ['contain', 'Fit inside']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={(media.fit ?? 'cover') === k} className={`${chip((media.fit ?? 'cover') === k)} flex-1`} onClick={() => media_({ fit: k })}>{l}</button>)}</div>
            {media.kind === 'image' && <button type="button" className={`${ghost} w-full`} onClick={() => mutate(backgroundToLayer)}>Make it a layer</button>}
            <button type="button" className={`${ghost} w-full`} onClick={() => mutate((p) => ({ ...p, backgroundMedia: undefined }))}>Remove it</button>
            {note && <p className="rounded-md bg-amber-500/15 p-2 text-xs text-amber-200">{note}</p>}
          </>
        )}
      </Fold>
      <Fold title="Colour"><PaintField name="Page colour" value={page.background ?? '#ffffff'} onChange={(css) => css && paint(css)} /><div className="flex flex-wrap gap-1.5">{SOLIDS.map((c) => <Swatch key={c} css={c} name={c} on={page.background === c} onClick={() => paint(c)} />)}</div></Fold>
      <Fold title="Gradients"><div className="grid grid-cols-4 gap-1.5">{GRADIENTS.map((g) => <button key={g.name} type="button" title={g.name} aria-label={g.name} onClick={() => paint(g.css)} className={`aspect-square rounded-md border ${page.background === g.css ? 'border-green-400' : 'border-white/10'}`} style={{ background: g.css }} />)}</div></Fold>
      <Fold title="Patterns">
        <ColourField name="Pattern colour" value={tint} onChange={(c) => { setTint(c.slice(0, 7)); mutate((p) => recolourPattern(p, c.slice(0, 7))); }} />
        {page.pattern && <Slider name="Pattern strength" min={2} max={100} unit="%" value={page.pattern.opacity * 100} onChange={(v) => mutate((p) => (p.pattern ? { ...p, pattern: { ...p.pattern, opacity: v / 100 } } : p))} />}
        <div className="grid grid-cols-4 gap-1.5">
          <button type="button" className={`${chip(!page.pattern)} aspect-square`} onClick={() => mutate((p) => ({ ...p, pattern: undefined }))}>None</button>
          {PATTERNS.map((t) => {
            const svg = (w: number, h: number, c: string) => patternSvg({ key: t.key, role: 'primary', opacity: 1, scale: w === h && w === 100 ? 0.4 : 0.12 }, w, h, c);
            return <button key={t.key} type="button" title={t.name} aria-label={t.name} className="aspect-square rounded-md border border-white/10 bg-white hover:border-green-400" style={{ backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(svg(100, 100, mainColour(tint)))}")`, backgroundSize: 'cover' }}
              onClick={() => mutate((p) => ({ ...p, pattern: { svg: svg(p.width, p.height, mainColour(tint)), opacity: p.pattern?.opacity ?? 0.25 } }))} />;
          })}
        </div>
      </Fold>
    </div>
  );
}

export const PanelClose = ({ onClose, title }: { onClose: () => void; title: string }) => (
  <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/10 pl-3 pr-1.5"><h2 className="text-sm font-semibold">{title}</h2><button type="button" onClick={onClose} aria-label={`Close ${title}`} className={iconBtn}><X size={16} /></button></div>
);
