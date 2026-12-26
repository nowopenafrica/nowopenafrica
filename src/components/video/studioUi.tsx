import type { ReactNode } from 'react';

/** Shared pieces of the video workspace: one dark palette, one control size. */
export const chip = (on: boolean) => `rounded-md border px-2 py-1.5 text-xs leading-tight transition-colors ${on ? 'border-green-500 bg-green-600/20 text-white' : 'border-white/10 bg-white/5 text-gray-200 hover:border-white/30'}`;
export const iconBtn = 'inline-grid h-8 min-w-8 place-items-center rounded-md px-1.5 text-gray-200 hover:bg-white/10 disabled:opacity-35 disabled:hover:bg-transparent';
export const field = 'w-full rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-sm text-white placeholder:text-gray-500 focus:border-green-500 focus:outline-none';
export const solid = 'inline-flex items-center justify-center gap-1.5 rounded-md bg-green-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-500 disabled:opacity-50';
export const ghost = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-sm text-gray-100 hover:bg-white/10 disabled:opacity-50';

/** What can be dragged from a panel onto the timeline. */
export type DragItem =
  | { kind: 'asset'; id: string } | { kind: 'sound'; id: string } | { kind: 'title'; id: string }
  | { kind: 'shape'; id: string } | { kind: 'background'; id: string } | { kind: 'adjust'; id: string } | { kind: 'transition'; id: string } | { kind: 'filter'; id: string } | { kind: 'motion'; id: string };
const MIME = 'application/x-nowopen-clip';
export const dragProps = (item: DragItem) => ({
  draggable: true,
  onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(MIME, JSON.stringify(item)); e.dataTransfer.effectAllowed = 'copy'; },
});
export const canDrop = (e: React.DragEvent) => e.dataTransfer.types.includes(MIME) || e.dataTransfer.types.includes('Files');
export function droppedItem(e: React.DragEvent): DragItem | null {
  try { return JSON.parse(e.dataTransfer.getData(MIME)) as DragItem; } catch { return null; }
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2 border-b border-white/10 pb-4 last:border-0">
      <div className="flex min-h-6 items-center justify-between gap-2"><h3 className="text-xs font-semibold text-gray-300">{title}</h3>{right}</div>
      {children}
    </section>
  );
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-md bg-white/5 px-3 py-2 text-xs leading-relaxed text-gray-300">{children}</p>;

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#16181d] text-gray-100 shadow-2xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" autoFocus onClick={onClose} aria-label="Close" className={iconBtn}>✕</button>
        </header>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
