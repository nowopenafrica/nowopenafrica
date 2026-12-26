import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { DesignDocument } from '../../../lib/studio/designDocument';
import DesignSurface from '../DesignSurface';

/** The finished pages with nothing round them. */
export default function Preview({ doc, start, onClose }: { doc: DesignDocument; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const box = useRef<HTMLDivElement | null>(null);
  const page = doc.pages[Math.min(i, doc.pages.length - 1)];
  const go = (by: number) => setI((n) => Math.min(doc.pages.length - 1, Math.max(0, n + by)));
  useEffect(() => { box.current?.focus(); }, []);
  const btn = 'grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30';
  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Preview" className="fixed inset-0 z-[92] grid place-items-center bg-black/95 p-4 outline-none"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); }}>
      <div style={{ width: `min(calc(100vw - 32px), calc((100vh - 120px) * ${page.width / page.height}))` }}><DesignSurface page={page} accent={doc.accent ?? '#4f46e5'} /></div>
      <button type="button" className={`${btn} absolute right-3 top-3`} onClick={onClose} aria-label="Close the preview"><X size={18} /></button>
      {doc.pages.length > 1 && (
        <div className="absolute bottom-3 flex items-center gap-3 text-sm text-white">
          <button type="button" className={btn} disabled={i === 0} onClick={() => go(-1)} aria-label="Page before"><ChevronLeft size={18} /></button>
          {i + 1} of {doc.pages.length}
          <button type="button" className={btn} disabled={i === doc.pages.length - 1} onClick={() => go(1)} aria-label="Next page"><ChevronRight size={18} /></button>
        </div>
      )}
    </div>
  );
}
