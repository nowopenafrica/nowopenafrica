import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink, Globe, Play, RefreshCw, Sparkles, Square } from 'lucide-react';

import { applySeo } from '../lib/seo';
import { Pill, PlacementDraftForm, PricingPreview, ui } from '../components/promote/admin/PlacementDraftForm';
import { confidenceTone, money, rejectImports, saveDraft, type ImportDraft } from '../lib/promote/acquisition';
import {
  ACTIVE, JOB_STATUS_LABEL, MODULE_LABEL, RELATIONSHIP_LABEL,
  approveService, commissionFor, draftsToCsv, jobProgress, keepWorking, loadJobs, loadOverview, loadPages, loadPlacementDrafts,
  loadSources, pricingWords, publishPathFor, publishPlacements, publishPublic, publishResultText, recordAgreement, setRoute, upgradePublic, splitLinks, startImport, stopJob, updateSource,
  type ImporterJob, type ImporterOverview, type ImporterPage, type ImporterSource, type JobProgress, type Module,
  type PlacementDraftRow, type PricingKind, type Relationship,
} from '../lib/importer';

/**
 * /admin/importer — NowOpen Intelligent Importer.
 *
 * Paste a website (or links). NowOpen reads the site politely, works out what
 * each page is, and routes it: advertising space to Promote drafts, the
 * company to the business review, services to service drafts. Admins review,
 * edit and publish. A vendor's listings are priced and publishable once its
 * agreement is recorded in the Source Library (one click, audited).
 * Design: docs/superpowers/specs/2026-12-19-intelligent-importer-design.md
 */

type Tab = 'review' | 'jobs' | 'sources' | 'analytics';
const TABS: [Tab, string][] = [['review', 'Review'], ['jobs', 'Imports'], ['sources', 'Source Library'], ['analytics', 'Analytics']];

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const relTone = (r: Relationship) => r === 'authorised_reseller' || r === 'confirmed_partner' ? 'green' : r === 'do_not_import' ? 'red' : r === 'contacted' ? 'blue' : 'amber';
const jobTone = (s: string) => s === 'done' ? 'green' : s === 'failed' ? 'red' : s === 'stopped' ? 'gray' : 'blue';
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Initial({ name }: { name: string }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green-700/10 font-coolvetica text-lg text-green-800 dark:text-green-300">
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}

/* ── The URL box ────────────────────────────────────────────────────────── */

function ImportBox({ onStarted }: { onStarted: (jobId: string) => void }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'site' | 'urls'>('site');
  const [name, setName] = useState('');
  const [cap, setCap] = useState(150);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const links = splitLinks(text);

  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await startImport({ urls: links, mode, name, pageCap: cap });
      setMsg({ tone: 'ok', text: 'Import started. It keeps running in the background; you can leave this page.' });
      setText(''); setName('');
      onStarted(r.job_id);
    } catch (e) { setMsg({ tone: 'err', text: errText(e) }); }
    finally { setBusy(false); }
  };

  return (
    <section className={`${ui.card} space-y-3`}>
      <label htmlFor="importer-url" className="font-coolvetica text-xl text-gray-900 dark:text-white">Paste a website or listing links</label>
      <textarea
        id="importer-url" rows={2} value={text} onChange={(e) => setText(e.target.value)}
        placeholder="https://vendor-website.com   or one link per line"
        className={`${ui.field} text-base`}
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="inline-flex rounded-lg border border-gray-300 p-0.5 dark:border-gray-600" role="radiogroup" aria-label="What to import">
          {([['site', 'Find listings on the site'], ['urls', 'Only these links']] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
              className={`min-h-[36px] rounded-md px-3 text-sm font-semibold ${mode === v ? 'bg-green-700 text-white' : 'text-gray-700 dark:text-gray-200'}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="w-48">
          <label className={ui.label} htmlFor="importer-name">Vendor name (optional)</label>
          <input id="importer-name" className={ui.field} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {mode === 'site' && (
          <div className="w-28">
            <label className={ui.label} htmlFor="importer-cap">Page limit</label>
            <input id="importer-cap" type="number" min={1} max={500} className={ui.field} value={cap}
              onChange={(e) => setCap(Math.max(1, Math.min(500, Number(e.target.value) || 150)))} />
          </div>
        )}
        <button type="button" className={ui.primary} disabled={busy || links.length === 0} onClick={go}>
          <Sparkles size={16} /> {busy ? 'Starting…' : `Import${links.length > 1 ? ` ${links.length} links` : ''}`}
        </button>
      </div>
      <p className="text-[12px] text-gray-500">
        One website at a time. NowOpen follows the site's robots.txt, reads its sitemap and listing pages only, one page every few seconds,
        and never logs in or gets round a block. Every value it keeps is on the vendor's page.
      </p>
      {msg && <p className={`text-sm ${msg.tone === 'ok' ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`} role="status">{msg.text}</p>}
    </section>
  );
}

/* ── Imports (jobs) ─────────────────────────────────────────────────────── */

function JobsTab({ jobs, sources, onChanged }: { jobs: ImporterJob[]; sources: Map<string, ImporterSource>; onChanged: () => void }) {
  const [progress, setProgress] = useState<Record<string, JobProgress>>({});
  useEffect(() => {
    let alive = true;
    Promise.all(jobs.slice(0, 12).map(async (j) => [j.id, await jobProgress(j.id).catch(() => null)] as const))
      .then((pairs) => { if (alive) setProgress(Object.fromEntries(pairs.filter(([, p]) => p)) as Record<string, JobProgress>); });
    return () => { alive = false; };
  }, [jobs]);

  if (jobs.length === 0) return <p className="text-sm text-gray-600 dark:text-gray-400">No imports yet. Paste a website above.</p>;
  return (
    <div className="space-y-3">
      {jobs.map((j) => {
        const p = progress[j.id];
        const s = sources.get(j.source_id);
        return (
          <div key={j.id} className={ui.card}>
            <div className="flex flex-wrap items-center gap-2">
              <Initial name={s?.name ?? '?'} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-gray-900 dark:text-white">{s?.name ?? 'Unknown source'} <span className="text-gray-500">· {s?.domain}</span></p>
                <p className="text-[12px] text-gray-500">{j.mode === 'site' ? 'Whole site' : j.mode === 'sync' ? 'Scheduled check' : 'Chosen links'} · started {when(j.created_at)}{j.finished_at ? ` · ended ${when(j.finished_at)}` : ''}</p>
              </div>
              <Pill tone={jobTone(j.status)}>{JOB_STATUS_LABEL[j.status]}</Pill>
              {ACTIVE.includes(j.status) && (
                <button type="button" className={ui.btn} onClick={() => stopJob(j.id).then(onChanged)}><Square size={14} /> Stop</button>
              )}
            </div>
            {p && (
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
                {([
                  ['Pages found', p.pages_discovered], ['Read', p.pages_processed], ['Listings', p.listings_found],
                  ['To review', p.awaiting_review + p.awaiting_choice], ['Duplicates', p.duplicates], ['Blocked / errors', p.blocked + p.errors],
                ] as [string, number][]).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-gray-50 p-2 dark:bg-gray-800">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{k}</dt>
                    <dd className="font-coolvetica text-xl text-gray-900 dark:text-white">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {j.message && <p className="mt-2 text-[13px] text-gray-600 dark:text-gray-400">{j.message}</p>}
          </div>
        );
      })}
    </div>
  );
}

/* ── Review ─────────────────────────────────────────────────────────────── */

const ROUTE_CHOICES: Module[] = ['promote', 'business', 'service', 'product', 'none'];

function ChoiceList({ pages, onChanged }: { pages: ImporterPage[]; onChanged: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  if (pages.length === 0) return null;
  const pick = (ids: string[], m: Module) => setRoute(ids, m).then(onChanged).catch((e) => setErr(errText(e)));
  return (
    <section className="space-y-2">
      <h3 className="font-coolvetica text-lg text-gray-900 dark:text-white">Needs your decision ({pages.length})</h3>
      <p className="text-[13px] text-gray-600 dark:text-gray-400">NowOpen could not tell for sure what these pages are. Pick where each belongs; it is routed on the next pass.</p>
      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      {pages.map((p) => (
        <div key={p.id} className={`${ui.card} flex flex-wrap items-center gap-2`}>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-gray-900 dark:text-white">{p.title || p.url}</p>
            <a href={p.final_url ?? p.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[12px] text-blue-700 hover:underline dark:text-blue-300">
              {p.final_url ?? p.url} <ExternalLink size={11} />
            </a>
            <p className="text-[12px] text-gray-500">
              {p.module ? `Suggested: ${MODULE_LABEL[p.module]} (${Math.round((p.confidence ?? 0) * 100)}%)` : 'No suggestion'}
              {p.structured?.reason ? ` · ${p.structured.reason}` : ''}{p.error ? ` · ${p.error}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {ROUTE_CHOICES.map((m) => (
              <button key={m} type="button" className={m === p.module ? ui.primary : ui.btn} onClick={() => pick([p.id], m)}>
                {m === 'none' ? 'Skip' : MODULE_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function PlacementCard({ row, source, selected, onSelect, onChanged }: {
  row: PlacementDraftRow; source: ImporterSource | undefined; selected: boolean; onSelect: (v: boolean) => void; onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ImportDraft>(row.draft);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // The photo that will be published (the draft's), not every image the page held.
  const image = row.draft?.image_urls?.[0];
  const missing = row.extraction?.dropped?.length ?? 0;
  const save = async () => {
    setSaving(true); setErr(null);
    try { await saveDraft(row.id, draft); onChanged(); } catch (e) { setErr(errText(e)); } finally { setSaving(false); }
  };
  return (
    <div className={ui.card}>
      <div className="flex gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${row.draft.title ?? row.url}`} />
        {image
          ? <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-16 w-24 shrink-0 rounded-md object-cover" />
          : <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-md bg-gray-100 text-[11px] text-gray-500 dark:bg-gray-800">No photo</div>}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-900 dark:text-white">{row.draft.title ?? row.page_title ?? row.url}</p>
          <p className="text-[12px] text-gray-500">
            {source?.name ?? row.domain} · {[row.draft.district, row.draft.city, row.draft.country_code].filter(Boolean).join(', ') || 'location not on page'}
            {' · '}{row.draft.rate_amount != null ? `${money(row.draft.rate_amount, row.draft.currency)}${row.draft.rate_period ? ` / ${row.draft.rate_period}` : ''}` : 'Request a quote (no price published)'}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Pill tone={confidenceTone(row.confidence)}>{row.confidence != null ? `${Math.round(row.confidence * 100)}% sure` : 'unrated'}</Pill>
            {missing > 0 && <Pill tone="amber">{missing} value{missing === 1 ? '' : 's'} not on page, dropped</Pill>}
            {source && (source.media_owner_id ? <Pill tone="green">Agreement recorded</Pill> : <Pill tone="amber">No agreement yet</Pill>)}
            <a href={row.final_url ?? row.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[12px] text-blue-700 hover:underline dark:text-blue-300">source page <ExternalLink size={11} /></a>
          </div>
        </div>
        <button type="button" className={ui.btn} onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? 'Close' : 'Edit'}</button>
      </div>
      {open && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
          <PlacementDraftForm value={draft} onChange={setDraft} />
          <div className="space-y-3">
            <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
              <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-gray-500">Price</p>
              <PricingPreview draft={draft} ownerId={source?.media_owner_id ?? null} />
            </div>
            {row.extraction?.notes?.length ? (
              <ul className="list-disc space-y-1 pl-4 text-[12px] text-gray-600 dark:text-gray-400">
                {row.extraction.notes.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            ) : null}
            <button type="button" className={ui.primary} disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save changes'}</button>
            {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function ServiceCard({ page, source, onChanged }: { page: ImporterPage; source: ImporterSource | undefined; onChanged: () => void }) {
  const [d, setD] = useState({ name: page.service_draft?.name ?? '', description: page.service_draft?.description ?? '', price: page.service_draft?.price ?? '' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className={`${ui.card} space-y-2`}>
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
        <div><label className={ui.label}>Service</label><input className={ui.field} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></div>
        <div><label className={ui.label}>Price (as published)</label><input className={ui.field} value={d.price} placeholder="Not published" onChange={(e) => setD({ ...d, price: e.target.value })} /></div>
      </div>
      <div><label className={ui.label}>Description</label><textarea rows={2} className={ui.field} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></div>
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-gray-500">
        <span>{source?.name}</span>
        <a href={page.final_url ?? page.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300">source page <ExternalLink size={11} /></a>
        {page.service_draft?.dropped?.length ? <Pill tone="amber">not on page, dropped: {page.service_draft.dropped.join(', ')}</Pill> : null}
        <span className="flex-1" />
        <button type="button" className={ui.btn} onClick={() => setRoute([page.id], 'none').then(onChanged)}>Skip</button>
        <button type="button" className={ui.primary} onClick={() => approveService(page.id, { name: d.name, description: d.description || null, price: d.price || null }).then(onChanged).catch((e) => setErr(errText(e)))}>
          Add to {source?.name ?? 'vendor'}'s services
        </button>
      </div>
      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
    </div>
  );
}

function ReviewTab({ sources, refreshKey, onChanged }: { sources: ImporterSource[]; refreshKey: number; onChanged: () => void }) {
  const [sourceId, setSourceId] = useState('');
  const [choices, setChoices] = useState<ImporterPage[]>([]);
  const [services, setServices] = useState<ImporterPage[]>([]);
  const [businesses, setBusinesses] = useState<ImporterPage[]>([]);
  const [products, setProducts] = useState<ImporterPage[]>([]);
  const [placements, setPlacements] = useState<PlacementDraftRow[]>([]);
  const [pageSource, setPageSource] = useState<Map<string, string>>(new Map());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [bulkCat, setBulkCat] = useState('');
  const byId = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const load = useCallback(async () => {
    const f = { sourceId: sourceId || undefined };
    const [c, sv, bz, pr, promotePages] = await Promise.all([
      loadPages({ ...f, needsChoice: true }), loadPages({ ...f, module: 'service' }), loadPages({ ...f, module: 'business' }),
      loadPages({ ...f, module: 'product', limit: 100 }), loadPages({ ...f, module: 'promote', limit: 1000 }),
    ]);
    setChoices(c);
    setServices(sv.filter((p) => p.service_draft && !p.service_id && p.status === 'routed'));
    setBusinesses(bz.filter((p) => p.radar_candidate_id));
    setProducts(pr.filter((p) => p.status === 'routed'));
    setPageSource(new Map(promotePages.map((p) => [p.id, p.source_id])));
    setPlacements(await loadPlacementDrafts(sourceId ? promotePages.map((p) => p.id) : null));
    setSel(new Set());
  }, [sourceId]);
  useEffect(() => { load().catch((e) => setMsg({ tone: 'err', text: errText(e) })); }, [load, refreshKey]);

  const srcOf = (r: PlacementDraftRow) => byId.get(pageSource.get(r.importer_page_id ?? '') ?? '');
  const chosen = placements.filter((r) => sel.has(r.id));
  // The vendor this screen is about: the one picked in the filter, else the one all chosen drafts share.
  const chosenSources = [...new Set(chosen.map((r) => srcOf(r)?.id).filter((x): x is string => !!x))];
  const focus = byId.get(sourceId) ?? (chosenSources.length === 1 ? byId.get(chosenSources[0]) : undefined);
  const allPublic = chosen.length > 0 && chosen.every((r) => publishPathFor(srcOf(r)) === 'public');
  const [agreeOpen, setAgreeOpen] = useState(false);

  const publish = async () => {
    setBusy(true); setMsg(null);
    try {
      const groups = new Map<string, string[]>();
      for (const r of chosen) { const k = srcOf(r)?.id ?? '?'; groups.set(k, [...(groups.get(k) ?? []), r.id]); }
      const tally = { partner: 0, public: 0, held: 0, duplicates: 0, incomplete: 0 };
      for (const [srcId, ids] of groups) {
        if (publishPathFor(byId.get(srcId)) === 'partner') {
          const out = await publishPlacements(ids); tally.partner += out.published; tally.held += out.held;
        } else {
          const out = await publishPublic(ids); tally.public += out.published; tally.duplicates += out.duplicates; tally.incomplete += out.incomplete;
        }
      }
      setMsg({ tone: tally.partner + tally.public > 0 ? 'ok' : 'err', text: publishResultText(tally) });
      onChanged(); await load();
    } catch (e) { setMsg({ tone: 'err', text: errText(e) }); }
    finally { setBusy(false); }
  };
  const reject = async () => {
    setBusy(true);
    try { await rejectImports(chosen.map((r) => r.id)); await load(); } catch (e) { setMsg({ tone: 'err', text: errText(e) }); } finally { setBusy(false); }
  };
  const applyCategory = async () => {
    if (!bulkCat) return;
    setBusy(true);
    try { for (const r of chosen) await saveDraft(r.id, { ...r.draft, subcategory_code: bulkCat }); await load(); }
    catch (e) { setMsg({ tone: 'err', text: errText(e) }); } finally { setBusy(false); }
  };
  const exportCsv = () => {
    const csv = draftsToCsv(placements.map((r) => ({ source: srcOf(r)?.name ?? r.domain, draft: r.draft, url: r.final_url ?? r.url, status: r.status, confidence: r.confidence })));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `nowopen-import-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const nothing = !choices.length && !placements.length && !services.length && !businesses.length && !products.length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-64">
          <label className={ui.label} htmlFor="review-source">Vendor</label>
          <select id="review-source" className={ui.field} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
            <option value="">All vendors</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <button type="button" className={ui.btn} onClick={() => load()}><RefreshCw size={14} /> Refresh</button>
      </div>
      {msg && <p className={`text-sm ${msg.tone === 'ok' ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`} role="status">{msg.text}</p>}
      {nothing && <p className="text-sm text-gray-600 dark:text-gray-400">Nothing waiting. Drafts appear here as pages are read.</p>}

      <ChoiceList pages={choices} onChanged={load} />

      {placements.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-coolvetica text-lg text-gray-900 dark:text-white">Advertising space ({placements.length})</h3>
          <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg bg-white/95 py-2 backdrop-blur dark:bg-gray-950/95">
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={sel.size === placements.length}
                onChange={(e) => setSel(e.target.checked ? new Set(placements.map((r) => r.id)) : new Set())} /> All
            </label>
            <span className="text-sm text-gray-600 dark:text-gray-400">{sel.size} chosen</span>
            <button type="button" className={ui.primary} disabled={busy || sel.size === 0} onClick={publish}>
              {busy ? 'Publishing…' : allPublic ? 'Publish as public listings' : 'Publish chosen'}
            </button>
            <button type="button" className={ui.btn} disabled={busy || sel.size === 0} onClick={reject}>Reject chosen</button>
            <input className={`${ui.field} w-44`} placeholder="category code" value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} aria-label="Category for chosen" />
            <button type="button" className={ui.btn} disabled={busy || sel.size === 0 || !bulkCat} onClick={applyCategory}>Set category</button>
            <button type="button" className={ui.btn} onClick={exportCsv}><Download size={14} /> Export CSV</button>
          </div>
          <p className="text-[12px] text-gray-500">
            A vendor with a recorded agreement is published as a partner: its price plus the commission in the agreement.
            A vendor without one is published as public listings: marked "listed on the vendor's website", availability to be confirmed,
            its own stated price shown as indicative (or "ask for a quote"), never a partner badge. Recording an agreement later turns them into partner listings.
          </p>
          {focus && publishPathFor(focus) === 'public' && focus.relationship !== 'do_not_import' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <p><span className="font-semibold">{focus.name}</span> has no recorded agreement, so its drafts go live as public listings.
                {' '}If you have terms with them, record them here first and they go live as partner listings instead.</p>
              {agreeOpen
                ? <AgreementForm source={focus} onDone={() => { setAgreeOpen(false); onChanged(); }} />
                : <button type="button" className={`${ui.btn} mt-2`} onClick={() => setAgreeOpen(true)}>Record agreement with {focus.name}</button>}
            </div>
          )}
          {placements.map((r) => (
            <PlacementCard key={r.id} row={r} source={srcOf(r)} selected={sel.has(r.id)}
              onSelect={(v) => setSel((s) => { const n = new Set(s); if (v) n.add(r.id); else n.delete(r.id); return n; })}
              onChanged={load} />
          ))}
        </section>
      )}

      {services.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-coolvetica text-lg text-gray-900 dark:text-white">Services ({services.length})</h3>
          {services.map((p) => <ServiceCard key={p.id} page={p} source={byId.get(p.source_id)} onChanged={load} />)}
        </section>
      )}

      {businesses.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-coolvetica text-lg text-gray-900 dark:text-white">Business profiles ({businesses.length})</h3>
          <p className="text-[13px] text-gray-600 dark:text-gray-400">
            Company profiles go to the existing business review, where duplicates are checked before anything is published.{' '}
            <Link to="/admin/business-intelligence" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">Open the business review</Link>
          </p>
          <ul className="space-y-1 text-sm">
            {businesses.map((p) => <li key={p.id} className="text-gray-800 dark:text-gray-200">{byId.get(p.source_id)?.name} · <span className="text-gray-500">{p.final_url ?? p.url}</span></li>)}
          </ul>
        </section>
      )}

      {products.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-coolvetica text-lg text-gray-900 dark:text-white">Products found ({products.length})</h3>
          <p className="text-[13px] text-gray-600 dark:text-gray-400">Counted only: NowOpen has no product marketplace yet.</p>
        </section>
      )}
    </div>
  );
}

/* ── Source Library ─────────────────────────────────────────────────────── */

function AgreementForm({ source, onDone }: { source: ImporterSource; onDone: () => void }) {
  const [model, setModel] = useState<'reseller' | 'referral'>('reseller');
  const [kind, setKind] = useState<PricingKind>('markup');
  const [pct, setPct] = useState('7.5');
  const [fixed, setFixed] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = (s: string) => (s.trim() === '' ? null : Number(s));
  const example = commissionFor(500000, kind, n(pct), n(fixed), n(min), n(max));
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await recordAgreement(source.id, { model, pricingKind: kind, pct: kind === 'fixed' ? null : n(pct), fixed: n(fixed), min: n(min), max: n(max), note });
      // Its listings already live as public listings become partner listings now.
      await upgradePublic(source.id);
      onDone();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 space-y-3 rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
      <p className="text-[13px] text-gray-700 dark:text-gray-300">
        Recording an agreement says NowOpen has terms with {source.name}. It creates the supplier, its commission terms and an active Promote source,
        so its listings are priced and published as partner listings, and any of its public listings already live become partner listings. It is logged with your name.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        <div><label className={ui.label}>Model</label>
          <select className={ui.field} value={model} onChange={(e) => setModel(e.target.value as 'reseller' | 'referral')}>
            <option value="reseller">Reseller (customer pays price + commission)</option>
            <option value="referral">Referral (vendor pays the commission)</option>
          </select></div>
        <div><label className={ui.label}>Commission</label>
          <select className={ui.field} value={kind} onChange={(e) => setKind(e.target.value as PricingKind)}>
            <option value="markup">Markup %</option><option value="margin">Margin %</option><option value="fixed">Fixed fee</option>
          </select></div>
        {kind === 'fixed'
          ? <div><label className={ui.label}>Fixed fee</label><input className={ui.field} inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} /></div>
          : <div><label className={ui.label}>Percent</label><input className={ui.field} inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></div>}
        <div><label className={ui.label}>Minimum fee (optional)</label><input className={ui.field} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></div>
        <div><label className={ui.label}>Cap (optional)</label><input className={ui.field} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></div>
      </div>
      <div><label className={ui.label}>What was agreed (who, when, how)</label>
        <input className={ui.field} value={note} placeholder="e.g. Rate card and 7.5% agreed by email with their sales lead, 19 Dec 2026" onChange={(e) => setNote(e.target.value)} /></div>
      <p className="text-[13px] text-gray-700 dark:text-gray-300">
        Example on a 500,000 price: commission {example == null ? '—' : example.toLocaleString('en-NG')}
        {model === 'reseller' && example != null ? `, customer pays ${(500000 + example).toLocaleString('en-NG')}` : ', customer pays 500,000'}.
      </p>
      <button type="button" className={ui.primary} disabled={busy || !note.trim()} onClick={save}>{busy ? 'Saving…' : 'Record agreement'}</button>
      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
    </div>
  );
}

function SourceRow({ s, onChanged, onImport }: { s: ImporterSource; onChanged: () => void; onImport: (s: ImporterSource) => void }) {
  const [open, setOpen] = useState(false);
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [biz, setBiz] = useState(s.business_id ?? '');
  const [include, setInclude] = useState(s.include_patterns.join(', '));
  const [exclude, setExclude] = useState(s.exclude_patterns.join(', '));
  const save = (patch: Record<string, unknown>) => updateSource(s.id, patch).then(onChanged).catch((e) => setErr(errText(e)));
  const list = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean);
  return (
    <div className={ui.card}>
      <div className="flex flex-wrap items-center gap-3">
        <Initial name={s.name} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-900 dark:text-white">{s.name}</p>
          <p className="text-[12px] text-gray-500">
            {s.domain} · last import {when(s.last_job_at)}{s.sync_schedule !== 'off' ? ` · checks ${s.sync_schedule}` : ''}
            {s.robots_status === 'unreadable' ? ' · robots.txt unreadable' : ''}
          </p>
        </div>
        <Pill tone={relTone(s.relationship)}>{RELATIONSHIP_LABEL[s.relationship]}</Pill>
        <button type="button" className={ui.btn} disabled={s.relationship === 'do_not_import'} onClick={() => onImport(s)}><Play size={14} /> Import again</button>
        <button type="button" className={ui.btn} onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? 'Close' : 'Settings'}</button>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          {!s.media_owner_id && s.relationship !== 'do_not_import' && (
            agree ? <AgreementForm source={s} onDone={() => { setAgree(false); onChanged(); }} />
              : <button type="button" className={ui.primary} onClick={() => setAgree(true)}>Record agreement</button>
          )}
          {s.media_owner_id && <p className="text-[13px] text-green-800 dark:text-green-300">Agreement recorded. Change its terms in Promote integrations, Agreements.</p>}
          <div className="grid gap-2 sm:grid-cols-3">
            <div><label className={ui.label}>Relationship</label>
              <select className={ui.field} value={s.relationship} onChange={(e) => save({ relationship: e.target.value })}>
                {(Object.keys(RELATIONSHIP_LABEL) as Relationship[]).map((r) => (
                  <option key={r} value={r} disabled={(r === 'authorised_reseller' || r === 'confirmed_partner') && !s.media_owner_id}>{RELATIONSHIP_LABEL[r]}</option>
                ))}
              </select></div>
            <div><label className={ui.label}>Scheduled check</label>
              <select className={ui.field} value={s.sync_schedule} onChange={(e) => save({ sync_schedule: e.target.value })}>
                <option value="off">Off</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
              </select></div>
            <div><label className={ui.label}>Page limit</label>
              <input type="number" min={1} max={500} className={ui.field} defaultValue={s.page_cap}
                onBlur={(e) => Number(e.target.value) !== s.page_cap && save({ page_cap: Math.max(1, Math.min(500, Number(e.target.value) || 150)) })} /></div>
            <div><label className={ui.label}>Only paths containing (comma separated)</label>
              <input className={ui.field} value={include} onChange={(e) => setInclude(e.target.value)} onBlur={() => save({ include_patterns: list(include) })} /></div>
            <div><label className={ui.label}>Never paths containing</label>
              <input className={ui.field} value={exclude} onChange={(e) => setExclude(e.target.value)} onBlur={() => save({ exclude_patterns: list(exclude) })} /></div>
            <div><label className={ui.label}>NowOpen business id (for services)</label>
              <input className={ui.field} value={biz} placeholder="not linked" onChange={(e) => setBiz(e.target.value)} onBlur={() => biz !== (s.business_id ?? '') && save({ business_id: biz.trim() })} /></div>
          </div>
          {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
        </div>
      )}
    </div>
  );
}

/* ── Analytics ──────────────────────────────────────────────────────────── */

function AnalyticsTab() {
  const [o, setO] = useState<ImporterOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { loadOverview().then(setO).catch((e) => setErr(errText(e))); }, []);
  if (err) return <p className="text-sm text-red-700 dark:text-red-300">{err}</p>;
  if (!o) return <p className="text-sm text-gray-500">Loading…</p>;
  const sum = (r: Record<string, number> | undefined) => Object.values(r ?? {}).reduce((a, b) => a + (b ?? 0), 0);
  const cells: [string, string | number][] = [
    ['Sources', sum(o.sources as Record<string, number>)],
    ['With agreement', (o.sources.authorised_reseller ?? 0) + (o.sources.confirmed_partner ?? 0)],
    ['Pages read', sum(o.pages) - (o.pages.queued ?? 0) - (o.pages.fetching ?? 0)],
    ['Success rate', o.import_success_rate == null ? '—' : `${Math.round(o.import_success_rate * 100)}%`],
    ['Placement drafts waiting', o.placement_drafts.extracted ?? 0],
    ['Published from imports', o.published_placements],
    ['Listed, request a quote', o.placements_request_quote],
    ['Services added', o.services_added],
    ['Business profiles in review', (o.business_drafts.review ?? 0) + (o.business_drafts.pending ?? 0)],
    ['Failed imports', o.jobs.failed ?? 0],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {cells.map(([k, v]) => (
          <div key={k} className={ui.card}>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{k}</p>
            <p className="mt-1 font-coolvetica text-2xl text-gray-900 dark:text-white">{v}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={ui.card}>
          <p className="font-semibold text-gray-900 dark:text-white">Potential commission (not revenue)</p>
          <p className="text-[12px] text-gray-500">Listed placements with a verified price, at their agreement's terms, for one rate period each.</p>
          {Object.keys(o.potential).length === 0 ? <p className="mt-2 text-sm text-gray-600">None yet.</p> : (
            <ul className="mt-2 space-y-1 text-sm">
              {Object.entries(o.potential).map(([c, p]) => (
                <li key={c}>{c}: {money(p.commission, c)} on {money(p.inventory_value, c)} of inventory ({p.listings} listings)</li>
              ))}
            </ul>
          )}
        </div>
        <div className={ui.card}>
          <p className="font-semibold text-gray-900 dark:text-white">Earned commission</p>
          <p className="text-[12px] text-gray-500">From settled quotes (money actually taken).</p>
          {Object.keys(o.earned).length === 0 ? <p className="mt-2 text-sm text-gray-600">None yet.</p> : (
            <ul className="mt-2 space-y-1 text-sm">{Object.entries(o.earned).map(([c, v]) => <li key={c}>{money(v, c)}</li>)}</ul>
          )}
        </div>
      </div>
      <div className={ui.card}>
        <p className="font-semibold text-gray-900 dark:text-white">Listings by module</p>
        <ul className="mt-2 grid grid-cols-2 gap-1 text-sm sm:grid-cols-4">
          {(Object.entries(o.listings_by_module) as [Module, number][]).map(([m, v]) => <li key={m}>{MODULE_LABEL[m]}: {v}</li>)}
        </ul>
        <p className="mt-3 font-semibold text-gray-900 dark:text-white">Listed placements by country</p>
        <ul className="mt-1 flex flex-wrap gap-3 text-sm">{Object.entries(o.placements_by_country).map(([c, v]) => <li key={c}>{c}: {v}</li>)}</ul>
      </div>
    </div>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function AdminIntelligentImporter() {
  const [tab, setTab] = useState<Tab>('review');
  const [sources, setSources] = useState<ImporterSource[]>([]);
  const [jobs, setJobs] = useState<ImporterJob[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const sourceMap = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);
  const running = jobs.some((j) => ACTIVE.includes(j.status));

  useEffect(() => applySeo({ title: 'Intelligent Importer — Admin', description: 'Import listings from vendor websites.', path: '/admin/importer', robots: 'noindex, nofollow' }), []);

  const refresh = useCallback(async () => {
    try {
      const [s, j] = await Promise.all([loadSources(), loadJobs()]);
      setSources(s); setJobs(j); setErr(null); setRefreshKey((k) => k + 1);
    } catch (e) { setErr(errText(e)); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [running, refresh]);

  const importAgain = async (s: ImporterSource) => {
    try { await startImport({ urls: s.start_urls.length ? s.start_urls : [`https://${s.domain}`], mode: 'site', pageCap: s.page_cap }); setTab('jobs'); refresh(); }
    catch (e) { setErr(errText(e)); }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/admin" className={ui.btn}><ArrowLeft size={14} /> Admin</Link>
        <div className="flex-1">
          <h1 className="font-coolvetica text-3xl text-gray-900 dark:text-white">Intelligent Importer</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">Paste a vendor's website. NowOpen finds the listings, you review and publish.</p>
        </div>
        {running && (
          <button type="button" className={ui.btn} onClick={() => keepWorking().then(refresh).catch((e) => setErr(errText(e)))}>
            <RefreshCw size={14} /> Continue now
          </button>
        )}
      </div>

      <ImportBox onStarted={() => { setTab('jobs'); refresh(); }} />
      {err && <p className="text-sm text-red-700 dark:text-red-300" role="alert">{err}</p>}

      <div className="flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-700" role="tablist">
        {TABS.map(([t, l]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`min-h-[44px] px-4 text-sm font-semibold ${tab === t ? 'border-b-2 border-green-700 text-green-800 dark:text-green-300' : 'text-gray-600 dark:text-gray-400'}`}>
            {l}{t === 'jobs' && running ? ' •' : ''}
          </button>
        ))}
      </div>

      {tab === 'review' && <ReviewTab sources={sources} refreshKey={refreshKey} onChanged={refresh} />}
      {tab === 'jobs' && <JobsTab jobs={jobs} sources={sourceMap} onChanged={refresh} />}
      {tab === 'sources' && (
        <div className="space-y-3">
          {sources.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-400"><Globe size={14} className="inline" /> No sources yet. Every website you import becomes a source here.</p>}
          {sources.map((s) => <SourceRow key={s.id} s={s} onChanged={refresh} onImport={importAgain} />)}
        </div>
      )}
      {tab === 'analytics' && <AnalyticsTab />}
      <p className="text-[12px] text-gray-500">Commission is shown as {pricingWords('markup', 7.5)} by default; each vendor's agreement sets its own terms.</p>
    </div>
  );
}
