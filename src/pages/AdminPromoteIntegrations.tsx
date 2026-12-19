import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Play, Plus, RefreshCw, Upload } from 'lucide-react';

import { applySeo } from '../lib/seo';
import ConfirmDialog from '../components/ConfirmDialog';
import { AgreementsTab, QuotesTab } from '../components/promote/admin/PromoteDealsTabs';
import DiscoveredSitesTab from '../components/promote/admin/DiscoveredSitesTab';
import UrlImportTab from '../components/promote/admin/UrlImportTab';
import { PlacementDraftForm } from '../components/promote/admin/PlacementDraftForm';
import {
  KIND_LABEL, STATUS_LABEL, applyRun, applySelected, createSource, describeCounts, discardRun, loadOwners, loadRunDetail, loadRuns,
  editStaged, loadSources, parseUpload, runNow, runNowBlocker, stageUpload, updateSource, uploadBlocker,
  type EventRow, type OwnerOption, type ParsedUpload, type RunRow, type SourceKind, type SourceRow, type SourceStatus,
  type StagedRow,
} from '../lib/promote/integrations';

/**
 * /admin/promote/integrations — the Promote Integration Centre (Phase 3).
 *
 * Every inventory source NowOpen knows about, what each one still needs, and
 * every sync run with what it did. Uploads are parsed in the browser by the
 * same parser the scheduled feed uses, staged in the database, reviewed here
 * row by row, and only then applied. Applying never lists a placement: new
 * ones arrive as pending_review for the existing placement review.
 *
 * The providers named in the brief appear as they are: awaiting access, or a
 * reference used to verify owners. This page cannot make one "active"
 * without a connector kind and a linked media owner (the database refuses).
 */

type Tab = 'url' | 'sources' | 'upload' | 'runs' | 'discovered' | 'agreements' | 'quotes';
const TABS: [Tab, string][] = [
  ['url', 'Import by URL'], ['sources', 'Sources'], ['upload', 'Upload inventory'], ['runs', 'Sync runs'], ['discovered', 'Discovered sites'],
  ['agreements', 'Agreements'], ['quotes', 'Quotes & settlements'],
];

const card = 'rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900';
const btn = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700';
const primary = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-green-700 px-3 text-sm font-bold text-white hover:bg-green-800 disabled:opacity-50';
const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white';
const label = 'block text-[12px] font-semibold text-gray-600 dark:text-gray-300';

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'never';

function Pill({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'gray' | 'blue'; children: React.ReactNode }) {
  const t = {
    green: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    gray: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
  }[tone];
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${t}`}>{children}</span>;
}

const statusTone = (s: SourceStatus) => s === 'active' ? 'green' : s === 'failing' ? 'red' : s === 'awaiting_access' ? 'amber' : s === 'directory_reference' ? 'blue' : 'gray';
const runTone = (s: string) => s === 'succeeded' ? 'green' : s === 'staged' ? 'blue' : s === 'failed' || s === 'dead' ? 'red' : 'gray';
const planTone = (p: string) => p === 'create' || p === 'created' ? 'green' : p === 'update' || p === 'updated' ? 'blue' : p === 'hold' || p === 'held' ? 'amber' : p === 'reject' || p === 'rejected' ? 'red' : 'gray';

/* ── Sources ────────────────────────────────────────────────────────────── */

interface Draft {
  status: SourceStatus; kind: SourceKind; owner_id: string; url: string; secret_name: string;
  schedule_minutes: string; freshness_days: string; full_snapshot: boolean; auto_apply: boolean;
  field_map: string; defaults: string; access_requirements: string;
}

const toDraft = (s: SourceRow): Draft => ({
  status: s.status, kind: s.kind, owner_id: s.owner_id ?? '', url: s.config?.url ?? '', secret_name: s.secret_name ?? '',
  schedule_minutes: s.schedule_minutes?.toString() ?? '', freshness_days: s.freshness_days?.toString() ?? '',
  full_snapshot: s.config?.full_snapshot === true, auto_apply: s.config?.auto_apply === true,
  field_map: s.config?.field_map ? JSON.stringify(s.config.field_map, null, 1) : '',
  defaults: s.config?.defaults ? JSON.stringify(s.config.defaults, null, 1) : '',
  access_requirements: s.access_requirements ?? '',
});

function parseJsonObject(text: string, what: string): Record<string, string> | undefined {
  if (!text.trim()) return undefined;
  const v = JSON.parse(text);
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${what} must be a JSON object`);
  return v;
}

function SourceEditor({ source, owners, onSaved, onCancel }: {
  source: SourceRow; owners: OwnerOption[]; onSaved: () => void; onCancel: () => void;
}) {
  const [d, setD] = useState<Draft>(() => toDraft(source));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const config = {
        ...source.config,
        url: d.url.trim() || undefined,
        full_snapshot: d.full_snapshot || undefined,
        auto_apply: d.auto_apply || undefined,
        field_map: parseJsonObject(d.field_map, 'Field map'),
        defaults: parseJsonObject(d.defaults, 'Defaults'),
      };
      await updateSource(source.id, {
        status: d.status, kind: d.kind, owner_id: d.owner_id || null,
        secret_name: d.secret_name.trim() || null,
        schedule_minutes: d.schedule_minutes ? Number(d.schedule_minutes) : null,
        freshness_days: d.freshness_days ? Number(d.freshness_days) : null,
        access_requirements: d.access_requirements.trim() || null,
        config: JSON.parse(JSON.stringify(config)),
      });
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };

  const isFeed = ['json_feed', 'xml_feed', 'partner_api'].includes(d.kind);
  return (
    <div className="mt-3 grid gap-3 border-t border-gray-200 pt-3 sm:grid-cols-2 dark:border-gray-700">
      <label className={label}>Status
        <select className={field} value={d.status} onChange={(e) => set('status', e.target.value as SourceStatus)}>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className={label}>Connector
        <select className={field} value={d.kind} onChange={(e) => set('kind', e.target.value as SourceKind)}>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className={`${label} sm:col-span-2`}>Media owner (placements are created under this owner)
        <select className={field} value={d.owner_id} onChange={(e) => set('owner_id', e.target.value)}>
          <option value="">Not linked</option>
          {owners.map((o) => <option key={o.id} value={o.id} disabled={o.verification === 'rejected'}>{o.name} ({o.verification})</option>)}
        </select>
      </label>
      {isFeed && (<>
        <label className={`${label} sm:col-span-2`}>Feed URL (https)
          <input className={field} value={d.url} onChange={(e) => set('url', e.target.value)} placeholder="https://provider.example/inventory.json" />
        </label>
        <label className={label}>Credential secret name
          <input className={field} value={d.secret_name} onChange={(e) => set('secret_name', e.target.value.toUpperCase())} placeholder="PROMOTE_FEED_PROVIDER" />
          <span className="font-normal text-gray-500">Set the secret itself on the promote-sync function. Never paste it here.</span>
        </label>
        <label className={label}>Fetch every (minutes, 15 or more)
          <input className={field} type="number" min={15} value={d.schedule_minutes} onChange={(e) => set('schedule_minutes', e.target.value)} />
        </label>
      </>)}
      <label className={label}>Freshness window (days)
        <input className={field} type="number" min={1} value={d.freshness_days} onChange={(e) => set('freshness_days', e.target.value)} />
        <span className="font-normal text-gray-500">No success inside this window marks the source failing.</span>
      </label>
      <div className="space-y-2 text-sm text-gray-700 dark:text-gray-200">
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={d.full_snapshot} onChange={(e) => set('full_snapshot', e.target.checked)} />
          <span>Each sync is the provider's full inventory (records missing from it are marked unavailable)</span></label>
        {isFeed && <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={d.auto_apply} onChange={(e) => set('auto_apply', e.target.checked)} />
          <span>Apply scheduled runs automatically (turn on only after reviewing a first run)</span></label>}
      </div>
      <label className={label}>Field map (JSON, our field → their column)
        <textarea className={`${field} font-mono`} rows={3} value={d.field_map} onChange={(e) => set('field_map', e.target.value)} placeholder='{"external_id": "SiteCode"}' />
      </label>
      <label className={label}>Defaults for every row (JSON)
        <textarea className={`${field} font-mono`} rows={3} value={d.defaults} onChange={(e) => set('defaults', e.target.value)} placeholder='{"country_code": "NG", "currency": "NGN"}' />
      </label>
      <label className={`${label} sm:col-span-2`}>What NowOpen still needs from this provider
        <textarea className={field} rows={2} value={d.access_requirements} onChange={(e) => set('access_requirements', e.target.value)} />
      </label>
      {err && <p className="text-sm text-red-700 sm:col-span-2 dark:text-red-300">{err}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className={primary} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <button className={btn} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function AddSource({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<SourceKind>('partner_upload');
  const [countries, setCountries] = useState('NG');
  const [needs, setNeeds] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (!open) return <button className={btn} onClick={() => setOpen(true)}><Plus size={14} /> Add a source</button>;
  const save = async () => {
    setErr(null);
    try {
      await createSource({
        name: name.trim(), kind,
        status: kind === 'directory_reference' ? 'directory_reference' : 'awaiting_access',
        country_codes: countries.split(/[\s,]+/).map((c) => c.toUpperCase()).filter(Boolean),
        access_requirements: needs.trim() || null,
      });
      setOpen(false); setName(''); setNeeds(''); onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div className={`${card} grid gap-3 sm:grid-cols-2`}>
      <label className={label}>Provider name<input className={field} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className={label}>Connector
        <select className={field} value={kind} onChange={(e) => setKind(e.target.value as SourceKind)}>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className={label}>Countries (ISO codes)<input className={field} value={countries} onChange={(e) => setCountries(e.target.value)} /></label>
      <label className={label}>What NowOpen needs from them<input className={field} value={needs} onChange={(e) => setNeeds(e.target.value)} /></label>
      <p className="text-[12px] text-gray-500 sm:col-span-2">New sources start as awaiting access. Activate one once the provider has agreed and its media owner is linked.</p>
      {err && <p className="text-sm text-red-700 sm:col-span-2 dark:text-red-300">{err}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className={primary} disabled={!name.trim()} onClick={save}>Add</button>
        <button className={btn} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

function SourcesTab({ sources, owners, reload }: { sources: SourceRow[]; owners: OwnerOption[]; reload: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<Record<string, string>>({});
  const [running, setRunning] = useState<string | null>(null);

  const go = async (s: SourceRow) => {
    setRunning(s.id);
    const res = await runNow(s.id);
    setRunning(null);
    setMessage((m) => ({ ...m, [s.id]: res.ok ? 'Run finished: see Sync runs.' : (res.reason ?? 'The run did not start') }));
    reload();
  };

  return (
    <div className="space-y-3">
      <AddSource onSaved={reload} />
      {sources.map((s) => {
        const blocker = runNowBlocker(s);
        return (
          <div key={s.id} className={card} data-testid="promote-source">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-coolvetica text-lg text-gray-900 dark:text-white">{s.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Pill tone={statusTone(s.status)}>{STATUS_LABEL[s.status]}</Pill>
                  <Pill tone="gray">{KIND_LABEL[s.kind]}</Pill>
                  {s.country_codes.length > 0 && <span className="text-[12px] text-gray-500">{s.country_codes.join(', ')}</span>}
                </div>
              </div>
              <div className="flex gap-2">
                {['json_feed', 'xml_feed', 'partner_api'].includes(s.kind) && (
                  <button className={btn} disabled={!!blocker || running === s.id} title={blocker ?? 'Fetch this feed now'} onClick={() => go(s)}>
                    <Play size={14} /> {running === s.id ? 'Running…' : 'Run now'}
                  </button>
                )}
                <button className={btn} onClick={() => setEditing(editing === s.id ? null : s.id)}>{editing === s.id ? 'Close' : 'Edit'}</button>
              </div>
            </div>
            <dl className="mt-3 grid gap-x-6 gap-y-1 text-[13px] text-gray-700 sm:grid-cols-3 dark:text-gray-300">
              <div><dt className="text-gray-500">Media owner</dt><dd>{s.owner ? `${s.owner.name} (${s.owner.verification})` : 'Not linked'}</dd></div>
              <div><dt className="text-gray-500">Last successful sync</dt><dd>{when(s.last_success_at)}</dd></div>
              <div><dt className="text-gray-500">Next scheduled</dt><dd>{s.schedule_minutes ? when(s.next_run_at) : 'Not scheduled'}</dd></div>
            </dl>
            {s.access_requirements && <p className="mt-2 text-[13px] text-gray-600 dark:text-gray-400"><span className="font-semibold">Needs: </span>{s.access_requirements}</p>}
            {s.last_error && <p className="mt-2 text-[13px] text-red-700 dark:text-red-300">Last error ({s.consecutive_failures} in a row): {s.last_error}</p>}
            {message[s.id] && <p className="mt-2 text-[13px] text-gray-700 dark:text-gray-200">{message[s.id]}</p>}
            {editing === s.id && <SourceEditor source={s} owners={owners} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
          </div>
        );
      })}
    </div>
  );
}

/* ── Staged review (shared by Upload and Runs) ──────────────────────────── */

function RunDetail({ run, onChanged }: { run: RunRow; onChanged: () => void }) {
  const [staged, setStaged] = useState<StagedRow[] | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'apply' | 'apply_selected' | 'discard' | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<string>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; payload: StagedRow['payload'] } | null>(null);

  const load = useCallback(() => {
    loadRunDetail(run.id).then((d) => { setStaged(d.staged); setEvents(d.events); }).catch((e) => setErr(String(e.message ?? e)));
  }, [run.id]);
  useEffect(load, [load]);

  const act = async () => {
    setBusy(true); setErr(null);
    try {
      if (confirm === 'apply') await applyRun(run.id);
      else if (confirm === 'apply_selected') await applySelected(run.id, [...picked]);
      else await discardRun(run.id);
      setConfirm(null); setPicked(new Set()); onChanged(); load();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setConfirm(null); }
    finally { setBusy(false); }
  };

  const plans = useMemo(() => {
    const c: Record<string, number> = {};
    for (const s of staged ?? []) c[s.plan] = (c[s.plan] ?? 0) + 1;
    return c;
  }, [staged]);
  const shown = (staged ?? []).filter((s) => filter === 'all' || s.plan === filter);

  return (
    <div className="mt-3 space-y-3 border-t border-gray-200 pt-3 dark:border-gray-700">
      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      {staged === null ? <p className="text-sm text-gray-500">Loading rows…</p> : (<>
        <div className="flex flex-wrap items-center gap-2">
          {['all', 'create', 'update', 'unchanged', 'hold', 'reject'].map((p) => (
            <button key={p} className={`${btn} ${filter === p ? 'ring-2 ring-green-600' : ''}`} onClick={() => setFilter(p)}>
              {p === 'all' ? `All ${staged.length}` : `${p} ${plans[p] ?? 0}`}
            </button>
          ))}
          {run.status === 'staged' && (<>
            <span className="flex-1" />
            <button className={btn} onClick={() => setConfirm('discard')}>Discard</button>
            {!run.full_snapshot && <button className={btn} disabled={picked.size === 0} onClick={() => setConfirm('apply_selected')}>Apply {picked.size} chosen</button>}
            <button className={primary} onClick={() => setConfirm('apply')}>Apply all</button>
          </>)}
        </div>
        <div className="max-h-[420px] overflow-auto rounded-lg border border-gray-200 dark:border-gray-700">
          <table className="w-full text-left text-[13px]">
            <thead className="sticky top-0 bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              <tr><th className="px-2 py-1.5">{run.status === 'staged' && !run.full_snapshot && (
                <input type="checkbox" aria-label="Choose all shown" className="h-4 w-4"
                  checked={shown.some((s) => !s.applied_at) && shown.filter((s) => !s.applied_at).every((s) => picked.has(s.id))}
                  onChange={(e) => setPicked(e.target.checked ? new Set(shown.filter((s) => !s.applied_at).map((s) => s.id)) : new Set())} />
              )}</th><th className="px-2">Row</th><th className="px-2">ID</th><th className="px-2">Title</th><th className="px-2">City</th><th className="px-2">Rate</th><th className="px-2">Plan</th><th className="px-2">Why</th><th className="px-2" /></tr>
            </thead>
            <tbody>
              {shown.slice(0, 500).map((s) => (
                <tr key={s.id} className="border-t border-gray-100 align-top dark:border-gray-800">
                  <td className="px-2 py-1.5">{run.status === 'staged' && !run.full_snapshot && !s.applied_at && (
                    <input type="checkbox" aria-label={`Choose row ${s.row_number}`} className="h-4 w-4" checked={picked.has(s.id)}
                      onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} />
                  )}</td>
                  <td className="px-2 py-1.5 text-gray-500">{s.row_number}</td>
                  <td className="px-2 font-mono">{s.external_id ?? '—'}</td>
                  <td className="px-2">{s.payload.title ?? '—'}</td>
                  <td className="px-2">{s.payload.city ?? '—'}</td>
                  <td className="px-2 whitespace-nowrap">{s.payload.rate_amount != null ? `${s.payload.currency ?? ''} ${Number(s.payload.rate_amount).toLocaleString()} / ${s.payload.rate_period ?? '?'}` : 'No rate'}</td>
                  <td className="px-2"><Pill tone={planTone(s.outcome ?? s.plan)}>{s.outcome ?? s.plan}</Pill></td>
                  <td className="px-2 text-gray-600 dark:text-gray-400">{s.reasons.join('; ')}</td>
                  <td className="px-2">{run.status === 'staged' && !s.applied_at && (
                    <button className="text-[13px] font-semibold text-green-700 underline dark:text-green-400" onClick={() => setEditing({ id: s.id, payload: s.payload })}>Edit</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > 500 && <p className="p-2 text-[12px] text-gray-500">Showing 500 of {shown.length}.</p>}
        </div>
        {events.length > 0 && (
          <details className="text-[13px] text-gray-700 dark:text-gray-300">
            <summary className="cursor-pointer font-semibold">{events.length} events</summary>
            <ul className="mt-2 space-y-1">
              {events.slice(0, 300).map((e) => (
                <li key={e.id}><Pill tone={planTone(e.kind === 'created' ? 'created' : e.kind.includes('suspect') || e.kind.includes('suspicious') ? 'held' : e.kind === 'rejected_row' ? 'rejected' : 'updated')}>{e.kind.replace(/_/g, ' ')}</Pill>{' '}
                  <span className="font-mono text-[12px]">{String(e.detail.external_id ?? '')}</span>{' '}
                  {Array.isArray(e.detail.reasons) ? (e.detail.reasons as string[]).join('; ') : ''}
                  {e.advert_id && <> · <Link className="text-green-700 underline dark:text-green-400" to={`/adverts/${e.advert_id}`}>placement</Link></>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </>)}
      {editing && <StagedEditor key={editing.id} id={editing.id} payload={editing.payload}
        onDone={(changed) => { setEditing(null); if (changed) { load(); onChanged(); } }} />}
      <ConfirmDialog
        open={confirm !== null} busy={busy}
        title={confirm === 'apply' ? 'Apply this run?' : confirm === 'apply_selected' ? `Apply ${picked.size} chosen rows?` : 'Discard this run?'}
        message={confirm === 'apply_selected'
          ? `Only the ${picked.size} chosen rows are applied: new placements are created for review (none is listed until approved), held and rejected rows change nothing. The other rows stay staged here for later.`
          : confirm === 'apply'
          ? `${plans.create ?? 0} placements will be created for review (none is listed until approved), ${plans.update ?? 0} updated. ${plans.hold ?? 0} held and ${plans.reject ?? 0} rejected rows change nothing. Price changes are recorded in the price history.`
          : 'Nothing from this run will be applied. The staged rows stay in the ledger.'}
        confirmLabel={confirm === 'discard' ? 'Discard' : 'Apply'} tone={confirm === 'discard' ? 'danger' : 'primary'}
        onConfirm={act} onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function StagedEditor({ id, payload, onDone }: { id: string; payload: StagedRow['payload']; onDone: (changed: boolean) => void }) {
  const [draft, setDraft] = useState(payload);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await editStaged(id, draft);
      if (r.plan === 'reject') { setErr(`Saved, but it would still be rejected: ${r.reasons.join('; ')}`); onDone(true); return; }
      onDone(true);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <div className={`${card} space-y-3 border-green-600`}>
      <p className="text-sm font-semibold text-gray-900 dark:text-white">Edit staged row</p>
      <PlacementDraftForm value={draft} onChange={setDraft} />
      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      <div className="flex gap-2">
        <button className={primary} disabled={busy} onClick={save}>{busy ? 'Checking…' : 'Save and check again'}</button>
        <button className={btn} onClick={() => onDone(false)}>Cancel</button>
      </div>
    </div>
  );
}

/* ── Upload ─────────────────────────────────────────────────────────────── */

function UploadTab({ sources, onStaged }: { sources: SourceRow[]; onStaged: (runId: string) => void }) {
  const [sourceId, setSourceId] = useState('');
  const [parsed, setParsed] = useState<ParsedUpload | null>(null);
  const [full, setFull] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const source = sources.find((s) => s.id === sourceId);
  const blocker = source ? uploadBlocker(source) : null;

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setParsed(null); setErr(null);
    if (!file || !source) return;
    try { setParsed(await parseUpload(file, source.config ?? {})); setFull(source.config?.full_snapshot === true); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
  };

  const stage = async () => {
    if (!parsed || !source) return;
    setBusy(true); setErr(null);
    try { onStaged(await stageUpload(source.id, parsed, full)); setParsed(null); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(false); }
  };

  return (
    <div className={`${card} space-y-4`}>
      <p className="text-sm text-gray-700 dark:text-gray-300">
        Upload a provider's inventory as .csv, .xlsx, .json or .xml. The first row (or each record) needs at least an ID, a name,
        a type from the Promote taxonomy, a country and a city. Nothing changes until you review the staged rows and apply them.
      </p>
      <label className={label}>Source
        <select className={field} value={sourceId} onChange={(e) => { setSourceId(e.target.value); setParsed(null); }}>
          <option value="">Choose a source</option>
          {sources.map((s) => <option key={s.id} value={s.id}>{s.name}{uploadBlocker(s) ? ' (not ready)' : ''}</option>)}
        </select>
      </label>
      {blocker && <p className="text-sm text-amber-800 dark:text-amber-300">{blocker}.</p>}
      {source && !blocker && (
        <label className={`${btn} cursor-pointer`}>
          <Upload size={14} /> Choose file
          <input type="file" accept=".csv,.xlsx,.json,.xml" className="sr-only" onChange={pick} />
        </label>
      )}
      {err && <p className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      {parsed && (
        <div className="space-y-3">
          <p className="text-sm text-gray-800 dark:text-gray-200">
            <span className="font-semibold">{parsed.fileName}</span>: {parsed.records.length} rows read,{' '}
            {parsed.problems.length === 0 ? 'no problems found in the file.' : `${parsed.problems.length} with problems (they will be rejected; the rest can go ahead).`}
          </p>
          {parsed.problems.length > 0 && (
            <ul className="max-h-48 overflow-auto rounded-lg border border-red-200 p-2 text-[13px] text-red-800 dark:border-red-900 dark:text-red-300">
              {parsed.problems.slice(0, 100).map((p) => <li key={p.row}>Row {p.row}: {p.problems.join('; ')}</li>)}
            </ul>
          )}
          <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
            <input type="checkbox" className="mt-1" checked={full} onChange={(e) => setFull(e.target.checked)} />
            <span>This file is the provider's complete inventory (anything it no longer lists is marked unavailable)</span>
          </label>
          <button className={primary} disabled={busy} onClick={stage}>{busy ? 'Staging…' : 'Stage for review'}</button>
        </div>
      )}
    </div>
  );
}

/* ── Runs ───────────────────────────────────────────────────────────────── */

function RunsTab({ runs, sources, openRun, setOpenRun, reload }: {
  runs: RunRow[]; sources: SourceRow[]; openRun: string | null; setOpenRun: (id: string | null) => void; reload: () => void;
}) {
  const name = (id: string) => sources.find((s) => s.id === id)?.name ?? 'Unknown source';
  if (runs.length === 0) {
    return <div className={card}><p className="text-sm text-gray-600 dark:text-gray-300">No sync has run yet. No provider has given NowOpen access, so there is nothing to fetch; uploads you stage will appear here.</p></div>;
  }
  return (
    <div className="space-y-2">
      {runs.map((r) => (
        <div key={r.id} className={card}>
          <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpenRun(openRun === r.id ? null : r.id)}>
            <Pill tone={runTone(r.status)}>{r.status}</Pill>
            <span className="font-semibold text-gray-900 dark:text-white">{name(r.source_id)}</span>
            <span className="text-[13px] text-gray-500">{r.trigger}{r.attempt > 1 ? ` · attempt ${r.attempt}` : ''}{r.file_name ? ` · ${r.file_name}` : ''}{r.full_snapshot ? ' · full inventory' : ''}</span>
            <span className="flex-1" />
            <span className="text-[13px] text-gray-600 dark:text-gray-300">{describeCounts(r.counts)}</span>
            <span className="text-[12px] text-gray-500">{when(r.created_at)}</span>
          </button>
          {r.error && <p className="mt-1 text-[13px] text-red-700 dark:text-red-300">{r.error}{r.next_retry_at ? ` · retry ${when(r.next_retry_at)}` : r.status === 'dead' ? ' · gave up after 5 attempts' : ''}</p>}
          {openRun === r.id && <RunDetail run={r} onChanged={reload} />}
        </div>
      ))}
    </div>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function AdminPromoteIntegrations() {
  // ?tab=quotes from the "quote waiting for terms" notification.
  const [tab, setTab] = useState<Tab>(() => {
    const t = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
    return TABS.some(([k]) => k === t) ? (t as Tab) : 'sources';
  });
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [owners, setOwners] = useState<OwnerOption[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [openRun, setOpenRun] = useState<string | null>(null);

  useEffect(() => applySeo({ title: 'Promote Integration Centre — Admin', description: 'Promote inventory sources and sync runs.', path: '/admin/promote/integrations', robots: 'noindex, nofollow' }), []);

  const reload = useCallback(() => {
    setErr(null);
    Promise.all([loadSources(), loadRuns(), loadOwners()])
      .then(([s, r, o]) => { setSources(s); setRuns(r); setOwners(o); })
      .catch((e) => {
        const m = e instanceof Error ? e.message : String(e);
        // RLS refusal reads as a missing-function grant; say what it means.
        setErr(/permission denied/i.test(m) ? 'This account cannot read Promote sources. The Integration Centre is for NowOpen admins.' : m);
      })
      .finally(() => setLoaded(true));
  }, []);
  useEffect(reload, [reload]);

  const active = sources.filter((s) => s.status === 'active').length;
  const failing = sources.filter((s) => s.status === 'failing').length;
  const awaiting = sources.filter((s) => s.status === 'awaiting_access').length;
  const staged = runs.filter((r) => r.status === 'staged').length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"><ArrowLeft size={14} /> Back to Admin</Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-coolvetica text-3xl text-gray-900 dark:text-white">Promote Integration Centre</h1>
          <p className="mt-1 max-w-3xl text-sm text-gray-600 dark:text-gray-400">Where placement inventory comes from, and what every sync did. Placements from a source arrive for review; none is listed straight from a feed.</p>
        </div>
        <button className={btn} onClick={reload}><RefreshCw size={14} /> Refresh</button>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Active sources', active], ['Failing', failing], ['Awaiting provider access', awaiting], ['Runs waiting for review', staged]].map(([k, v]) => (
          <div key={k as string} className={card}>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{k}</p>
            <p className="mt-1 font-coolvetica text-2xl text-gray-900 dark:text-white">{!loaded ? '…' : err ? '—' : v}</p>
          </div>
        ))}
      </div>

      <div role="tablist" className="mt-6 flex flex-wrap gap-2">
        {TABS.map(([k, v]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-[40px] rounded-lg px-3 text-sm font-semibold ${tab === k ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200'}`}>
            {v}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {err && <p className="mb-3 text-sm text-red-700 dark:text-red-300">Could not load: {err}</p>}
        {!loaded ? <p className="text-sm text-gray-500">Loading…</p>
          : err ? null
          : tab === 'url' ? <UrlImportTab sources={sources} onStaged={(id) => { reload(); setOpenRun(id); setTab('runs'); }} />
          : tab === 'sources' ? <SourcesTab sources={sources} owners={owners} reload={reload} />
            : tab === 'upload' ? <UploadTab sources={sources} onStaged={(id) => { reload(); setOpenRun(id); setTab('runs'); }} />
              : tab === 'discovered' ? <DiscoveredSitesTab onProspects={reload} />
              : tab === 'agreements' ? <AgreementsTab owners={owners} />
              : tab === 'quotes' ? <QuotesTab owners={owners} />
              : <RunsTab runs={runs} sources={sources} openRun={openRun} setOpenRun={setOpenRun} reload={reload} />}
      </div>
    </div>
  );
}
