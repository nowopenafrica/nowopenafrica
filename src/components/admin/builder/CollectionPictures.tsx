import { useState } from 'react';

import SmartImg from '../../SmartImg';
import { ui } from '../../promote/admin/PlacementDraftForm';
import type { BuilderSource } from '../../../lib/businessBuilder';

/** Choose a collection's pictures. The first one chosen is its cover. */
export default function CollectionPictures({ choices, pictures, chosen, name, onSave, onCancel, disabled }: {
  choices: BuilderSource[];
  pictures: Record<string, string>;
  chosen: string[];
  /** Given when the collection is new and needs a name. */
  name?: string;
  onSave: (ids: string[], name: string) => void;
  onCancel: () => void;
  disabled: boolean;
}) {
  const [ids, setIds] = useState(chosen);
  const [title, setTitle] = useState(name ?? '');
  const isNew = name !== undefined;
  const toggle = (id: string) => setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave(ids, title.trim()); }}>
      {isNew && <label className={ui.label}>Collection name<input className={`${ui.field} min-h-[44px]`} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>}
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {choices.map((s) => {
          const n = ids.indexOf(s.id);
          const label = s.reading?.image?.subject || s.label;
          return (
            <li key={s.id}>
              <button type="button" aria-pressed={n >= 0} aria-label={label} title={label} onClick={() => toggle(s.id)}
                className={`relative block w-full rounded-lg border-2 p-0.5 ${n >= 0 ? 'border-green-700' : 'border-transparent opacity-70'}`}>
                <SmartImg src={pictures[s.id]} alt="" className="aspect-square w-full rounded object-cover" />
                {n >= 0 && <span className="absolute left-1.5 top-1.5 rounded bg-green-700 px-1.5 text-xs font-bold text-white">{n === 0 ? 'Cover' : n + 1}</span>}
              </button>
              {n > 0 && <button type="button" className="min-h-[44px] w-full text-xs font-semibold text-gray-700 underline dark:text-gray-300" onClick={() => setIds([s.id, ...ids.filter((x) => x !== s.id)])}>Make cover</button>}
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2">
        <button className={`${ui.primary} min-h-[44px]`} disabled={disabled || ids.length < (isNew ? 2 : 1) || (isNew && !title.trim())}>Save</button>
        <button type="button" className={`${ui.btn} min-h-[44px]`} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
