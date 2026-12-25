import { useEffect, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Pill, ui } from '../../promote/admin/PlacementDraftForm';
import { findBusinesses, MAX_BATCH, queueBusinesses, type Candidate, type LinkFilter, type Queued } from '../../../lib/builderQueue';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const FILTERS: [LinkFilter, string][] = [
  ['any', 'Has a website or Instagram'], ['website', 'Has a website'], ['instagram', 'Has Instagram'], ['none', 'No link (I will add files)'], ['all', 'All unclaimed'],
];
const PAGE = 50;

/** Pick unclaimed listings and put them in one batch. */
export default function ChooseBusinesses({ onQueued }: { onQueued: (r: Queued) => Promise<void> }) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [links, setLinks] = useState<LinkFilter>('any');
  const [offset, setOffset] = useState(0);
  const [found, setFound] = useState<{ total: number; rows: Candidate[] } | null>(null);
  const [chosen, setChosen] = useState<Map<string, string>>(new Map());
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => { const t = setTimeout(() => { setSearch(text.trim()); setOffset(0); }, 350); return () => clearTimeout(t); }, [text]);
  useEffect(() => {
    let live = true;
    setFound(null);
    findBusinesses(search, links, offset).then((r) => { if (live) { setFound(r); setProblem(null); } }, (e) => { if (live) setProblem(errText(e)); });
    return () => { live = false; };
  }, [search, links, offset, version]);

  const toggle = (c: Candidate) => setChosen((m) => {
    const n = new Map(m);
    if (!n.delete(c.id) && n.size < MAX_BATCH) n.set(c.id, c.name);
    return n;
  });
  const rows = found?.rows ?? [];
  const allHere = rows.length > 0 && rows.every((r) => chosen.has(r.id));
  const togglePage = () => setChosen((m) => {
    const n = new Map(m);
    for (const r of rows) { if (allHere) n.delete(r.id); else if (n.size < MAX_BATCH) n.set(r.id, r.name); }
    return n;
  });
  const start = async () => {
    setBusy(true); setProblem(null);
    try {
      const r = await queueBusinesses([...chosen.keys()], name.trim() || `Batch of ${chosen.size}`);
      setChosen(new Map()); setName('');
      await onQueued(r);
      setVersion((v) => v + 1);
    } catch (e) { setProblem(errText(e)); }
    setBusy(false);
  };

  return (
    <section aria-label="Choose businesses" className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className={`${ui.label} min-w-[220px] flex-1`}>Search by name, category or place
          <span className="relative mt-1 block">
            <Search size={16} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input type="search" className={`${ui.field} min-h-[44px] pl-9`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Lekki, bakery, Mama Put" />
          </span>
        </label>
        <label className={ui.label}>Show
          <select className={`${ui.field} mt-1 min-h-[44px]`} value={links} onChange={(e) => { setLinks(e.target.value as LinkFilter); setOffset(0); }}>
            {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      {problem && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{problem}</p>}

      <div className={`${ui.card} p-0`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 px-4 py-2 dark:border-gray-700">
          <label className="mr-auto flex min-h-[44px] items-center gap-3 text-sm font-semibold text-gray-800 dark:text-gray-200">
            <input type="checkbox" className="h-5 w-5 accent-green-700" checked={allHere} disabled={!rows.length} onChange={togglePage} /> Select this page
          </label>
          <p role="status" className="text-sm text-gray-700 dark:text-gray-300">{found ? `${found.total.toLocaleString('en-GB')} found` : 'Searching…'}</p>
        </div>
        {!found && !problem && <p className="flex items-center gap-2 p-4 text-sm text-gray-600 dark:text-gray-300"><Loader2 size={16} className="animate-spin" /> Searching…</p>}
        {found && !rows.length && <p className="p-4 text-sm text-gray-700 dark:text-gray-300">No unclaimed business matches. Listings already in the builder are under Progress.</p>}
        <ul className="divide-y divide-gray-200 dark:divide-gray-700">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2">
              <label className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-green-700" checked={chosen.has(c.id)} disabled={!chosen.has(c.id) && chosen.size >= MAX_BATCH} onChange={() => toggle(c)} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-gray-900 dark:text-white">{c.name}</span>
                  <span className="block truncate text-xs text-gray-600 dark:text-gray-300">{[c.category, c.location].filter(Boolean).join(', ')}{c.missing.length ? ` · No ${c.missing.join(', ')}` : ''}</span>
                </span>
              </label>
              <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row">
                {c.website && <Pill tone="blue">Website</Pill>}
                {c.instagram && <Pill tone="blue">Instagram</Pill>}
                {!c.website && !c.instagram && <Pill tone="gray">No link</Pill>}
              </span>
              <Link to={`/admin/builder/${c.id}`} aria-label={`Open ${c.name} on its own`} className={`${ui.btn} min-h-[44px]`}>Open</Link>
            </li>
          ))}
        </ul>
        {found && found.total > PAGE && (
          <div className="flex items-center gap-2 border-t border-gray-200 px-4 py-2 dark:border-gray-700">
            <button className={`${ui.btn} min-h-[44px]`} disabled={!offset} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
            <button className={`${ui.btn} min-h-[44px]`} disabled={offset + PAGE >= found.total} onClick={() => setOffset(offset + PAGE)}>Next</button>
            <span className="text-sm text-gray-700 dark:text-gray-300">{offset + 1} to {Math.min(offset + PAGE, found.total)}</span>
          </div>
        )}
      </div>

      {chosen.size > 0 && (
        <form className={`${ui.card} sticky bottom-3 flex flex-wrap items-end gap-3 shadow-lg`} onSubmit={(e) => { e.preventDefault(); void start(); }}>
          <label className={`${ui.label} min-w-[200px] flex-1`}>Name this batch
            <input className={`${ui.field} mt-1 min-h-[44px]`} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={`Batch of ${chosen.size}`} />
          </label>
          <button type="button" className={`${ui.btn} min-h-[44px]`} onClick={() => setChosen(new Map())}>Clear</button>
          <button className={`${ui.primary} min-h-[44px]`} disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} Draft {chosen.size} {chosen.size === 1 ? 'page' : 'pages'}
          </button>
          {chosen.size >= MAX_BATCH && <p className="w-full text-xs text-amber-800 dark:text-amber-300">A batch holds {MAX_BATCH}. Start this one, then choose more.</p>}
        </form>
      )}
    </section>
  );
}
