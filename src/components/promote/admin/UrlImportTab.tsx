import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Link2, RefreshCw, RotateCcw, Send, X } from 'lucide-react';

import { parseUrlList, MAX_URLS_PER_BATCH } from '../../../../supabase/functions/_shared/promoteExtract';
import type { SourceRow } from '../../../lib/promote/integrations';
import {
  IMPORT_STATUS_LABEL, IN_PROGRESS, LISTED, confidenceTone, continueQueue, importUrls, loadImports, loadOverview, money,
  rejectImports, retryImports, saveDraft, sendToSource, suggestSource, sumOf,
  type ImportDraft, type ImportStatus, type Overview, type UrlImportRow,
} from '../../../lib/promote/acquisition';
import { Pill, PlacementDraftForm, PricingPreview, ui } from './PlacementDraftForm';

/**
 * Import by URL: paste placement links, NowOpen reads each page and keeps
 * only what the page says, an admin checks and fixes the draft, then sends
 * it to a supplier's source for the normal staged review. A public listing
 * is not permission to resell, so a draft can only go to a source linked to
 * a media owner, and applying it still creates a placement for review.
 */

const FILTERS: [string, string, ImportStatus[] | null][] = [
  ['ready', 'Ready for review', ['extracted']],
  ['progress', 'In progress', ['queued', 'fetching']],
  ['problems', 'Blocked or failed', ['blocked', 'failed']],
  ['staged', 'Sent for review', ['staged']],
  ['rejected', 'Rejected', ['rejected']],
  ['all', 'All', null],
];

const statusTone = (s: ImportStatus) =>
  s === 'extracted' ? 'blue' : s === 'staged' ? 'green' : s === 'blocked' || s === 'failed' ? 'red' : s === 'rejected' ? 'gray' : 'amber';
const basisTone = (b: string) => b === 'structured' ? 'green' : b === 'quoted' ? 'blue' : 'amber';
const BASIS_WORDS: Record<string, string> = { structured: 'page data', quoted: 'on the page', inferred: 'inferred' };
const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

function OverviewStrip({ o }: { o: Overview | null }) {
  const cells: [string, string | number][] = o ? [
    ['Placements on file', sumOf(o.placements) - (o.placements.archived ?? 0) - (o.placements.rejected ?? 0)],
    ['Listed', sumOf(o.placements, LISTED)],
    ['Waiting for placement review', o.placements.pending_review ?? 0],
    ['Confirmed available now', o.available_now],
    ['Countries · cities', `${o.countries} · ${o.cities}`],
    ['Media owners (verified)', `${sumOf(o.media_owners)} (${o.media_owners.verified ?? 0})`],
    ['Agreements in force', o.agreements_in_force],
    ['Staged rows waiting', o.staged_rows_waiting],
  ] : [];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {(o ? cells : Array.from({ length: 8 }, () => ['…', '…'] as [string, string])).map(([k, v], i) => (
        <div key={i} className={ui.card}>
          <p className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{k}</p>
          <p className="mt-1 font-coolvetica text-2xl text-gray-900 dark:text-white">{v}</p>
        </div>
      ))}
    </div>
  );
}

function ImportDetail({ row, ownerId, onSaved }: { row: UrlImportRow; ownerId: string | null; onSaved: () => void }) {
  const [draft, setDraft] = useState<ImportDraft>(row.draft);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setDraft(row.draft), [row.id, row.draft]);
  const editable = row.status === 'extracted';
  const dirty = JSON.stringify(draft) !== JSON.stringify(row.draft);
  const x = row.extraction ?? {};
  const images = draft.image_urls ?? [];

  const save = async () => {
    setBusy(true); setMsg(null);
    try { await saveDraft(row.id, draft); setMsg('Saved.'); onSaved(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="mt-3 grid gap-4 border-t border-gray-200 pt-3 lg:grid-cols-[3fr_2fr] dark:border-gray-700">
      <div className="space-y-3">
        <PlacementDraftForm value={draft} onChange={setDraft} disabled={!editable} />
        {images.length > 0 && (
          <div>
            <p className={ui.label}>Photos from the page ({images.length}). Remove any that are not this placement.</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {images.map((u) => (
                <div key={u} className="relative">
                  <img src={u} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-28 rounded-md border border-gray-200 object-cover dark:border-gray-700" />
                  {editable && (
                    <button aria-label="Remove photo" className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white"
                      onClick={() => setDraft({ ...draft, image_urls: images.filter((i) => i !== u) })}><X size={12} /></button>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-gray-500">Photos stay the supplier's. They are shown with the listing only once the supplier has agreed.</p>
          </div>
        )}
        {editable && (
          <div className="flex items-center gap-2">
            <button className={ui.primary} disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save draft'}</button>
            {msg && <span className="text-[13px] text-gray-600 dark:text-gray-300">{msg}</span>}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className={ui.card}>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Price</p>
          <div className="mt-2"><PricingPreview draft={draft} ownerId={ownerId} /></div>
          {!ownerId && <p className="mt-2 text-[12px] text-gray-500">Choose the supplier's source above to use its agreement.</p>}
        </div>
        <div className={ui.card}>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">What the page supports</p>
          <ul className="mt-2 space-y-1.5 text-[13px]">
            {Object.entries(x.fields ?? {}).map(([k, f]) => f && (
              <li key={k}>
                <span className="font-semibold text-gray-800 dark:text-gray-100">{k.replace(/_/g, ' ')}</span>{' '}
                <Pill tone={basisTone(f.basis)}>{BASIS_WORDS[f.basis]} · {Math.round(f.confidence * 100)}%</Pill>
                <span className="ml-1 text-gray-700 dark:text-gray-300">{String(f.value).slice(0, 140)}</span>
                {f.evidence && <span className="block text-[12px] italic text-gray-500">“{f.evidence}”</span>}
              </li>
            ))}
            {Object.keys(x.fields ?? {}).length === 0 && <li className="text-gray-500">Nothing could be read.</li>}
          </ul>
          {(x.dropped?.length ?? 0) > 0 && (
            <details className="mt-2 text-[13px]">
              <summary className="cursor-pointer font-semibold text-amber-800 dark:text-amber-300">{x.dropped!.length} values left out</summary>
              <ul className="mt-1 space-y-0.5 text-gray-700 dark:text-gray-300">
                {x.dropped!.map((d, i) => <li key={i}>{d.field.replace(/_/g, ' ')}: {String(d.value).slice(0, 80)} — {d.why}</li>)}
              </ul>
            </details>
          )}
          {(x.notes?.length ?? 0) > 0 && <ul className="mt-2 list-disc pl-4 text-[12px] text-gray-600 dark:text-gray-400">{x.notes!.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          <p className="mt-2 text-[12px] text-gray-500">
            Read {when(row.processed_at)}{row.ai_model ? ` · AI: ${row.ai_model}` : ' · no AI'} ·{' '}
            <a className="inline-flex items-center gap-0.5 underline" href={row.final_url ?? row.url} target="_blank" rel="noreferrer noopener">open page <ExternalLink size={11} /></a>
          </p>
          <p className="mt-1 text-[12px] text-gray-500">Audience figures and availability are never taken from a public page. Availability is confirmed by the owner.</p>
        </div>
      </div>
    </div>
  );
}

export default function UrlImportTab({ sources, onStaged }: { sources: SourceRow[]; onStaged: (runId: string) => void }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<UrlImportRow[] | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [filter, setFilter] = useState('ready');
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sourceId, setSourceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parsed = useMemo(() => parseUrlList(text), [text]);
  const owned = useMemo(() => sources.filter((s) => s.owner_id), [sources]);
  const statuses = FILTERS.find(([k]) => k === filter)?.[2] ?? null;

  const load = useCallback(async () => {
    try {
      const [r, o] = await Promise.all([loadImports(statuses), loadOverview()]);
      setRows(r); setOverview(o); setErr(null);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [statuses]);

  useEffect(() => { void load(); }, [load]);

  // Poll while anything is being read.
  const anyInProgress = (overview?.url_imports.queued ?? 0) + (overview?.url_imports.fetching ?? 0) > 0;
  useEffect(() => {
    if (!anyInProgress) return;
    timer.current = setTimeout(() => { void load(); }, 4000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [anyInProgress, load, rows]);

  const shownIds = new Set((rows ?? []).map((r) => r.id));
  const pickedRows = (rows ?? []).filter((r) => picked.has(r.id) && shownIds.has(r.id));
  const pickedReady = pickedRows.filter((r) => r.status === 'extracted');
  const pickedProblem = pickedRows.filter((r) => r.status === 'failed' || r.status === 'blocked');
  const source = sources.find((s) => s.id === sourceId) ?? null;
  const stuck = (rows ?? []).some((r) => r.status === 'queued' && Date.now() - new Date(r.created_at).getTime() > 60_000);

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true); setErr(null); setNote(null);
    try { const m = await fn(); if (m) setNote(m); await load(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const doImport = () => run(async () => {
    const r = await importUrls(parsed.urls.join('\n'));
    setText(''); setFilter('progress');
    const reused = r.imports.filter((i) => i.reused).length;
    return `${r.imports.length - reused} links queued${reused ? `, ${reused} already imported in the last 24 hours` : ''}. Pages are read in the background; this list updates by itself.`;
  });

  const doSend = () => run(async () => {
    if (!source) throw new Error('Choose the supplier\'s source first');
    const r = await sendToSource(pickedReady.map((x) => x.id), source.id);
    setPicked(new Set());
    onStaged(r.run_id);
  });

  // When one row is picked, suggest the source whose website matches its domain.
  useEffect(() => {
    if (sourceId || pickedReady.length === 0) return;
    const s = suggestSource(pickedReady[0].domain, owned);
    if (s) setSourceId(s.id);
  }, [pickedReady, owned, sourceId]);

  return (
    <div className="space-y-4">
      <OverviewStrip o={overview} />

      <div className={`${ui.card} space-y-3`}>
        <div className="flex items-center gap-2">
          <Link2 size={16} className="text-gray-500" />
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Import placements by link</p>
        </div>
        <p className="text-sm text-gray-700 dark:text-gray-300">
          Paste up to {MAX_URLS_PER_BATCH} placement page links, one per line. NowOpen reads each page (respecting the site's robots.txt
          and any refusal), keeps only facts written on the page, and leaves a draft here for you to check. Nothing is listed from here.
        </p>
        <textarea className={ui.field} rows={4} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'https://provider.example/billboards/lekki-gantry\nhttps://provider.example/billboards/ikeja-led'} />
        <div className="flex flex-wrap items-center gap-3">
          <button className={ui.primary} disabled={busy || parsed.urls.length === 0} onClick={doImport}>
            {busy ? 'Working…' : `Import ${parsed.urls.length || ''} ${parsed.urls.length === 1 ? 'link' : 'links'}`}
          </button>
          {parsed.rejected.length > 0 && (
            <span className="text-[13px] text-amber-800 dark:text-amber-300">
              Left out: {parsed.rejected.slice(0, 3).map((r) => `${r.input.slice(0, 40)} (${r.why})`).join('; ')}{parsed.rejected.length > 3 ? ` and ${parsed.rejected.length - 3} more` : ''}
            </span>
          )}
        </div>
      </div>

      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      {note && <p className="text-sm text-green-800 dark:text-green-300">{note}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, l, st]) => {
          const n = st ? sumOf(overview?.url_imports, st) : sumOf(overview?.url_imports);
          return (
            <button key={k} className={`${ui.btn} ${filter === k ? 'ring-2 ring-green-600' : ''}`} onClick={() => { setFilter(k); setPicked(new Set()); }}>
              {l} {overview ? n : ''}
            </button>
          );
        })}
        <span className="flex-1" />
        {stuck && <button className={ui.btn} disabled={busy} onClick={() => run(async () => { await continueQueue(); return 'Continuing the waiting links.'; })}><RotateCcw size={14} /> Continue waiting links</button>}
        <button className={ui.btn} onClick={() => void load()}><RefreshCw size={14} /> Refresh</button>
      </div>

      {pickedRows.length > 0 && (
        <div className={`${ui.card} flex flex-wrap items-end gap-3`}>
          <span className="text-sm font-semibold text-gray-900 dark:text-white">{pickedRows.length} chosen</span>
          {pickedReady.length > 0 && (<>
            <label className={`${ui.label} min-w-[260px] flex-1`}>Supplier's source (must be linked to a media owner)
              <select className={ui.field} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                <option value="">Choose a source</option>
                {owned.map((s) => <option key={s.id} value={s.id}>{s.name}{s.owner ? ` · ${s.owner.name}` : ''}</option>)}
              </select>
            </label>
            <button className={ui.primary} disabled={busy || !source} onClick={doSend}><Send size={14} /> Send {pickedReady.length} for review</button>
          </>)}
          {pickedProblem.length > 0 && (
            <button className={ui.btn} disabled={busy} onClick={() => run(async () => `${await retryImports(pickedProblem.map((r) => r.id))} links queued again.`)}>
              <RotateCcw size={14} /> Retry {pickedProblem.length}
            </button>
          )}
          <button className={ui.btn} disabled={busy} onClick={() => run(async () => { const n = await rejectImports(pickedRows.map((r) => r.id)); setPicked(new Set()); return `${n} rejected.`; })}>
            Reject {pickedRows.length}
          </button>
          {owned.length === 0 && pickedReady.length > 0 && (
            <p className="w-full text-[13px] text-amber-800 dark:text-amber-300">
              No source is linked to a media owner yet. Add the supplier as a source (Sources tab) and link its media owner before sending drafts. A public listing alone is not permission to resell.
            </p>
          )}
        </div>
      )}

      {rows === null ? <p className="text-sm text-gray-500">Loading…</p>
        : rows.length === 0 ? <div className={ui.card}><p className="text-sm text-gray-600 dark:text-gray-300">Nothing here yet.</p></div>
        : (
          <div className="space-y-2">
            {rows.map((r) => {
              const selectable = ['extracted', 'failed', 'blocked'].includes(r.status);
              const d = r.draft ?? {};
              return (
                <div key={r.id} className={ui.card}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="checkbox" aria-label="Choose" disabled={!selectable} checked={picked.has(r.id)} onChange={() => toggle(r.id)} className="h-4 w-4" />
                    <button className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <Pill tone={statusTone(r.status)}>{IMPORT_STATUS_LABEL[r.status]}</Pill>
                      {r.confidence != null && <Pill tone={confidenceTone(r.confidence)}>{Math.round(r.confidence * 100)}% complete</Pill>}
                      <span className="truncate font-semibold text-gray-900 dark:text-white">{d.title ?? r.page_title ?? r.url}</span>
                      <span className="text-[13px] text-gray-500">{r.domain}{d.city ? ` · ${d.city}` : ''}</span>
                      <span className="flex-1" />
                      <span className="text-[13px] text-gray-700 dark:text-gray-300">{d.rate_amount != null ? `${money(d.rate_amount, d.currency)}${d.rate_period ? ` / ${d.rate_period}` : ''}` : 'No price'}</span>
                      <span className="text-[12px] text-gray-500">{when(r.created_at)}</span>
                    </button>
                  </div>
                  {r.error && <p className="mt-1 text-[13px] text-red-700 dark:text-red-300">{r.error}</p>}
                  {IN_PROGRESS.includes(r.status) && <p className="mt-1 text-[13px] text-gray-500">{r.status === 'fetching' ? 'Reading the page…' : 'Waiting its turn…'}</p>}
                  {open === r.id && ['extracted', 'staged', 'rejected'].includes(r.status) && (
                    <ImportDetail row={r} ownerId={source?.owner_id ?? suggestSource(r.domain, owned)?.owner_id ?? null} onSaved={() => void load()} />
                  )}
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}
