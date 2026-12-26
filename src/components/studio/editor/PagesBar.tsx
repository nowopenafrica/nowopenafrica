import { memo } from 'react';
import { ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import type { DesignDocument, DesignPage } from '../../../lib/studio/designDocument';
import { pageLabel } from '../../../lib/studio/pages';
import { iconBtn } from '../../video/studioUi';
import DesignSurface from '../DesignSurface';

const Thumb = memo(function Thumb({ page, accent }: { page: DesignPage; accent: string }) {
  const tall = page.height > page.width;
  return <span className="pointer-events-none block" style={{ width: tall ? 44 * (page.width / page.height) : 44, maxHeight: 44 }}><DesignSurface page={page} accent={accent} /></span>;
});

/** The pages of the design, each its own size. */
export default function PagesBar({ doc, index, onGo, onAdd, onCopy, onRemove, onMove }: {
  doc: DesignDocument; index: number; onGo: (i: number) => void; onAdd: () => void; onCopy: () => void; onRemove: () => void; onMove: (to: number) => void;
}) {
  const many = doc.pages.length > 1;
  return (
    <div className="flex h-16 shrink-0 items-center gap-1.5 border-t border-white/10 bg-[#121419] px-2" data-testid="pages-bar">
      <ol className="flex min-w-0 items-center gap-1.5 overflow-x-auto py-1" aria-label="Pages">
        {doc.pages.map((p, i) => (
          <li key={p.id} className="shrink-0">
            <button type="button" aria-current={i === index ? 'page' : undefined} onClick={() => onGo(i)} title={`${pageLabel(p, i)}: ${p.width} × ${p.height}`} aria-label={`Go to ${pageLabel(p, i)}`}
              className={`flex h-[54px] items-center gap-1.5 rounded-md border px-1.5 text-xs ${i === index ? 'border-green-500 bg-green-600/15' : 'border-white/10 hover:border-white/30'}`}>
              <span className="text-gray-300">{i + 1}</span><Thumb page={p} accent={doc.accent ?? '#4f46e5'} />
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className={`${iconBtn} !flex shrink-0 items-center gap-1 whitespace-nowrap text-xs`} onClick={onAdd}><Plus size={15} /> Add page</button>
      <button type="button" className={`${iconBtn} shrink-0`} aria-label="Copy this page" title="Copy this page" onClick={onCopy}><Copy size={15} /></button>
      {many && (
        <>
          <button type="button" className={`${iconBtn} shrink-0`} aria-label="Move this page earlier" title="Move this page earlier" disabled={index === 0} onClick={() => onMove(index - 1)}><ChevronLeft size={15} /></button>
          <button type="button" className={`${iconBtn} shrink-0`} aria-label="Move this page later" title="Move this page later" disabled={index === doc.pages.length - 1} onClick={() => onMove(index + 1)}><ChevronRight size={15} /></button>
          <button type="button" className={`${iconBtn} shrink-0`} aria-label="Delete this page" title="Delete this page" onClick={onRemove}><Trash2 size={15} /></button>
        </>
      )}
    </div>
  );
}
