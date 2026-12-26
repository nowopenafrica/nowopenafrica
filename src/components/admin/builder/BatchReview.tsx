import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import MediaThumb from './MediaThumb';
import { ui } from '../../promote/admin/PlacementDraftForm';
import { ValueText } from './ItemCard';
import { publishItem, signedPictures } from '../../../lib/builderMaterials';
import { loadReview, REVIEW_PAGE, type QueueRow, type ReviewCard } from '../../../lib/builderQueue';
import { FIELD_LABEL, KIND_LABEL, type BuilderItem } from '../../../lib/businessBuilder';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const labelOf = (i: BuilderItem) => (i.kind === 'field' ? FIELD_LABEL[i.field ?? ''] ?? i.field : KIND_LABEL[i.kind]);
const details = (n: number) => `${n} ${n === 1 ? 'detail' : 'details'}`;

/** Approve many at once, but only what is on this screen. */
export default function BatchReview({ rows, onChanged }: { rows: QueueRow[]; onChanged: () => Promise<void> }) {
  const [page, setPage] = useState(0);
  const [cards, setCards] = useState<ReviewCard[] | null>(null);
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string[]>([]);

  const pages = Math.max(1, Math.ceil(rows.length / REVIEW_PAGE));
  const at = Math.min(page, pages - 1);
  // The rows are re-read on a timer; reload only when the page holds different work.
  const here = useMemo(() => rows.slice(at * REVIEW_PAGE, (at + 1) * REVIEW_PAGE), [rows, at]);
  const key = here.map((r) => `${r.session_id}:${r.pending}`).join();
  const load = useCallback(async () => {
    try {
      const c = await loadReview(here);
      setPictures(await signedPictures(c.flatMap((x) => x.sources)));
      setCards(c);
      setChosen((s) => new Set(c.filter((x) => x.ready.length && s.has(x.row.session_id)).map((x) => x.row.session_id)));
    } catch (e) { setSaid([errText(e)]); setCards([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { if (!busy) void load(); }, [load, busy]);

  const picked = (cards ?? []).filter((c) => chosen.has(c.row.session_id));
  const total = picked.reduce((n, c) => n + c.ready.length, 0);
  const approve = async () => {
    const problems: string[] = [];
    let n = 0, done = 0;
    setSaid([]);
    for (const c of picked) {
      for (const i of c.ready) {
        setBusy(`Approving ${++n} of ${total}…`);
        try {
          const r = await publishItem(i, c.row.business_id, c.sources);
          if (r.ok) done += 1;
          else problems.push(`${c.row.name}: ${labelOf(i)} changed on the page after the draft was made. Open it to compare.`);
        } catch (e) { problems.push(`${c.row.name}: ${errText(e)}`); }
      }
    }
    setChosen(new Set());
    setSaid([`${details(done)} published.`, ...problems]);
    await onChanged();
    setBusy(null);
  };

  if (!rows.length) return <p className={`${ui.card} text-sm text-gray-700 dark:text-gray-300`}>Nothing to review yet. Drafts appear here as businesses are read.</p>;
  return (
    <section aria-label="Review" className="space-y-4">
      <p className="text-sm text-gray-700 dark:text-gray-300">Tick the businesses that look right. Approving publishes exactly the details shown. AI wording, choices and anything doubtful are never included. Open the business for those.</p>
      <div role="status" className="space-y-1 text-sm">{said.map((m, n) => <p key={n} className={n ? 'text-amber-800 dark:text-amber-300' : 'font-semibold text-gray-900 dark:text-white'}>{m}</p>)}</div>
      {!cards && <p className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"><Loader2 size={16} className="animate-spin" /> Opening the drafts…</p>}

      {cards?.map(({ row, ready, rest, otherName, sources }) => (
        <article key={row.session_id} aria-label={row.name} className={ui.card}>
          <header className="flex flex-wrap items-center gap-3">
            <label className="mr-auto flex min-h-[44px] min-w-0 items-center gap-3">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-green-700" disabled={!ready.length || !!busy} checked={chosen.has(row.session_id)}
                onChange={() => setChosen((s) => { const n = new Set(s); if (!n.delete(row.session_id)) n.add(row.session_id); return n; })} />
              <span className="min-w-0">
                <span className="block truncate font-bold text-gray-900 dark:text-white">{row.name}</span>
                <span className="block text-xs text-gray-600 dark:text-gray-300">{[row.category, row.location].filter(Boolean).join(', ')}</span>
              </span>
            </label>
            {rest > 0 && <span className="text-sm text-gray-700 dark:text-gray-300">{rest} more to check one by one</span>}
            <Link to={`/admin/builder/${row.business_id}`} aria-label={`Open ${row.name}`} className={`${ui.btn} min-h-[44px]`}>Open</Link>
          </header>
          {otherName && <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">A material here does not name this business, so its details are left out. Open it to check it is the right one.</p>}
          {ready.length > 0 ? (
            <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {ready.map((i) => {
                const pic = pictures[String(i.value.image_source ?? '')];
                return (
                  <div key={i.id} className="flex min-w-0 gap-3 text-sm">
                    {pic && <MediaThumb src={pic} alt="" className="h-14 w-14 shrink-0 rounded object-cover" />}
                    <div className="min-w-0">
                      <dt className="text-xs font-semibold text-gray-600 dark:text-gray-300">{labelOf(i)}</dt>
                      <dd className="text-gray-900 dark:text-white">
                        {i.kind === 'field' ? <ValueText field={i.field} value={i.value.value} /> : (
                          <>
                            <p className="break-words">{[i.value.name ?? i.value.title ?? i.value.caption, i.value.price].filter(Boolean).join(', ') || KIND_LABEL[i.kind]}</p>
                            {!!(i.value.description ?? i.value.summary) && <p className="break-words text-gray-700 dark:text-gray-300">{String(i.value.description ?? i.value.summary)}</p>}
                          </>
                        )}
                        <p className="text-xs text-gray-600 dark:text-gray-400">From {sources.filter((s) => i.source_ids.includes(s.id)).map((s) => s.label).join(', ')}</p>
                      </dd>
                    </div>
                  </div>
                );
              })}
            </dl>
          ) : <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">Nothing here can be approved together.</p>}
        </article>
      ))}

      {pages > 1 && (
        <div className="flex items-center gap-2">
          <button className={`${ui.btn} min-h-[44px]`} disabled={!at || !!busy} onClick={() => { setChosen(new Set()); setCards(null); setPage(at - 1); }}>Previous</button>
          <button className={`${ui.btn} min-h-[44px]`} disabled={at + 1 >= pages || !!busy} onClick={() => { setChosen(new Set()); setCards(null); setPage(at + 1); }}>Next</button>
          <span className="text-sm text-gray-700 dark:text-gray-300">Page {at + 1} of {pages}</span>
        </div>
      )}
      {(total > 0 || busy) && (
        <div className={`${ui.card} sticky bottom-3 flex flex-wrap items-center gap-3 shadow-lg`}>
          <p className="mr-auto text-sm font-semibold text-gray-900 dark:text-white">{busy ?? `${details(total)} for ${picked.length} ${picked.length === 1 ? 'business' : 'businesses'}`}</p>
          <button className={`${ui.primary} min-h-[44px]`} disabled={!!busy || !total} onClick={() => void approve()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Approve and publish</button>
        </div>
      )}
    </section>
  );
}
