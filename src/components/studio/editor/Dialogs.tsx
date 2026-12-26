import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { DesignDocument, DesignPage } from '../../../lib/studio/designDocument';
import { listVersions, type DesignVersion } from '../../../lib/studio/designVersions';
import { exportSize, safeScale } from '../../../lib/studio/exportDesign';
import { svgBlockers } from '../../../lib/studio/exportSvg';
import { describeSize, PRESET_GROUPS, PRESETS, presetPixels, PRINT_DPI, toPixels, type RefitMode, type Unit } from '../../../lib/studio/formats';
import { chip, Empty, field, ghost, Modal, solid } from '../../video/studioUi';
import DesignSurface from '../DesignSurface';

/* ── export ────────────────────────────────────────────────────────────── */

export type ExportFormat = 'png' | 'jpg' | 'webp' | 'pdf' | 'svg';
export interface ExportChoice { format: ExportFormat; scale: number; transparent: boolean; pages: 'this' | 'all'; share?: boolean }
const FORMATS: [ExportFormat, string, string][] = [
  ['png', 'PNG', 'Sharpest. Best for logos, words and social posts.'], ['jpg', 'JPG', 'Smaller file. Best for photographs and email.'],
  ['webp', 'WebP', 'Smallest file. Best for websites.'], ['pdf', 'PDF', 'All chosen pages in one file. The pages are pictures, not print-ready artwork: no bleed or CMYK.'],
  ['svg', 'SVG', 'Shapes and words stay sharp and editable in other design apps. Fonts are named, not included.'],
];
export function ExportDialog({ doc, page, busy, onRun, onClose }: { doc: DesignDocument; page: DesignPage; busy: boolean; onRun: (c: ExportChoice) => void; onClose: () => void }) {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState(1);
  const [width, setWidth] = useState('');
  const [transparent, setTransparent] = useState(false);
  const [pages, setPages] = useState<'this' | 'all'>('this');
  const wanted = width ? Math.max(0.05, Number(width) / page.width || 1) : scale;
  const actual = safeScale(page, wanted).scale;
  const size = exportSize(page, actual);
  const blockers = format === 'svg' ? svgBlockers(page) : [];
  const canShare = typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  const choice: ExportChoice = { format, scale: wanted, transparent: transparent && (format === 'png' || format === 'webp'), pages: doc.pages.length > 1 ? pages : 'this' };
  return (
    <Modal title="Download" onClose={onClose}>
      <div className="space-y-4" data-testid="export-dialog">
        <div className="flex gap-1.5" role="radiogroup" aria-label="File type">{FORMATS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={format === k} className={`${chip(format === k)} flex-1 !text-sm`} onClick={() => setFormat(k)}>{l}</button>)}</div>
        <p className="text-sm text-gray-300">{FORMATS.find((f) => f[0] === format)![2]}</p>
        {format !== 'svg' && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-300">Size</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {[0.5, 1, 2, 3].map((s) => <button key={s} type="button" aria-pressed={!width && scale === s} className={chip(!width && scale === s)} onClick={() => { setScale(s); setWidth(''); }}>{s === 1 ? 'Normal' : s < 1 ? 'Half' : `${s} times`}</button>)}
              <label className="flex items-center gap-1.5 text-xs text-gray-300">or <input inputMode="numeric" className={`${field} !w-24`} aria-label="Width in pixels" placeholder="Width" value={width} onChange={(e) => setWidth(e.target.value.replace(/\D/g, '').slice(0, 5))} /> px wide</label>
            </div>
            <p className="text-xs text-gray-400" data-testid="export-size">{size.width} × {size.height} px{actual < wanted - 0.001 ? '. That is the largest this browser can draw reliably, so it is smaller than you asked for.' : ''}</p>
          </div>
        )}
        {(format === 'png' || format === 'webp') && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-green-500" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> See-through background (leaves out the page colour and background picture)</label>}
        {doc.pages.length > 1 && <div className="flex gap-1.5">{([['this', 'This page'], ['all', `All ${doc.pages.length} pages`]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={pages === k} className={`${chip(pages === k)} flex-1`} onClick={() => setPages(k)}>{l}</button>)}</div>}
        {blockers.length > 0 && <Empty>This page uses {blockers.join(', ')}, which an SVG file here would not show properly. Choose PNG or PDF, or take those effects off.</Empty>}
        <div className="flex gap-2">
          <button type="button" className={`${solid} min-h-11 flex-1`} disabled={busy || blockers.length > 0} onClick={() => onRun(choice)}>{busy && <Loader2 size={15} className="animate-spin" />} {busy ? 'Making the file…' : `Download ${format.toUpperCase()}`}</button>
          {canShare && format !== 'svg' && <button type="button" className={`${ghost} min-h-11`} disabled={busy} onClick={() => onRun({ ...choice, pages: format === 'pdf' ? choice.pages : 'this', share: true })}>Share…</button>}
        </div>
        <p className="text-xs text-gray-400">Free, unless the design came from the Premium library. Then you see the price before anything is charged.</p>
      </div>
    </Modal>
  );
}

/* ── page size ─────────────────────────────────────────────────────────── */

export function SizeDialog({ page, onApply, onCopy, onClose }: { page: DesignPage; onApply: (w: number, h: number, mode: RefitMode) => void; onCopy: (w: number, h: number, label: string) => void; onClose: () => void }) {
  const [mode, setMode] = useState<RefitMode>('fit');
  const [asCopy, setAsCopy] = useState(false);
  const [unit, setUnit] = useState<Unit>('px');
  const [dpi, setDpi] = useState(PRINT_DPI);
  const [w, setW] = useState(String(page.width));
  const [h, setH] = useState(String(page.height));
  const use = (width: number, height: number, label: string) => { if (asCopy) onCopy(width, height, label); else onApply(width, height, mode); };
  const [pw, ph] = [toPixels(Number(w), unit, dpi), toPixels(Number(h), unit, dpi)];
  return (
    <Modal title="Page size" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex gap-1.5">{([[false, 'Change this page'], [true, 'Add a copy at that size']] as const).map(([k, l]) => <button key={l} type="button" aria-pressed={asCopy === k} className={`${chip(asCopy === k)} flex-1`} onClick={() => setAsCopy(k)}>{l}</button>)}</div>
        {!asCopy && <div><p className="mb-1 text-xs text-gray-300">When the shape changes</p><div className="flex gap-1.5">{([['fit', 'Keep proportions'], ['stretch', 'Fill the new page']] as [RefitMode, string][]).map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} className={`${chip(mode === k)} flex-1`} onClick={() => setMode(k)}>{l}</button>)}</div></div>}
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (pw > 0 && ph > 0) use(pw, ph, 'Custom size'); }}>
          <label className="text-xs text-gray-300">Width<input inputMode="decimal" className={`${field} mt-1 !w-24`} value={w} onChange={(e) => setW(e.target.value)} /></label>
          <label className="text-xs text-gray-300">Height<input inputMode="decimal" className={`${field} mt-1 !w-24`} value={h} onChange={(e) => setH(e.target.value)} /></label>
          <select aria-label="Unit" className={`${field} !w-20`} value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>{['px', 'mm', 'cm', 'in'].map((u) => <option key={u}>{u}</option>)}</select>
          {unit !== 'px' && <label className="text-xs text-gray-300">Dots per inch<input type="number" min={72} max={600} className={`${field} mt-1 !w-20`} value={dpi} onChange={(e) => setDpi(Math.min(600, Math.max(72, Number(e.target.value) || PRINT_DPI)))} /></label>}
          <button className={solid} disabled={!(pw > 0 && ph > 0)}>Use this size</button>
        </form>
        {PRESET_GROUPS.map((g) => (
          <section key={g}><h3 className="mb-1 text-xs font-semibold text-gray-300">{g}</h3>
            <div className="grid gap-1 sm:grid-cols-2">{PRESETS.filter((p) => p.group === g).map((p) => { const s = presetPixels(p); return <button key={p.id} type="button" title={p.note} className={`${chip(s.width === page.width && s.height === page.height)} flex justify-between gap-2 text-left`} onClick={() => use(s.width, s.height, p.label)}><span className="truncate">{p.label}</span><span className="shrink-0 text-gray-400">{describeSize(s.width, s.height, p.unit, p.dpi)}</span></button>; })}</div>
          </section>
        ))}
        <p className="text-xs text-gray-400">These are sizes in common use. Platforms change theirs, so check anything critical with the platform or your printer.</p>
      </div>
    </Modal>
  );
}

/* ── versions ──────────────────────────────────────────────────────────── */

export function DesignVersionsDialog({ project, onRestore, onKeep, onClose }: { project: string; onRestore: (v: DesignVersion) => void; onKeep: (name: string) => Promise<unknown>; onClose: () => void }) {
  const [list, setList] = useState<DesignVersion[] | null>(null);
  const [name, setName] = useState('');
  const load = () => void listVersions(project).then(setList);
  useEffect(load, [project]);
  return (
    <Modal title="Version history" onClose={onClose}>
      <div className="space-y-3" data-testid="design-versions">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void onKeep(name.trim() || 'Kept by you').then(() => { setName(''); load(); }); }}>
          <input aria-label="Name this version" placeholder="Name this version" maxLength={60} className={`${field} min-w-0 flex-1`} value={name} onChange={(e) => setName(e.target.value)} />
          <button className={solid}>Keep this version</button>
        </form>
        {list && !list.length && <Empty>No versions yet. One is kept each time you save, before big changes, and every few minutes while you work.</Empty>}
        <ul className="divide-y divide-white/10">{list?.map((v) => (
          <li key={v.id} className="flex items-center gap-3 py-2 text-sm">
            {v.doc.pages[0] && <span className="w-14 shrink-0 overflow-hidden rounded border border-white/10"><DesignSurface page={v.doc.pages[0]} accent={v.doc.accent ?? '#4f46e5'} /></span>}
            <span className="min-w-0 flex-1"><span className="block truncate">{v.label}</span><span className="block text-xs text-gray-400">{new Date(v.at).toLocaleString()} · {v.doc.pages.reduce((n, p) => n + p.objects.length, 0)} layers</span></span>
            <button type="button" className={ghost} onClick={() => onRestore(v)}>Restore</button>
          </li>
        ))}</ul>
        <p className="text-xs text-gray-400">Kept in this browser, on this device. Restoring is an ordinary change, so Undo takes it back.</p>
      </div>
    </Modal>
  );
}

export function PieceDialog({ onSave, onClose }: { onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Modal title="Save to reuse" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave(name.trim() || 'Saved piece'); }}>
        <p className="text-sm text-gray-300">Keeps what you selected, layers and all, under Elements, Saved pieces. It stays on this device.</p>
        <input autoFocus aria-label="Name for this piece" className={field} maxLength={60} placeholder="For example: Price badge" value={name} onChange={(e) => setName(e.target.value)} />
        <button className={`${solid} w-full`}>Save</button>
      </form>
    </Modal>
  );
}
