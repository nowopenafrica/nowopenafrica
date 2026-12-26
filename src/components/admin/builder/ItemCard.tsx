import { useRef, useState } from 'react';
import { Check, Loader2, Pencil, Undo2, X } from 'lucide-react';

import MediaThumb from './MediaThumb';
import SmartImg from '../../SmartImg';
import { Pill, ui } from '../../promote/admin/PlacementDraftForm';
import CollectionPictures from './CollectionPictures';
import { picturesOf } from '../../../../supabase/functions/_shared/businessBuilder';
import { faqList } from '../../../lib/businessProfile';
import {
  chooseValue, FIELD_LABEL, KIND_LABEL, LIST_FIELDS, moveValue, placeLabel, placesFor, type BuilderItem, type BuilderSource, type ItemKind,
} from '../../../lib/businessBuilder';

export interface ItemActions {
  approve: (i: BuilderItem) => Promise<void>;
  undo: (i: BuilderItem) => Promise<void>;
  reject: (i: BuilderItem, rejected: boolean) => Promise<void>;
  update: (i: BuilderItem, value: Record<string, unknown>, kind?: ItemKind) => Promise<void>;
}

const LONG = ['description', 'about', 'story', 'mission', 'vision', 'address', 'opening_hours'];
const text = (v: unknown) => (v == null ? '' : String(v));

/** Any draft or live value in words. */
export function ValueText({ field, value }: { field: string | null; value: unknown }) {
  if (field === 'faqs') {
    return <dl className="space-y-2">{faqList(value).map((f, i) => (
      <div key={i}><dt className="font-semibold">{f.q}</dt><dd>{f.a}</dd></div>
    ))}</dl>;
  }
  if (Array.isArray(value)) return <ul className="list-disc space-y-1 pl-5">{value.map((v, i) => <li key={i}>{text(v)}</li>)}</ul>;
  return <p className="whitespace-pre-line break-words">{text(value)}</p>;
}

function Editor({ item, onSave, onCancel }: { item: BuilderItem; onSave: (v: Record<string, unknown>) => void; onCancel: () => void }) {
  const [v, setV] = useState<Record<string, unknown>>(item.value);
  const isList = LIST_FIELDS.includes(item.field ?? '');
  const [lines, setLines] = useState(() => (Array.isArray(item.value.value) ? item.value.value.map(text).join('\n') : ''));
  const faqs = faqList(v.value);
  const field = (key: string, label: string, long = false) => (
    <label key={key} className={ui.label}>{label}
      {long
        ? <textarea className={ui.field} rows={4} value={text(v[key])} onChange={(e) => setV({ ...v, [key]: e.target.value })} />
        : <input className={`${ui.field} min-h-[44px]`} value={text(v[key])} onChange={(e) => setV({ ...v, [key]: e.target.value })} />}
    </label>
  );
  const save = () => {
    if (isList) onSave({ ...v, value: lines.split('\n').map((l) => l.trim()).filter(Boolean) });
    else if (item.kind === 'field' && item.field !== 'faqs') onSave({ ...v, value: text(v.value).trim() });
    // Wording a person has rewritten is no longer the AI's.
    else if (v.description !== item.value.description) onSave({ ...v, description_written: false });
    else onSave(v);
  };
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {item.kind === 'field' && item.field === 'faqs' && faqs.map((f, n) => {
        const set = (p: Partial<typeof f>) => setV({ ...v, value: faqs.map((x, m) => (m === n ? { ...x, ...p } : x)) });
        return (
          <fieldset key={n} className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
            <input className={ui.field} aria-label={`Question ${n + 1}`} value={f.q} onChange={(e) => set({ q: e.target.value })} />
            <textarea className={ui.field} rows={2} aria-label={`Answer ${n + 1}`} value={f.a} onChange={(e) => set({ a: e.target.value })} />
          </fieldset>
        );
      })}
      {isList && <label className={ui.label}>One per line<textarea className={ui.field} rows={5} value={lines} onChange={(e) => setLines(e.target.value)} /></label>}
      {item.kind === 'field' && item.field !== 'faqs' && !isList && field('value', FIELD_LABEL[item.field ?? ''] ?? 'Value', LONG.includes(item.field ?? ''))}
      {(item.kind === 'service' || item.kind === 'product') && <>{field('name', 'Name')}{field('description', 'Description', true)}{field('price', 'Price')}</>}
      {item.kind === 'project' && <>{field('title', 'Title')}{field('summary', 'Summary', true)}</>}
      {['gallery', 'logo', 'cover'].includes(item.kind) && field('caption', 'Caption')}
      <div className="flex gap-2">
        <button className={`${ui.primary} min-h-[44px]`}>Save</button>
        <button type="button" className={`${ui.btn} min-h-[44px]`} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function ItemCard({ item, sources, pictures, current, actions, disabled, choices, onMakeLogo, onStill, owner }: {
  item: BuilderItem;
  sources: BuilderSource[];
  pictures: Record<string, string>;
  /** What the page says now, when approving would replace it. */
  current: unknown;
  actions: ItemActions;
  disabled: boolean;
  /** Pictures a portfolio entry may show. */
  choices?: BuilderSource[];
  onMakeLogo?: () => void;
  /** Make a picture from this moment of a video. */
  onStill?: (s: BuilderSource, seconds: number) => Promise<void>;
  owner?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const media = sources.find((s) => s.id === item.value.image_source);
  const film = media?.kind === 'video' || media?.kind === 'embed';
  const places = placesFor(media?.kind ?? 'image', media?.url ?? null);
  const label = film ? placeLabel(item.kind, true) : item.kind === 'field' ? FIELD_LABEL[item.field ?? ''] ?? item.field : KIND_LABEL[item.kind];
  const pic = item.value.image_source as string | null | undefined;
  const shown = item.kind === 'project' ? picturesOf(item.value) : [];
  const from = sources.filter((s) => item.source_ids.includes(s.id));
  const name = text(item.value.name ?? item.value.title);
  const isPicture = ['logo', 'cover', 'gallery'].includes(item.kind);
  const run = async (work: () => Promise<void>) => { setBusy(true); await work(); setBusy(false); };
  const off = busy || disabled;
  const hasCurrent = current != null && current !== '' && !(Array.isArray(current) && !current.length);

  return (
    <article aria-label={`${label}${name ? `: ${name}` : ''}`} className={`${ui.card} ${item.status === 'rejected' ? 'opacity-70' : ''}`}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-sm font-bold text-gray-900 dark:text-white">{label}</h3>
        {item.typed ? <Pill tone="gray">{owner ? 'Edited by you' : 'Edited by an admin'}</Pill>
          : item.origin === 'found' ? <Pill tone="blue">Found in your materials</Pill> : <Pill tone="amber">Written by AI</Pill>}
        {!!item.value.description_written && <Pill tone="amber">Description written by AI</Pill>}
        {item.status === 'approved' && <Pill tone="green">On the page</Pill>}
        {item.status === 'rejected' && <Pill tone="red">Rejected</Pill>}
      </header>

      <div className="mt-3 text-sm text-gray-800 dark:text-gray-200">
        {editing ? (
          <Editor item={item} onCancel={() => setEditing(false)} onSave={(v) => { setEditing(false); void run(() => actions.update(item, v)); }} />
        ) : (
          <div className="flex gap-4">
            {pic && media?.kind === 'video' && <video ref={player} src={pictures[pic]} controls muted playsInline preload="metadata" aria-label={text(item.value.caption) || name || 'Video'} className="h-40 w-56 max-w-[60%] shrink-0 rounded-lg bg-black object-contain" />}
            {pic && media?.kind === 'embed' && <MediaThumb src={pictures[pic]} alt={text(item.value.caption) || name} className="h-40 w-40 shrink-0 rounded-lg" />}
            {pic && !film && <SmartImg src={pictures[pic]} alt={text(item.value.caption) || name} className="h-28 w-28 shrink-0 rounded-lg bg-gray-100 object-contain dark:bg-gray-800" />}
            <div className="min-w-0 flex-1 space-y-1">
              {item.kind === 'field' ? <ValueText field={item.field} value={item.value.value} /> : (
                <>
                  {name && <p className="font-semibold">{name}</p>}
                  {!!item.value.price && <p>{text(item.value.price)}</p>}
                  <p className="whitespace-pre-line">{text(item.value.description ?? item.value.summary ?? item.value.caption)}</p>
                </>
              )}
            </div>
          </div>
        )}
        {picking ? (
          <div className="mt-3">
            <CollectionPictures choices={choices ?? []} pictures={pictures} chosen={shown} disabled={off} onCancel={() => setPicking(false)}
              onSave={([cover, ...images]) => { setPicking(false); void run(() => actions.update(item, { ...item.value, image_source: cover, images })); }} />
          </div>
        ) : shown.length > 1 && (
          <ul aria-label="Pictures in this collection" className="mt-3 flex flex-wrap gap-2">
            {shown.slice(1).map((id) => <li key={id}><SmartImg src={pictures[id]} alt={sources.find((s) => s.id === id)?.reading?.image?.subject ?? ''} className="h-16 w-16 rounded object-cover" /></li>)}
          </ul>
        )}
      </div>

      {item.status === 'pending' && hasCurrent && (
        <div className="mt-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-700 dark:bg-gray-800 dark:text-gray-300">
          <p className="mb-1 text-xs font-semibold">On the page now. Approving replaces it.</p>
          {isPicture ? <MediaThumb src={text(current)} alt="" className="h-16 w-24 rounded object-contain" /> : <ValueText field={item.field} value={current} />}
        </div>
      )}

      {(from.length > 0 || item.evidence) && (
        <p className="mt-3 text-xs text-gray-600 dark:text-gray-300">
          From {from.map((s) => s.label).join(', ') || 'a removed material'}
          {item.evidence && <>: <q>{item.evidence}</q></>}
        </p>
      )}
      {item.note && item.status === 'pending' && <p className="mt-2 text-sm font-medium text-amber-800 dark:text-amber-300">{item.note}</p>}

      {item.status === 'pending' && item.needs_choice && !editing && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Choose one">
          <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={() => void run(() => actions.update(item, item.value))}>
            {item.alternatives.length && !isPicture ? <>Use “{text(item.kind === 'field' ? item.value.value : item.value.price)}”</> : 'Yes, use this one'}
          </button>
          {item.alternatives.map((a, n) => (
            <button key={n} className={`${ui.btn} min-h-[44px] text-left`} disabled={off} onClick={() => void run(() => actions.update(item, chooseValue(item, a.value)))}>
              {isPicture ? <><SmartImg src={pictures[text(a.value)]} alt="" className="h-9 w-9 rounded object-contain" /> Use this instead</> : <>Use “{text(a.value)}”</>}
            </button>
          ))}
        </div>
      )}

      {!editing && !picking && (
        <footer className="mt-4 flex flex-wrap items-center gap-2">
          {item.status === 'pending' && (
            <>
              <button className={`${ui.primary} min-h-[44px]`} disabled={off || item.needs_choice} onClick={() => void run(() => actions.approve(item))}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Approve
              </button>
              <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
              {item.kind === 'project' && !film && !!choices?.length && <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={() => setPicking(true)}>{shown.length ? 'Change pictures' : 'Add pictures'}</button>}
              {item.kind === 'logo' && onMakeLogo && <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={onMakeLogo}>Crop or remove background</button>}
              {media?.kind === 'video' && onStill && <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={() => void run(() => onStill(media, player.current?.currentTime ?? 0))}>Make a picture from this moment</button>}
              <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={() => void run(() => actions.reject(item, true))}><X size={16} /> Reject</button>
              {pic && places.length > 1 && (
                <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-300"><span className="whitespace-nowrap">{film ? 'Use video as' : 'Use picture as'}</span>
                  <select className={`${ui.field} min-h-[44px] w-auto`} disabled={off} value={item.kind}
                    onChange={(e) => { const k = e.target.value as ItemKind; void run(() => actions.update(item, moveValue(item, k), k)); }}>
                    {places.map((p) => <option key={p} value={p}>{placeLabel(p, film)}</option>)}
                  </select>
                </label>
              )}
            </>
          )}
          {item.status === 'approved' && <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={() => void run(() => actions.undo(item))}><Undo2 size={16} /> Undo</button>}
          {item.status === 'rejected' && <button className={`${ui.btn} min-h-[44px]`} disabled={off} onClick={() => void run(() => actions.reject(item, false))}><Undo2 size={16} /> Bring back</button>}
        </footer>
      )}
    </article>
  );
}
