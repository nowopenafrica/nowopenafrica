/**
 * Spotlight Studio — the list of spotlights and the "New spotlight" form.
 * Opening one shows the workspace (?spotlight=<id>).
 */
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AlertTriangle, Loader2, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../ConfirmDialog';
import { confirmedFacts, handleFromInput, ownWordsFacts } from '../../../lib/spotlight/facts';
import { guardCopy, rulesCopy } from '../../../lib/spotlight/writer';
import { bestInstagramPost, linkedVideo, pickListingHero, platformStill } from '../../../lib/spotlight/media';
import { fileCandidateIfNeeded, nextIssue, research } from '../../../lib/spotlight/research';
import { createProject, deleteProject, findDuplicates, listProjects, logEvent, publicUrl } from '../../../lib/spotlight/store';
import { matchLabel, suggestBusinesses, type Suggestion } from '../../../lib/spotlight/suggest';
import { DEFAULT_DESIGN, heroOf, STATUS_LABEL, type SpotlightProject, type SpotlightStatus } from '../../../lib/spotlight/types';
import AutopilotView from './AutopilotView';
import SpotlightWorkspace from './SpotlightWorkspace';
import { btnPrimary, btnQuiet, card, hint, input, label, STATUS_TONE } from './ui';

type Filter = 'active' | 'all' | SpotlightStatus;


const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export default function SpotlightStudio() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('spotlight');
  const open = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('spotlight', id); else next.delete('spotlight');
    setParams(next, { replace: false });
  };

  if (openId) return <SpotlightWorkspace id={openId} onClose={() => open(null)} onOpen={open} />;
  const view = params.get('view') === 'autopilot' ? 'autopilot' : 'list';
  const setView = (v: 'list' | 'autopilot') => {
    const next = new URLSearchParams(params);
    if (v === 'autopilot') next.set('view', 'autopilot'); else next.delete('view');
    setParams(next, { replace: true });
  };
  return (
    <div className="space-y-4">
      <div role="tablist" className="inline-flex rounded-xl border border-gray-200 dark:border-gray-700 p-1 bg-white dark:bg-gray-900">
        {([['list', 'All spotlights'], ['autopilot', 'Autopilot']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
            className={`px-4 min-h-[40px] rounded-lg text-sm font-semibold ${view === k ? 'bg-blue-600 text-white' : 'text-gray-700 dark:text-gray-200'}`}>
            {l}
          </button>
        ))}
      </div>
      {view === 'autopilot' ? <AutopilotView onOpen={open} /> : <SpotlightList onOpen={open} />}
    </div>
  );
}

function SpotlightList({ onOpen }: { onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<SpotlightProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [toDelete, setToDelete] = useState<SpotlightProject | null>(null);
  const removeOne = async () => {
    const target = toDelete;
    setToDelete(null);
    if (!target) return;
    const r = await deleteProject(target.id);
    if (!r.ok) { toast.error(`Not deleted: ${r.error}`); return; }
    setRows((prev) => prev.filter((x) => x.id !== target.id));
    toast.success(r.filesLeft ? `Deleted. ${r.filesLeft} file(s) uploaded by someone else stay in storage.` : 'Deleted.');
  };

  const load = useCallback(async (pg = 0) => {
    setLoading(true);
    const r = await listProjects({ status: filter, q, page: pg });
    setLoading(false);
    if (r.error) { setError(r.error.message); return; }
    setError(null);
    setRows((prev) => (pg === 0 ? r.rows : [...prev, ...r.rows]));
    setMore(r.rows.length === r.pageSize);
    setPage(pg);
  }, [filter, q]);

  useEffect(() => { const t = setTimeout(() => void load(0), q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-bold uppercase tracking-widest">
            <Sparkles className="w-4 h-4" /> Spotlight Studio
          </div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mt-1">Business spotlights</h2>
          <p className={`${hint} mt-1 max-w-2xl`}>
            Enter a business’s Instagram handle. NowOpen reads its public profile and website, you confirm the facts,
            and the spotlight is laid out in every format: four image sizes, a PDF and an MP4.
          </p>
        </div>
      </header>

      <NewSpotlight onCreated={onOpen} />

      <section className={card}>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className={`${input} pl-9`} placeholder="Search by name or handle" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search spotlights" />
          </div>
          <select className={`${input} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filter by status">
            <option value="active">All except archived</option>
            <option value="all">Everything</option>
            {(Object.keys(STATUS_LABEL) as SpotlightStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>

        {error && <p className="text-sm text-red-600 mb-3">Could not load spotlights: {error}</p>}
        {!loading && !error && rows.length === 0 && (
          <p className={`${hint} py-10 text-center`}>No spotlights yet. Start one above with an Instagram handle.</p>
        )}
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const hero = heroOf(r.media);
            const src = hero ? (hero.storagePath ? publicUrl(hero.storagePath) : hero.url ?? '') : '';
            return (
              <li key={r.id} className="relative group">
                {r.status !== 'sent' && (
                  <button type="button" onClick={() => setToDelete(r)} aria-label={`Delete ${r.title}`} title="Delete"
                    className="absolute top-2 right-2 z-10 inline-flex items-center justify-center w-9 h-9 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button type="button" onClick={() => onOpen(r.id)}
                  className="w-full text-left flex gap-3 rounded-xl border border-gray-200 dark:border-gray-700 p-3 hover:border-blue-400 hover:shadow-sm transition bg-white dark:bg-gray-900">
                  <div className="w-16 h-20 rounded-lg overflow-hidden bg-blue-50 dark:bg-gray-800 flex-none">
                    {src && <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />}
                  </div>
                  <div className="min-w-0 flex-1 pr-8">
                    <div className="font-semibold text-gray-900 dark:text-white truncate">{r.title}</div>
                    <div className={`${hint} truncate`}>{r.instagramHandle ? `@${r.instagramHandle}` : 'No handle'}</div>
                    <div className="flex items-center gap-2 mt-2">
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                      {typeof r.quality.score === 'number' && <span className={hint}>Quality {r.quality.score}</span>}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
        {loading && <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-blue-600" /></div>}
        <ConfirmDialog
          open={!!toDelete}
          tone="danger"
          title={`Delete “${toDelete?.title ?? ''}”?`}
          message="This permanently deletes the spotlight, its facts, copy, media list, exports and activity, and the files you uploaded for it. It cannot be undone. To keep it but hide it, open it and use Archive."
          confirmLabel="Delete for good"
          onConfirm={() => void removeOne()}
          onCancel={() => setToDelete(null)}
        />
        {more && !loading && (
          <div className="flex justify-center mt-4"><button type="button" className={btnQuiet} onClick={() => void load(page + 1)}>Load more</button></div>
        )}
      </section>
    </div>
  );
}

function NewSpotlight({ onCreated }: { onCreated: (id: string) => void }) {
  const [handleText, setHandleText] = useState('');
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [dupes, setDupes] = useState<SpotlightProject[]>([]);
  const handle = handleFromInput(handleText);
  // NowOpen businesses as you type: name, @handle, phone, RC number, location, several words.
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  useEffect(() => {
    const text = handleText.trim();
    if (text.length < 2 || busy) { setSuggestions([]); return; }
    let alive = true;
    const t = setTimeout(async () => {
      const r = await suggestBusinesses(text, 6);
      if (alive) setSuggestions(r.rows);
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [handleText, busy]);

  const checkDupes = useCallback(async (h: string | null) => {
    if (!h) { setDupes([]); return; }
    const r = await findDuplicates(h, null);
    setDupes(r.error ? [] : r.rows);
  }, []);
  useEffect(() => { const t = setTimeout(() => void checkDupes(handle), 400); return () => clearTimeout(t); }, [handle, checkDupes]);

  const start = async (pick?: Suggestion) => {
    // A picked NowOpen listing is researched from the listing (its own Instagram, if it has one).
    const h = pick ? handleFromInput(pick.instagram ?? '') : handle;
    if (!pick && !h) { toast.error('Pick a business from the list, or type an Instagram handle or profile link.'); return; }
    setSuggestions([]);
    setBusy(pick ? `Reading ${pick.name}…` : 'Reading the Instagram profile and website…');
    const r = await research(h ?? '', { website: website.trim() || null, businessId: pick?.id ?? null });
    if (!r.instagram && !r.listing && !r.website) {
      setBusy(null);
      toast.error(r.problems.join(' ') || 'Nothing could be read for that handle.');
      return;
    }
    setBusy('Checking the listing…');
    // What the business states about itself comes in ticked (contacts print straight away); untick anything wrong.
    const facts = ownWordsFacts({ instagram: r.instagram, website: r.website, listing: r.listing });
    const hero = pickListingHero(r.gallery, r.listing);
    // The brand's best recent Instagram post (videos and Reels first) plays in the frame from Instagram.
    const best = bestInstagramPost(r.instagram?.profile?.media ?? []);
    const bestVideo = best?.permalink ? linkedVideo(best.permalink) : null;
    const featured = bestVideo
      ? [{ ...bestVideo, note: `Best recent Instagram post · ${count(best?.likeCount ?? 0, 'like')}, ${count(best?.commentsCount ?? 0, 'comment')}` }]
      : [];
    const featuredStill = bestVideo ? platformStill(bestVideo) : null;
    const filed = await fileCandidateIfNeeded(r);
    const issue = await nextIssue();
    const listingDupes = r.listing ? await findDuplicates(null, r.listing.id) : { rows: [], error: null };

    const { id, error } = await createProject({
      title: facts.name?.value || (h ? `@${h}` : pick?.name ?? 'Spotlight'),
      status: 'draft',
      instagramHandle: r.instagram?.handle ?? h ?? null,
      websiteUrl: (website.trim() || r.instagram?.profile?.website || null),
      businessId: r.listing?.id ?? null,
      facts,
      copy: guardCopy(rulesCopy(confirmedFacts(facts)), facts).copy,
      media: [...(hero ? [hero] : []), ...featured, ...(featuredStill ? [featuredStill] : [])],
      design: { ...DEFAULT_DESIGN, issue, candidateFiled: filed.filed || undefined, igName: r.instagram?.profile?.name ?? null },
      quality: {},
    });
    setBusy(null);
    if (error || !id) { toast.error(`Could not save the spotlight: ${error?.message ?? 'unknown error'}`); return; }
    const { error: evErr } = await logEvent(id, 'created', { handle: h, picked: pick?.id ?? null, problems: r.problems, listing: r.listing?.id ?? null, candidate: filed.message });
    if (evErr) toast.error(`Saved, but the activity log failed: ${evErr.message}`);
    if (r.problems.length) toast(r.problems.join('\n'), { icon: '⚠️', duration: 8000 });
    if (filed.filed) toast.success(filed.message, { duration: 7000 });
    if (listingDupes.rows.length) toast(`This business already has ${listingDupes.rows.length} other spotlight(s).`, { icon: 'ℹ️' });
    onCreated(id);
  };

  return (
    <section className={`${card} border-blue-200 dark:border-blue-900`}>
      <div className="grid gap-3 md:grid-cols-[1.2fr_1fr_auto] md:items-end">
        <div>
          <label className={label} htmlFor="sp-handle">Business name, @handle, phone, RC number or location</label>
          <input id="sp-handle" className={input} placeholder="Meatclub · @meatclubng · 0803… · RC123456 · Lekki" value={handleText} onChange={(e) => setHandleText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !busy) void start(); }} autoComplete="off" />
        </div>
        <div>
          <label className={label} htmlFor="sp-site">Business website (optional)</label>
          <input id="sp-site" className={input} placeholder="https://" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>
        <button type="button" className={btnPrimary} onClick={() => void start()} disabled={!handle || !!busy}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Generate spotlight
        </button>
      </div>
      {suggestions.length > 0 && (
        <ul className="mt-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden" aria-label="NowOpen businesses">
          {suggestions.map((sg) => (
            <li key={sg.id}>
              <button type="button" className="w-full text-left px-3 py-2.5 hover:bg-blue-50 dark:hover:bg-gray-800 text-sm" onClick={() => void start(sg)}>
                <span className="font-semibold text-gray-900 dark:text-white">{sg.name}</span>
                {sg.location && <span className="text-gray-500"> · {sg.location}</span>}
                {matchLabel(sg) && <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200">{matchLabel(sg)}</span>}
                {sg.claim_status === 'claimed' && <span className="ml-2 text-[11px] text-emerald-700">Claimed</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {busy && <p className={`${hint} mt-3`}>{busy}</p>}
      {handleText && !handle && !suggestions.length && <p className="text-xs text-gray-600 dark:text-gray-300 mt-2">No NowOpen business matches yet. Type their Instagram @handle to look them up.</p>}
      {dupes.length > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200 text-sm p-3">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-none" />
          <div>
            @{handle} already has {dupes.length === 1 ? 'a spotlight' : `${dupes.length} spotlights`}:{' '}
            {dupes.map((d, i) => (
              <span key={d.id}>{i > 0 && ', '}<button type="button" className="underline font-semibold" onClick={() => onCreated(d.id)}>{d.title}</button> ({STATUS_LABEL[d.status]})</span>
            ))}. Open it instead, or generate a new one anyway.
          </div>
        </div>
      )}
    </section>
  );
}
