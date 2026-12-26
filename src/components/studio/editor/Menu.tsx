import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Command } from './commands';

/** The right-click menu, and the same thing behind the phone's "more" button. */
export default function Menu({ at, items, onClose, label }: { at: { x: number; y: number }; items: (Command | '-')[]; onClose: () => void; label: string }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState(at);
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect();
    if (r) setPos({ x: Math.max(8, Math.min(at.x, window.innerWidth - r.width - 8)), y: Math.max(8, Math.min(at.y, window.innerHeight - r.height - 8)) });
    box.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [at]);
  useEffect(() => {
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', onClose);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('blur', onClose); };
  }, [onClose]);
  const step = (by: number) => {
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + by + all.length) % all.length]?.focus();
  };
  return (
    <div ref={box} role="menu" aria-label={label} style={{ left: pos.x, top: pos.y }} className="fixed z-[89] max-h-[calc(100vh-16px)] w-60 overflow-y-auto rounded-lg border border-white/15 bg-[#1b1e24] py-1 text-sm shadow-2xl"
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onClose(); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); step(e.key === 'ArrowDown' ? 1 : -1); }
      }}>
      {items.map((c, i) => (c === '-' ? <hr key={i} className="my-1 border-white/10" /> : (
        <button key={i} type="button" role="menuitem" disabled={c.disabled} onClick={() => { onClose(); c.run(); }}
          className={`flex min-h-8 w-full items-center justify-between gap-4 px-3 py-1 text-left hover:bg-white/10 focus:bg-white/10 focus:outline-none disabled:opacity-35 [@media(pointer:coarse)]:min-h-11 ${c.danger ? 'text-red-300' : 'text-gray-100'}`}>
          <span>{c.label}</span>{c.keys && <span className="shrink-0 text-xs text-gray-400 [@media(pointer:coarse)]:hidden">{c.keys}</span>}
        </button>
      )))}
    </div>
  );
}
