import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, Check, Crop, ExternalLink, Images, Loader2, Lock, RotateCcw, Sparkles } from 'lucide-react';

import { picturesOf } from '../../../../supabase/functions/_shared/businessBuilder';
import { ui } from '../../promote/admin/PlacementDraftForm';
import ConfirmDialog from '../../ConfirmDialog';
import ItemCard, { type ItemActions } from './ItemCard';
import CollectionPictures from './CollectionPictures';
import LogoMaker from './LogoMaker';
import MaterialsPanel from './MaterialsPanel';
import PagePreview from './PagePreview';
import { publishItem, signedPictures, startOver, stillFrom, unpublishItem } from '../../../lib/builderMaterials';
import {
  builderScores, canBulkApprove, collectionChoices, FIELD_LABEL, loadBuilder, makeCollection, nextSteps, openBuilder, readingPhase, rejectItem, rewriteField, SECTIONS, sectionOf,
  sectionState, startReading, updateItem, WRITTEN_FIELDS, type BuilderData, type BuilderItem, type SectionId, type SectionState,
} from '../../../lib/businessBuilder';

/**
 * The AI Business Builder's workspace, for an admin (an unclaimed listing) and
 * for an owner (their own page).
 *
 * Add materials, let the AI read them, then approve, edit or reject each item.
 * Nothing here reaches the page until it is approved. The database decides who
 * may open which listing; `owner` only changes the words and what is offered.
 * Design: docs/superpowers/specs/2026-12-25-ai-business-builder-stage-4-design.md
 */

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const STATE: Record<SectionState, { words: string; dot: string }> = {
  empty: { words: 'Empty', dot: 'bg-gray-300 dark:bg-gray-600' },
  on_page: { words: 'On the page', dot: 'bg-green-600' },
  review: { words: 'To review', dot: 'bg-blue-600' },
  choose: { words: 'Needs a choice', dot: 'bg-amber-500' },
};
const hasText = (v: unknown) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim() !== '');
const POLL_MS = 4000;
const WAIT_MS = 30_000;
/** Stops a page left open from calling the AI all night. */
const MAX_AUTO_RUNS = 40;

export default function BuilderWorkspace({ businessId, owner = false }: { businessId: string; owner?: boolean }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [data, setData] = useState<BuilderData | null>(null);
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [section, setSection] = useState<SectionId>('identity');
  const [busy, setBusy] = useState<string | null>(null);
  const [logoFrom, setLogoFrom] = useState<string | null | undefined>(undefined); // undefined = closed
  const [collecting, setCollecting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const main = useRef<HTMLDivElement>(null);
  const autoRuns = useRef(0);
  const pictureKey = useRef('');

  const refresh = useCallback(async (sid: string) => {
    const d = await loadBuilder(businessId, sid);
    setData(d);
    // Signing on every poll would reload every picture.
    const key = d.sources.map((s) => s.id).join();
    if (key !== pictureKey.current) {
      setPictures(await signedPictures(d.sources));
      pictureKey.current = key;
    }
  }, [businessId]);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const sid = await openBuilder(businessId);
        if (!live) return;
        setSessionId(sid);
        await refresh(sid);
      } catch (e) { if (live) setRefused(errText(e)); }
    })();
    return () => { live = false; };
  }, [businessId, refresh]);

  const reload = useCallback(async () => {
    if (!sessionId) return;
    try { await refresh(sessionId); } catch (e) { setMessage(errText(e)); }
  }, [refresh, sessionId]);

  const read = useCallback(async () => {
    if (!sessionId) return;
    try { await startReading(sessionId); setMessage(null); } catch (e) { setMessage(errText(e)); autoRuns.current = MAX_AUTO_RUNS; }
    await reload();
  }, [reload, sessionId]);

  const status = readingPhase(data?.session ?? null);
  const phase = status.phase;

  // Watch while the reader works, and call it back when it ran out of time.
  useEffect(() => {
    if (phase === 'reading') { const t = setTimeout(() => void reload(), POLL_MS); return () => clearTimeout(t); }
    if ((phase === 'continue' || phase === 'wait') && autoRuns.current < MAX_AUTO_RUNS) {
      const t = setTimeout(() => { autoRuns.current += 1; void read(); }, phase === 'wait' ? WAIT_MS : 500);
      return () => clearTimeout(t);
    }
  }, [phase, data, read, reload]);

  const act = useCallback(async (work: () => Promise<string | null | void>) => {
    setMessage(null);
    try { setMessage((await work()) ?? null); } catch (e) { setMessage(errText(e)); }
    await reload();
  }, [reload]);

  const sources = data?.sources;
  const actions = useMemo<ItemActions>(() => ({
    approve: (i) => act(async () => {
      const r = await publishItem(i, businessId, sources ?? []);
      return r.ok ? null : 'This detail changed on the page after the draft was made. Compare the two, then approve again.';
    }),
    undo: (i) => act(async () => {
      const r = await unpublishItem(i);
      return r.ok ? null : 'Someone edited this on the page after you approved it, so it was not undone. Change it in the page editor.';
    }),
    reject: (i, rejected) => act(async () => { await rejectItem(i.id, rejected); }),
    update: (i, value, kind) => act(async () => { await updateItem(i.id, value, kind); }),
  }), [act, businessId, sources]);

  if (refused) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20 text-center">
        <Lock className="mx-auto text-gray-400" />
        <h1 className="mt-3 font-coolvetica text-2xl text-gray-900 dark:text-white">This workspace cannot open</h1>
        <p className="mt-2 text-gray-700 dark:text-gray-300">{refused}</p>
        <Link to={owner ? '/dashboard' : '/admin'} className={`${ui.btn} mt-5 min-h-[44px]`}><ArrowLeft size={16} /> {owner ? 'Back to your dashboard' : 'Back to admin'}</Link>
      </main>
    );
  }
  if (!data || !sessionId) {
    return <main className="flex items-center justify-center gap-2 py-24 text-gray-600 dark:text-gray-300"><Loader2 className="animate-spin" size={18} /> Opening the workspace…</main>;
  }

  // An admin's own business, or an owner page opened on an unclaimed listing.
  if (!!data.session.owner_id !== owner) return <Navigate to={owner ? `/admin/builder/${businessId}` : `/dashboard/assistant/${businessId}`} replace />;

  const { business, items } = data;
  const reading = phase === 'reading' || phase === 'continue' || phase === 'wait';
  const scores = builderScores(business, data.counts, items);
  const waiting = data.sources.filter((s) => s.status === 'waiting').length;
  const done = data.sources.length - waiting;
  const mine = items.filter((i) => sectionOf(i) === section);
  const order = { pending: 0, approved: 1, rejected: 2 };
  const shown = [...mine].sort((a, b) => order[a.status] - order[b.status]);
  const bulk = mine.filter(canBulkApprove);
  const social = (business.social_links ?? {}) as Record<string, unknown>;
  const isFilm = (i: BuilderItem) => data.sources.some((s) => s.id === i.value.image_source && s.kind !== 'image');
  const currentOf = (i: BuilderItem) => (i.kind === 'logo' ? business.logo_url : i.kind === 'cover' ? (isFilm(i) ? business.cover_video_url : business.image_url)
    : i.kind !== 'field' ? null : i.field?.startsWith('social_links.') ? social[i.field.slice(13)] : business[i.field ?? '']);
  const sectionInfo = SECTIONS.find((s) => s.id === section)!;
  // Never offer to write over words found in the materials.
  const writable = sectionInfo.fields.filter((f) => WRITTEN_FIELDS.includes(f) && !items.some((i) => i.field === f && (i.status === 'approved' || (i.origin === 'found' && i.status === 'pending'))));
  const locked = reading || !!busy;
  const free = section === 'portfolio' ? collectionChoices(data.sources, items) : [];
  const hasPicture = data.sources.some((s) => s.kind === 'image' || s.kind === 'pdf_page');
  const logoApproved = items.some((i) => i.kind === 'logo' && i.status === 'approved');

  const steps = owner ? nextSteps(business, scores.now.missing, data.page) : [];
  const goTo = (id: SectionId) => { setSection(id); main.current?.scrollIntoView?.({ block: 'start' }); };

  const approveAll = async () => {
    const problems: string[] = [];
    for (const [n, i] of bulk.entries()) {
      setBusy(`Approving ${n + 1} of ${bulk.length}…`);
      try {
        const r = await publishItem(i, businessId, data.sources);
        if (!r.ok) problems.push(`${FIELD_LABEL[i.field ?? ''] ?? 'An item'} changed on the page. Check it again.`);
      } catch (e) { problems.push(errText(e)); }
    }
    setMessage(problems.join(' ') || null);
    await reload();
    setBusy(null);
  };
  const write = async (f: string) => {
    setBusy('Writing…');
    await act(async () => { await rewriteField(sessionId, f); });
    setBusy(null);
  };

  return (
    <main className="min-h-screen bg-gray-50 pb-16 dark:bg-gray-950">
      <header className="border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4">
          <div className="mr-auto min-w-0">
            <Link to={owner ? '/dashboard?tab=businesses' : '/admin/builder?show=progress'} className="inline-flex min-h-[32px] items-center gap-1 text-sm text-gray-600 hover:underline dark:text-gray-300"><ArrowLeft size={14} /> {owner ? 'Your businesses' : 'AI Business Builder'}</Link>
            <h1 className="truncate font-coolvetica text-2xl text-gray-900 dark:text-white">{owner ? `AI assistant for ${String(business.name)}` : String(business.name)}</h1>
            {owner && <p className="text-sm text-gray-700 dark:text-gray-300">Add what you have. The assistant drafts your page, and nothing changes until you approve it.</p>}
          </div>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            <strong className="text-lg text-gray-900 dark:text-white">{scores.now.percent}%</strong> complete now,{' '}
            <strong className="text-lg text-gray-900 dark:text-white">{scores.ifApproved.percent}%</strong> if you approve everything ready
          </p>
          <Link to={business.username ? `/${business.username}` : `/businesses/${businessId}`} target="_blank" className={`${ui.btn} min-h-[44px]`}><ExternalLink size={15} /> View page</Link>
          <button className={`${ui.primary} min-h-[44px]`} disabled={locked || !data.sources.length} onClick={() => { autoRuns.current = 0; void read(); }}>
            {reading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {reading ? `Reading ${Math.min(done + 1, data.sources.length)} of ${data.sources.length}` : waiting || !data.sources.length ? 'Read materials' : 'Refresh draft'}
          </button>
        </div>
        <div role="status" aria-live="polite" className="mx-auto max-w-[1500px] px-4">
          {reading && <p className="pb-3 text-sm text-gray-700 dark:text-gray-300">{status.words || 'Reading takes about a minute a picture.'} Keep this page open. If you leave, it carries on when you come back.</p>}
          {!reading && status.words && <p className="pb-3 text-sm text-amber-800 dark:text-amber-300">{status.words}</p>}
          {message && <p className="pb-3 text-sm font-medium text-amber-900 dark:text-amber-200">{message}</p>}
        </div>
      </header>

      <div className="mx-auto grid max-w-[1500px] grid-cols-1 gap-5 px-4 pt-5 lg:grid-cols-[200px_minmax(0,1fr)_340px]">
        <nav aria-label="Profile sections" className="flex min-w-0 gap-1 overflow-x-auto lg:sticky lg:top-4 lg:flex-col lg:self-start">
          {SECTIONS.map((s) => {
            const st = STATE[sectionState(s.id, business, data.counts, items)];
            return (
              <button key={s.id} aria-current={section === s.id ? 'true' : undefined} onClick={() => setSection(s.id)}
                className={`flex min-h-[48px] shrink-0 items-center gap-3 rounded-lg px-3 py-1.5 text-left text-sm ${section === s.id ? 'bg-white font-bold text-gray-900 shadow-sm dark:bg-gray-800 dark:text-white' : 'text-gray-700 hover:bg-white dark:text-gray-300 dark:hover:bg-gray-800'}`}>
                <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${st.dot}`} />
                <span>{s.label}<span className="block text-xs font-normal text-gray-600 dark:text-gray-400">{st.words}</span></span>
              </button>
            );
          })}
        </nav>

        <div className={`${data.items.length ? '' : 'order-3 lg:order-none'} min-w-0 space-y-5`} ref={main}>
          <section aria-label={`${sectionInfo.label} items`} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-coolvetica text-xl text-gray-900 dark:text-white">{sectionInfo.label}</h2>
              {writable.map((f) => (
                <button key={f} className={`${ui.btn} min-h-[44px]`} disabled={locked || (!owner && !done)} onClick={() => void write(f)}>
                  <Sparkles size={15} /> {items.some((i) => i.field === f) ? 'Rewrite' : owner && hasText(business[f]) ? 'Improve' : 'Write'} {FIELD_LABEL[f].toLowerCase()}
                </button>
              ))}
              {section === 'brand' && hasPicture && !logoApproved && (
                <button className={`${ui.btn} min-h-[44px]`} disabled={locked} onClick={() => setLogoFrom(null)}><Crop size={15} /> Cut a logo from a picture</button>
              )}
              {section === 'portfolio' && free.length > 1 && !collecting && (
                <button className={`${ui.btn} min-h-[44px]`} disabled={locked} onClick={() => setCollecting(true)}><Images size={15} /> New collection</button>
              )}
              {bulk.length > 1 && (
                <button className={`${ui.btn} min-h-[44px]`} disabled={locked} onClick={() => void approveAll()}><Check size={15} /> {busy ?? `Approve the ${bulk.length} found`}</button>
              )}
            </div>
            {section === 'portfolio' && collecting && (
              <div className={ui.card}>
                <CollectionPictures name="" choices={free} pictures={pictures} chosen={[]} disabled={locked} onCancel={() => setCollecting(false)}
                  onSave={(ids, title) => { setCollecting(false); void act(async () => { await makeCollection(sessionId, title, ids); }); }} />
              </div>
            )}
            {shown.map((i) => (
              <ItemCard key={i.id} item={i} sources={data.sources} pictures={pictures} current={currentOf(i)} actions={actions} disabled={locked} owner={owner}
                choices={i.kind === 'project' ? collectionChoices(data.sources, items, picturesOf(i.value)) : undefined}
                onStill={(s, at) => act(async () => (await stillFrom(s, at)) ?? 'The still is in the Gallery section. Use “Use picture as” there to move it.')}
                onMakeLogo={() => { const id = String(i.value.image_source ?? ''); setLogoFrom(data.sources.find((s) => s.id === id)?.derived_from ?? id); }} />
            ))}
            {!shown.length && (
              <p className={`${ui.card} text-sm text-gray-700 dark:text-gray-300`}>
                {data.session.drafted_at ? 'Nothing in the materials for this section.' : owner ? 'Add a flyer, price list, photos, a link or a note under Materials, then press Read materials. What fits this section appears here.' : 'Add materials, then press Read materials. What we find for this section appears here.'}
              </p>
            )}
          </section>
          <PagePreview business={business} page={data.page} items={items} pictures={pictures} />
        </div>

        <aside className="flex min-w-0 flex-col gap-5">
          {steps.length > 0 && (
            <section className={`${ui.card} ${data.sources.length ? '' : 'order-last'}`} aria-label="What to add next">
              <h2 className="font-coolvetica text-lg text-gray-900 dark:text-white">What to add next</h2>
              <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-800">
                {steps.map((s) => (
                  <li key={s.key} className="flex items-center gap-3 py-2">
                    <p className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-300"><strong className="block text-gray-900 dark:text-white">{s.title}</strong>{s.hint}</p>
                    {s.section
                      ? <button className={`${ui.btn} min-h-[44px] shrink-0`} aria-label={`Go to ${s.title}`} onClick={() => goTo(s.section!)}>Go</button>
                      : <Link className={`${ui.btn} min-h-[44px] shrink-0`} aria-label={`Edit ${s.title} on your page`} to={`/dashboard?tab=businesses&open=form&business=${businessId}`}>Edit</Link>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <MaterialsPanel session={data.session} sources={data.sources} items={items} pictures={pictures} reading={reading} onChanged={reload} owner={owner} onPage={data.page.gallery.map((g) => g.image_url)} />
          {owner && (data.sources.length > 0 || items.length > 0) && (
            <button className={`${ui.btn} min-h-[44px] self-start`} disabled={locked} onClick={() => setClearing(true)}><RotateCcw size={15} /> Start a new update</button>
          )}
          {!owner && scores.ifApproved.missing.length > 0 && (
            <section className={ui.card} aria-label="Still missing">
              <h2 className="font-coolvetica text-lg text-gray-900 dark:text-white">Still missing</h2>
              <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">Even with everything here approved. Ask the business for these.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-800 dark:text-gray-200">
                {[...scores.ifApproved.missing].sort((a, b) => b.weight - a.weight).slice(0, 6).map((f) => <li key={f.key}>{f.label}</li>)}
              </ul>
            </section>
          )}
        </aside>
      </div>
      {logoFrom !== undefined && <LogoMaker sources={data.sources} pictures={pictures} startWith={logoFrom} onClose={() => setLogoFrom(undefined)} onSaved={reload} />}
      <ConfirmDialog open={clearing} title="Start a new update?" confirmLabel="Clear and start"
        message="This clears the materials and drafts here, including anything you have not approved. What is on your page stays, but you can no longer undo it from here."
        onCancel={() => setClearing(false)}
        onConfirm={() => { setClearing(false); void act(async () => { await startOver(sessionId); }); }} />
    </main>
  );
}
