import { X } from 'lucide-react';
import { keyLabel, SHORTCUTS } from '../../lib/studio/shortcuts';

/**
 * Every Design Studio shortcut, read from the same table the key handler
 * uses, so this list cannot promise a key that does nothing.
 */
export default function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  /* Redo and Delete each have two bindings; show them on one row. */
  const rows = new Map<string, string[]>();
  for (const b of SHORTCUTS) rows.set(b.label, [...(rows.get(b.label) ?? []), keyLabel(b, mac)]);
  rows.set('Nudge (Shift for a bigger step)', ['Arrow keys']);

  return (
    <div className="fixed inset-0 z-[95] grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl dark:bg-gray-900" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold">Keyboard shortcuts</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            <X size={15} />
          </button>
        </div>
        <dl className="max-h-[70vh] divide-y divide-gray-100 overflow-y-auto text-xs dark:divide-gray-800">
          {[...rows].map(([name, keys]) => (
            <div key={name} className="flex items-center justify-between py-1.5">
              <dt>{name}</dt>
              <dd className="flex gap-1">
                {keys.map((k) => (
                  <kbd key={k} className="rounded border border-gray-300 bg-gray-50 px-1.5 py-0.5 font-mono text-[11px] dark:border-gray-700 dark:bg-gray-800">{k}</kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
