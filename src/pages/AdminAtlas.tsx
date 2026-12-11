import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink, RefreshCw, Upload } from 'lucide-react';

import { useAuth } from '../contexts/AuthContext';
import { applySeo } from '../lib/seo';
import { formatLocalDate } from '../lib/dates';
import ConfirmDialog from '../components/ConfirmDialog';
import { TYPES } from '../lib/atlas/atlas';
import { health, inheritedRules, typeGaps, type NodeRow } from '../lib/atlas/health';
import {
  MISS_DAYS, loadAdminData, nodesToCsv, planImport, reviewSuggestion, setTemplateType, updateNode,
  type AdminData, type ImportPlan, type NodePatch, type SuggestionRow,
} from '../lib/atlas/admin';
import { resetLive, typesForFormat } from '../lib/atlas/live';

/**
 * /admin/atlas — the Creative Atlas manager (brief §12, §15, Phase 7).
 *
 * Reads the live tables, never the seed, so what it shows is what visitors
 * get. Admins can: see taxonomy health; edit a node's name, description,
 * synonyms and publishing state (visitors see the change on their next page
 * load: lib/atlas/live.ts); bulk-edit those four by CSV (update only); review
 * AI and search-miss suggestions; read the searches the Atlas could not
 * place; and link uploaded templates to a creative type.
 *
 * It does NOT add, move or delete nodes, or edit specs and questions: those
 * still ship in code (src/lib/atlas/data) and reach the tables via the seed.
 */

type Tab = 'health' | 'types' | 'suggestions' | 'searches' | 'templates';
const TABS: [Tab, string][] = [
  ['health', 'Health'], ['types', 'Types'], ['suggestions', 'Suggestions'], ['searches', 'Unplaced searches'], ['templates', 'Templates'],
];

const LEVEL = ['', 'Family', 'Category', 'Subcategory', 'Type', 'Variation'];
const card = 'rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900';
const btn = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700';
const primary = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-green-700 px-3 text-sm font-bold text-white hover:bg-green-800 disabled:opacity-50';
const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white';

function Stat({ label, value, note }: { label: string; value: number | string; note?: string }) {
  return (
    <div className={card}>
      <p className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 font-coolvetica text-2xl text-gray-900 dark:text-white">{value}</p>
      {note && <p className="mt-0.5 text-[12px] text-gray-500">{note}</p>}
    </div>
  );
}

function StatusPill({ status }: { status: NodeRow['status'] }) {
  const tone = status === 'published' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
    : status === 'draft' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
      : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{status}</span>;
}

/* ── Health ─────────────────────────────────────────────────────────────── */

function HealthTab({ data, openType }: { data: AdminData; openType: (key: string) => void }) {
  const h = useMemo(() => health({
    ...data, pendingSuggestions: data.suggestions.filter((s) => s.status === 'pending').length,
  }), [data]);
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Families" value={h.levels[1]} />
        <Stat label="Categories" value={h.levels[2]} />
        <Stat label="Subcategories" value={h.levels[3]} />
        <Stat label="Creative types" value={h.levels[4]} note={`${h.types.published} published · ${h.types.draft} draft · ${h.types.deprecated} deprecated`} />
        <Stat label="Variations" value={h.levels[5]} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Types below standard" value={h.gaps.length} note="Missing description, synonyms, examples or specs" />
        <Stat label="Duplicate names" value={h.duplicates.length} />
        <Stat label="Uploaded templates" value={h.templates.uploaded} note={`${h.templates.published} published`} />
        <Stat label="Templates not linked to a type" value={h.templates.unmapped} note={`${h.templates.unmappedPublished} of them published`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Suggestions waiting" value={h.pendingSuggestions} />
        <Stat label={`Unplaced searches (${MISS_DAYS} days)`} value={data.misses.length} note={`${h.topMisses.length} distinct`} />
        <Stat label="Most requested types" value="Not measured" note="No request records are kept yet." />
        <Stat label="Most popular families" value="Not measured" note="Atlas page views are not tracked yet." />
      </div>

      <section className={card}>
        <h2 className="mb-2 font-coolvetica text-lg text-gray-900 dark:text-white">Below the minimum standard</h2>
        {h.gaps.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-300">Every published and draft type meets the standard.</p> : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {h.gaps.slice(0, 100).map((g) => (
              <li key={g.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <button type="button" onClick={() => openType(g.key)} className="text-left font-semibold text-gray-900 hover:underline dark:text-white">{g.name}</button>
                <span className="text-gray-500">missing {g.missing.join(', ')} <StatusPill status={g.status} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {h.duplicates.length > 0 && (
        <section className={card}>
          <h2 className="mb-2 font-coolvetica text-lg text-gray-900 dark:text-white">Duplicate names</h2>
          <ul className="space-y-1 text-sm">{h.duplicates.map((d) => <li key={d.keys.join()}><span className="font-semibold">{d.name}</span>: {d.keys.join(', ')}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

/* ── Types: edit, publish, bulk CSV ─────────────────────────────────────── */

function Editor({ node, specCount, exampleCount, rule, onSave, onClose }: {
  node: NodeRow; specCount: number; exampleCount: number; rule: string | null;
  onSave: (patch: NodePatch) => Promise<void>; onClose: () => void;
}) {
  const [name, setName] = useState(node.name);
  const [description, setDescription] = useState(node.description);
  const [aka, setAka] = useState(node.aka.join('; '));
  const [status, setStatus] = useState(node.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch: NodePatch = {};
  if (name.trim() !== node.name) patch.name = name.trim();
  if (description.trim() !== node.description) patch.description = description.trim();
  const akaList = aka.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
  if (akaList.join('|') !== node.aka.join('|')) patch.aka = akaList;
  if (status !== node.status) patch.status = status;
  const dirty = Object.keys(patch).length > 0;
  const gaps = node.level === 4 ? typeGaps({ ...node, description, aka: akaList }, specCount, exampleCount, rule) : [];
  const slug = node.level === 4 ? node.slug : null;

  const save = async () => {
    setBusy(true); setError(null);
    try { await onSave(patch); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <section className={`${card} space-y-3`} aria-label={`Edit ${node.name}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] text-gray-500">{LEVEL[node.level]} · <code>{node.key}</code></p>
          <h3 className="font-coolvetica text-lg text-gray-900 dark:text-white">{node.name}</h3>
        </div>
        <div className="flex gap-2">
          {slug && <Link to={`/media/atlas/type/${slug}`} target="_blank" className={btn}><ExternalLink size={14} />View</Link>}
          <button type="button" onClick={onClose} className={btn}>Close</button>
        </div>
      </div>
      <label className="block text-sm font-semibold">Name<input className={`${field} mt-1`} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block text-sm font-semibold">Description<textarea rows={3} className={`${field} mt-1`} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <label className="block text-sm font-semibold">Synonyms <span className="font-normal text-gray-500">(separate with ;)</span><textarea rows={2} className={`${field} mt-1`} value={aka} onChange={(e) => setAka(e.target.value)} /></label>
      <label className="block text-sm font-semibold">Status
        <select className={`${field} mt-1`} value={status} onChange={(e) => setStatus(e.target.value as NodeRow['status'])}>
          <option value="published">Published: visitors see it</option>
          <option value="draft">Draft: hidden from visitors</option>
          <option value="deprecated">Deprecated: hidden, kept for history</option>
        </select>
      </label>
      {node.level === 4 && (
        <p className="text-[13px] text-gray-500">{specCount} sizes · {exampleCount} request examples{gaps.length ? ` · below standard: missing ${gaps.join(', ')}` : ' · meets the standard'}</p>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      <button type="button" disabled={!dirty || busy || !name.trim()} onClick={save} className={primary}>{busy ? 'Saving…' : 'Save'}</button>
    </section>
  );
}

function TypesTab({ data, actor, focus, onChanged }: {
  data: AdminData; actor: string | null; focus: string | null; onChanged: (rows: NodeRow[]) => void;
}) {
  const [q, setQ] = useState('');
  const [level, setLevel] = useState(4);
  const [status, setStatus] = useState<'' | NodeRow['status']>('');
  const [open, setOpen] = useState<string | null>(focus);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [applying, setApplying] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => { if (focus) setOpen(focus); }, [focus]);

  const count = (ids: string[]) => { const m = new Map<string, number>(); for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1); return m; };
  const specs = useMemo(() => count(data.specNodeIds), [data]);
  const examples = useMemo(() => count(data.exampleNodeIds), [data]);
  const rules = useMemo(() => inheritedRules(data.nodes), [data]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.nodes.filter((n) => n.level === level && (!status || n.status === status)
      && (!needle || n.name.toLowerCase().includes(needle) || n.key.includes(needle) || n.aka.some((a) => a.toLowerCase().includes(needle))));
  }, [data, q, level, status]);
  const node = open ? data.nodes.find((n) => n.key === open) ?? null : null;

  const save = async (n: NodeRow, patch: NodePatch) => {
    const row = await updateNode(n.id, patch, actor);
    resetLive();
    onChanged([row]);
  };

  const download = () => {
    const blob = new Blob([nodesToCsv(data.nodes)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `creative-atlas-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setResult(null);
    if (!file) return;
    setPlan(planImport(await file.text(), data.nodes));
  };

  const apply = async () => {
    if (!plan) return;
    setApplying(true);
    const saved: NodeRow[] = [];
    const failed: string[] = [];
    for (const c of plan.changes) {
      try { saved.push(await updateNode(c.id, c.patch, actor)); } catch (err) { failed.push(`${c.key}: ${err instanceof Error ? err.message : String(err)}`); }
    }
    resetLive();
    onChanged(saved);
    setApplying(false); setConfirm(false); setPlan(null);
    setResult(`${saved.length} saved${failed.length ? `, ${failed.length} failed: ${failed.join('; ')}` : ''}.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1 text-sm font-semibold">Search<input className={`${field} mt-1`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, key or synonym" /></label>
        <label className="text-sm font-semibold">Level
          <select className={`${field} mt-1`} value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((l) => <option key={l} value={l}>{LEVEL[l]}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Status
          <select className={`${field} mt-1`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="">Any</option><option value="published">Published</option><option value="draft">Draft</option><option value="deprecated">Deprecated</option>
          </select>
        </label>
        <button type="button" onClick={download} className={btn}><Download size={14} />Export CSV</button>
        <label className={`${btn} cursor-pointer`}><Upload size={14} />Import CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={pick} /></label>
      </div>
      <p className="text-[13px] text-gray-500">The CSV edits name, description, synonyms and status of existing rows only. It never adds, moves or deletes anything.</p>
      {result && <p role="status" className="text-sm font-semibold text-gray-800 dark:text-gray-100">{result}</p>}

      {plan && (
        <section className={`${card} space-y-2`} aria-label="Import preview">
          <h3 className="font-coolvetica text-lg">Import preview: {plan.changes.length} change{plan.changes.length === 1 ? '' : 's'}</h3>
          {plan.problems.length > 0 && <ul className="list-disc pl-5 text-sm text-red-700">{plan.problems.slice(0, 20).map((p) => <li key={p}>{p}</li>)}</ul>}
          <ul className="max-h-72 space-y-1 overflow-auto text-sm">
            {plan.changes.map((c) => (
              <li key={c.key}><code>{c.key}</code>: {Object.keys(c.patch).map((k) => {
                const f = k as keyof NodePatch;
                const show = (v: unknown) => (Array.isArray(v) ? v.join('; ') : String(v ?? ''));
                return <span key={k} className="block pl-3 text-gray-600 dark:text-gray-300">{k}: “{show(c.before[f])}” → “{show(c.patch[f])}”</span>;
              })}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button type="button" disabled={plan.changes.length === 0} onClick={() => setConfirm(true)} className={primary}>Apply {plan.changes.length}</button>
            <button type="button" onClick={() => setPlan(null)} className={btn}>Discard</button>
          </div>
        </section>
      )}

      {node && (
        <Editor
          key={node.key + node.updated_at} node={node}
          specCount={specs.get(node.id) ?? 0} exampleCount={examples.get(node.id) ?? 0} rule={rules.get(node.id) ?? null}
          onSave={(p) => save(node, p)} onClose={() => setOpen(null)}
        />
      )}

      <p className="text-[13px] text-gray-500">{rows.length} {LEVEL[level].toLowerCase()}{rows.length === 1 ? '' : 's'}</p>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900">
        {rows.slice(0, 300).map((n) => {
          const gaps = n.level === 4 ? typeGaps(n, specs.get(n.id) ?? 0, examples.get(n.id) ?? 0, rules.get(n.id) ?? null) : [];
          return (
            <li key={n.id}>
              <button type="button" onClick={() => setOpen(n.key)} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800">
                <span className="min-w-0">
                  <span className="block font-semibold text-gray-900 dark:text-white">{n.name}</span>
                  <span className="block truncate text-[12px] text-gray-500">{n.key}</span>
                </span>
                <span className="flex items-center gap-2">
                  {gaps.length > 0 && <span className="text-[12px] text-amber-700 dark:text-amber-400">missing {gaps.join(', ')}</span>}
                  <StatusPill status={n.status} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > 300 && <p className="text-[13px] text-gray-500">Showing the first 300. Narrow the search to see the rest.</p>}

      <ConfirmDialog
        open={confirm} busy={applying}
        title="Apply this import?"
        message={`${plan?.changes.length ?? 0} rows will change. Each edit is recorded in the audit log with your account.`}
        confirmLabel="Apply" onConfirm={apply} onCancel={() => setConfirm(false)}
      />
    </div>
  );
}

/* ── Suggestions ────────────────────────────────────────────────────────── */

function SuggestionsTab({ data, actor, onReviewed }: { data: AdminData; actor: string | null; onReviewed: (row: SuggestionRow) => void }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = data.suggestions.filter((s) => s.status === 'pending');
  const done = data.suggestions.filter((s) => s.status !== 'pending').slice(0, 20);

  const review = async (s: SuggestionRow, status: 'approved' | 'rejected') => {
    setBusy(s.id); setError(null);
    try { onReviewed(await reviewSuggestion(s.id, status, notes[s.id] ?? '', actor)); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-gray-300">
        AI and search misses may only suggest. Approving records the decision; a new type itself is added to the master data and reaches the tables through the seed.
      </p>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      {pending.length === 0 ? <p className={card}>No suggestions are waiting.</p> : pending.map((s) => (
        <section key={s.id} className={`${card} space-y-2`}>
          <p className="text-[12px] text-gray-500">{s.source} · {formatLocalDate(s.created_at)}</p>
          {s.reason && <p className="text-sm text-gray-800 dark:text-gray-100">{s.reason}</p>}
          <pre className="max-h-48 overflow-auto rounded-lg bg-gray-50 p-2 text-[12px] dark:bg-gray-800">{JSON.stringify(s.proposal, null, 2)}</pre>
          <input className={field} placeholder="Note (optional)" value={notes[s.id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))} />
          <div className="flex gap-2">
            <button type="button" disabled={busy === s.id} onClick={() => review(s, 'approved')} className={primary}>Approve</button>
            <button type="button" disabled={busy === s.id} onClick={() => review(s, 'rejected')} className={btn}>Reject</button>
          </div>
        </section>
      ))}
      {done.length > 0 && (
        <section className={card}>
          <h3 className="mb-2 font-coolvetica text-lg">Recently reviewed</h3>
          <ul className="space-y-1 text-sm">{done.map((s) => <li key={s.id}>{s.status} · {s.source} · {s.reason || '(no reason)'}{s.review_note ? ` · “${s.review_note}”` : ''}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

/* ── Unplaced searches ──────────────────────────────────────────────────── */

function SearchesTab({ data }: { data: AdminData }) {
  const top = useMemo(() => health({ ...data, pendingSuggestions: 0 }).topMisses, [data]);
  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-300">
        What signed-in visitors described in the last {MISS_DAYS} days that the Atlas could not place. Visitors who are not signed in are not recorded.
      </p>
      {top.length === 0 ? <p className={card}>Nothing recorded yet.</p> : (
        <table className="w-full overflow-hidden rounded-xl border border-gray-200 bg-white text-sm dark:border-gray-700 dark:bg-gray-900">
          <thead><tr className="text-left text-[12px] uppercase text-gray-500"><th className="p-3">Search</th><th className="p-3">Times</th><th className="p-3">Last</th><th className="p-3" /></tr></thead>
          <tbody>
            {top.map((m) => (
              <tr key={m.query} className="border-t border-gray-100 dark:border-gray-800">
                <td className="p-3 font-semibold">{m.query}</td><td className="p-3">{m.count}</td><td className="p-3">{formatLocalDate(m.last)}</td>
                <td className="p-3"><Link to={`/media/atlas?q=${encodeURIComponent(m.query)}`} target="_blank" className="text-green-700 underline">Try it</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/* ── Template links ─────────────────────────────────────────────────────── */

function TemplatesTab({ data, onLinked }: { data: AdminData; onLinked: (key: string, typeKey: string | null) => void }) {
  const [only, setOnly] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useMemo(() => new Set(data.nodes.filter((n) => n.level === 4).map((n) => n.key)), [data]);
  const all = useMemo(() => [...TYPES].filter((t) => live.has(t.id)).sort((a, b) => a.name.localeCompare(b.name)), [live]);
  const name = useMemo(() => new Map(TYPES.map((t) => [t.id, t.name])), []);
  const rows = data.templates.filter((t) => !only || !t.atlas_type_key);

  const link = async (key: string, typeKey: string | null) => {
    setBusy(key); setError(null);
    try { await setTemplateType(key, typeKey); onLinked(key, typeKey); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Uploaded templates show on a type’s page once they are published and linked to it. Code templates are linked in the master data.
      </p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Only templates not linked yet</label>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      {rows.length === 0 ? <p className={card}>Nothing to link.</p> : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900">
          {rows.map((t) => {
            const suggested = typesForFormat(t.format, all);
            return (
              <li key={t.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block font-semibold text-gray-900 dark:text-white">{t.label}</span>
                  <span className="block text-[12px] text-gray-500">{t.key} · {t.format ?? 'no canvas'} · {t.status}{t.atlas_type_key ? ` · linked to ${name.get(t.atlas_type_key) ?? t.atlas_type_key}` : ''}</span>
                </span>
                <select
                  aria-label={`Creative type for ${t.label}`} disabled={busy === t.key}
                  className={`${field} max-w-xs`} value={t.atlas_type_key ?? ''}
                  onChange={(e) => link(t.key, e.target.value || null)}
                >
                  <option value="">Not linked</option>
                  {suggested.length > 0 && <optgroup label="Fits this canvas">{suggested.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>}
                  <optgroup label="All types">{all.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>
                </select>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function AdminAtlas() {
  const { user } = useAuth();
  const actor = user?.id ?? null;
  const [tab, setTab] = useState<Tab>('health');
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => applySeo({ title: 'Creative Atlas — Admin', description: 'Manage the Creative Atlas.', path: '/admin/atlas', robots: 'noindex, nofollow' }), []);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await loadAdminData()); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const replaceNodes = (rows: NodeRow[]) => setData((d) => d && {
    ...d, nodes: d.nodes.map((n) => rows.find((r) => r.id === n.id) ?? n),
  });

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <div className="site-container py-8">
        <Link to="/admin" className="mb-4 inline-flex items-center gap-1 text-sm text-gray-600 hover:underline dark:text-gray-300"><ArrowLeft size={14} />Admin</Link>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-coolvetica text-3xl text-gray-900 dark:text-white">Creative Atlas</h1>
            <p className="text-sm text-gray-600 dark:text-gray-300">Read from the live tables. Edits are audited and reach visitors on their next page load.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/media/atlas" target="_blank" className={btn}><ExternalLink size={14} />Open the Atlas</Link>
            <button type="button" onClick={() => { setData(null); void load(); }} className={btn}><RefreshCw size={14} />Refresh</button>
          </div>
        </div>

        <div role="tablist" aria-label="Atlas admin" className="mb-6 flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-800">
          {TABS.map(([id, label]) => (
            <button
              key={id} id={`atlas-tab-${id}`} role="tab" type="button" aria-selected={tab === id} aria-controls="atlas-panel"
              onClick={() => setTab(id)}
              className={`-mb-px min-h-[44px] border-b-2 px-3 text-sm font-semibold ${tab === id ? 'border-green-700 text-gray-900 dark:text-white' : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'}`}
            >{label}</button>
          ))}
        </div>

        <div id="atlas-panel" role="tabpanel" aria-labelledby={`atlas-tab-${tab}`}>
          {error && (
            <div role="alert" className={`${card} text-sm text-red-700`}>
              Could not load the Atlas tables: {error} <button type="button" onClick={() => void load()} className="ml-2 underline">Try again</button>
            </div>
          )}
          {!error && !data && <p className="text-sm text-gray-500">Loading the live tables…</p>}
          {data && tab === 'health' && <HealthTab data={data} openType={(k) => { setFocus(k); setTab('types'); }} />}
          {data && tab === 'types' && <TypesTab data={data} actor={actor} focus={focus} onChanged={replaceNodes} />}
          {data && tab === 'suggestions' && (
            <SuggestionsTab data={data} actor={actor} onReviewed={(row) => setData((d) => d && { ...d, suggestions: d.suggestions.map((s) => (s.id === row.id ? row : s)) })} />
          )}
          {data && tab === 'searches' && <SearchesTab data={data} />}
          {data && tab === 'templates' && (
            <TemplatesTab data={data} onLinked={(key, typeKey) => setData((d) => d && { ...d, templates: d.templates.map((t) => (t.key === key ? { ...t, atlas_type_key: typeKey } : t)) })} />
          )}
        </div>
      </div>
    </div>
  );
}
