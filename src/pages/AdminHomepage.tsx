import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Pause, Play, Plus, RefreshCw, Upload, X } from 'lucide-react';

import { applySeo } from '../lib/seo';
import { SlideView } from '../components/home/DiscoverySlides';
import {
  HOMEPAGE_FAMILIES, HOMEPAGE_TEMPLATES, INELIGIBLE_REASONS, loadHomepageRules, mixTotal, pinHomepageItem,
  refreshHomepageNow, saveHomepageItem, saveHomepageRules, setHomepageItemStatus,
  type HomepageAction, type HomepageFamily, type HomepageItemInput, type HomepageMediaKind, type HomepageRules,
  type HomepageStatus, type HomepageTemplate,
} from '../lib/homepageEngine';
import {
  BRAND_SOURCE_LABEL, brandDraftFields, readBrandSite, type BrandAnswer,
  FAMILY_LABEL, ORIGIN_LABEL, SCORE_PART_LABEL, TEMPLATE_LABEL, captureVideoFrame, countLibrary, creditLine, describeSchedule,
  guessMedia, loadCurrentSelection, loadEngineRuns, loadHomepageItems, loadItemStats, metaFromIngest, readMediaLink,
  searchBusinesses, statsLine, toPreviewSlide, uploadHomepageMedia, type ItemStats,
  type BusinessOption, type EngineRun, type HomepageItemRow, type SelectionRow,
} from '../lib/homepageAdmin';

/**
 * /admin/homepage — Homepage Intelligence (NIDE Phase 7).
 *
 * What is on the homepage now and why, everything the engine could show, and
 * the rules it follows. Every change goes through the homepage_* database
 * functions, which check the admin role, refuse ineligible slides and write the
 * audit log. Nothing here can put a slide live that the database would refuse.
 */

type Tab = 'now' | 'library' | 'editor' | 'rules';
const TABS: [Tab, string][] = [['now', 'On the homepage now'], ['library', 'Library'], ['editor', 'Add a slide'], ['rules', 'Rules']];

const card = 'rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900';
const btn = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700';
const primary = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-green-700 px-3 text-sm font-bold text-white hover:bg-green-800 disabled:opacity-50';
const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-white';
const label = 'block text-[12px] font-semibold text-gray-600 dark:text-gray-300';

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const ago = (iso: string | null) => {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

type Tone = 'green' | 'amber' | 'red' | 'gray' | 'blue';
function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  const t = {
    green: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
    blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
    gray: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
  }[tone];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${t}`}>{children}</span>;
}

const statusTone = (s: HomepageStatus): Tone =>
  s === 'approved' ? 'green' : s === 'pending' ? 'amber' : s === 'rejected' ? 'red' : s === 'paused' ? 'blue' : 'gray';
const STATUS_WORD: Record<HomepageStatus, string> = {
  approved: 'Approved', pending: 'Waiting for review', paused: 'Paused', rejected: 'Rejected', expired: 'Expired', archived: 'Archived',
};

function Thumb({ row }: { row: HomepageItemRow }) {
  const src = row.poster_url || (row.media_kind === 'image' ? row.media_url : null) || row.logo_url;
  return (
    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-md bg-[#010033]">
      {src && <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />}
      {(row.media_kind === 'video' || row.media_kind === 'embed') && (
        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] font-bold text-white">VIDEO</span>
      )}
    </div>
  );
}

/** A slide drawn by the same component the homepage uses. */
function Preview({ row }: { row: HomepageItemRow }) {
  const slide = toPreviewSlide(row);
  if (!slide) {
    return <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200">The homepage would not show this: a sponsored slide needs a sponsor label, and every slide needs a headline.</p>;
  }
  return (
    <div className="relative aspect-[16/8] w-full overflow-hidden rounded-xl text-white">
      <SlideView slide={slide} active mountMedia position={1} total={2} muted onVideoDuration={() => {}} onVideoEnded={() => {}} />
    </div>
  );
}

/* ── On the homepage now ───────────────────────────────────────────────── */

function NowTab({ selection, items, rules, runs, stats, onRefresh, refreshing }: {
  selection: SelectionRow | null; items: HomepageItemRow[]; rules: HomepageRules | null; runs: EngineRun[];
  stats: Map<string, ItemStats>;
  onRefresh: () => void; refreshing: boolean;
}) {
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [open, setOpen] = useState<string | null>(null);
  const schedule = rules ? describeSchedule(runs, rules.refresh_minutes, rules.auto_select) : null;
  const scheduleLine = schedule && (
    <p className={`text-sm ${schedule.bad ? 'font-semibold text-red-700 dark:text-red-300' : 'text-gray-600 dark:text-gray-400'}`}>{schedule.text}</p>
  );
  if (!selection || selection.item_ids.length === 0) {
    return (
      <div className={card}>
        <p className="text-sm text-gray-700 dark:text-gray-200">No playlist is built, so the homepage shows only the NowOpen hero.</p>
        <div className="mt-1">{scheduleLine}</div>
        <button className={`${primary} mt-3`} onClick={onRefresh} disabled={refreshing}><RefreshCw size={14} /> Build it now</button>
      </div>
    );
  }
  const families = Object.keys({ ...selection.mix_target, ...selection.mix_actual }) as HomepageFamily[];
  return (
    <div className="space-y-4">
      <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-sm text-gray-700 dark:text-gray-200">
          Built {ago(selection.created_at)} ({selection.built_by}), last checked {ago(selection.checked_at)}.
          {' '}Slide 1 is always the NowOpen hero; these follow it.
          {rules && !rules.auto_select && <strong className="ml-1 text-amber-700 dark:text-amber-300">Automatic selection is off: the playlist only changes when you press Rebuild now.</strong>}
        </p>
        <div className="w-full">{scheduleLine}</div>
        <button className={btn} onClick={onRefresh} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Rebuilding…' : 'Rebuild now'}</button>
      </div>

      <ol className="space-y-2">
        {selection.entries.map((e, n) => {
          const row = byId.get(e.item_id);
          return (
            <li key={e.item_id} className={card}>
              <div className="flex items-center gap-3">
                <span className="w-6 text-center font-coolvetica text-lg text-gray-500">{n + 2}</span>
                {row && <Thumb row={row} />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-gray-900 dark:text-white">{row?.headline ?? 'Removed item'}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400">
                    {FAMILY_LABEL[e.family]} · score {Math.round(e.score)} · {e.pinned ? `pinned to place ${e.pinned}` : e.why}
                    {row?.sponsored && ' · sponsored'} · {statsLine(stats.get(e.item_id))} (14 days)
                  </p>
                </div>
                {row && <button className={btn} onClick={() => setOpen(open === row.id ? null : row.id)}>{open === row.id ? 'Hide' : 'Preview'}</button>}
              </div>
              {row && open === row.id && <div className="mt-3"><Preview row={row} /></div>}
            </li>
          );
        })}
      </ol>

      <div className={card}>
        <h3 className="text-sm font-bold text-gray-900 dark:text-white">Mix: aimed for and got</h3>
        <p className="mt-0.5 text-xs text-gray-500">A family with nothing eligible gives its share to the others, so &quot;got&quot; can differ from the aim.</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {families.map((f) => (
            <div key={f} className="rounded-lg bg-gray-50 p-2 dark:bg-gray-800">
              <p className="text-[12px] font-semibold text-gray-600 dark:text-gray-300">{FAMILY_LABEL[f] ?? f}</p>
              <p className="text-sm text-gray-900 dark:text-white">{selection.mix_target[f] ?? 0} aimed · {selection.mix_actual[f] ?? 0} got</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Library ───────────────────────────────────────────────────────────── */

type Filter = 'all' | 'pending' | 'live' | 'blocked' | 'paused' | 'ended';
const FILTERS: [Filter, string][] = [['all', 'All'], ['pending', 'Waiting for review'], ['live', 'Approved'], ['blocked', 'Approved but blocked'], ['paused', 'Paused'], ['ended', 'Rejected, expired or archived']];

function matches(i: HomepageItemRow, f: Filter) {
  switch (f) {
    case 'pending': return i.status === 'pending';
    case 'live': return i.status === 'approved' && i.eligible;
    case 'blocked': return i.status === 'approved' && !i.eligible;
    case 'paused': return i.status === 'paused';
    case 'ended': return ['rejected', 'expired', 'archived'].includes(i.status);
    default: return true;
  }
}

function LibraryTab({ items, rules, stats, reload, onEdit }: {
  items: HomepageItemRow[]; rules: HomepageRules | null; stats: Map<string, ItemStats>; reload: () => void; onEdit: (row: HomepageItemRow) => void;
}) {
  const [filter, setFilter] = useState<Filter>(() => (items.some((i) => i.status === 'pending') ? 'pending' : 'all'));
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ id: string; text: string; bad: boolean } | null>(null);

  const shown = items.filter((i) => matches(i, filter) && (!q.trim() || i.headline.toLowerCase().includes(q.trim().toLowerCase())));

  const act = async (row: HomepageItemRow, action: HomepageAction) => {
    let note: string | undefined;
    if (action === 'reject') {
      const n = window.prompt('Why is this rejected? (kept in the audit log)');
      if (n === null) return;
      note = n;
    }
    setBusy(row.id); setMsg(null);
    const r = await setHomepageItemStatus(row.id, action, note);
    setBusy(null);
    setMsg({ id: row.id, text: r.ok ? `Now ${STATUS_WORD[r.data].toLowerCase()}. The homepage changes at the next rebuild.` : r.error, bad: !r.ok });
    if (r.ok) reload();
  };

  const pin = async (row: HomepageItemRow, value: string) => {
    setBusy(row.id); setMsg(null);
    const r = await pinHomepageItem(row.id, value ? Number(value) : null);
    setBusy(null);
    setMsg({ id: row.id, text: r.ok ? (value ? `Pinned to place ${Number(value) + 1} (after the NowOpen hero).` : 'Unpinned.') : r.error, bad: !r.ok });
    if (r.ok) reload();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, v]) => {
          const n = items.filter((i) => matches(i, k)).length;
          return (
            <button key={k} onClick={() => setFilter(k)}
              className={`min-h-[36px] rounded-full px-3 text-[13px] font-semibold ${filter === k ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200'}`}>
              {v} <span className="opacity-70">{n}</span>
            </button>
          );
        })}
        <input className={`${field} ml-auto max-w-xs`} placeholder="Search headlines" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search headlines" />
      </div>

      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">Nothing here.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {shown.map((row) => {
            const reason = !row.eligible && row.ineligible_reason ? (INELIGIBLE_REASONS[row.ineligible_reason] ?? row.ineligible_reason) : null;
            const parts = Object.entries(row.score_reasons ?? {}).filter(([, v]) => typeof v === 'number' && v !== 0) as [string, number][];
            return (
              <li key={row.id} className={card}>
                <div className="flex flex-wrap items-center gap-3">
                  <Thumb row={row} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-gray-900 dark:text-white">{row.headline}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400">
                      <Pill tone={statusTone(row.status)}>{STATUS_WORD[row.status]}</Pill>
                      {reason && row.status === 'approved' && <Pill tone="red">Blocked</Pill>}
                      {row.pinned_position && <Pill tone="blue">Pinned {row.pinned_position + 1}</Pill>}
                      {row.sponsored && <Pill tone="amber">{row.sponsor_label || 'Sponsored'}</Pill>}
                      <span>{FAMILY_LABEL[row.family]} · {TEMPLATE_LABEL[row.template]} · score {Math.round(row.score)} · in {row.times_selected} playlists · {statsLine(stats.get(row.id))} · {ORIGIN_LABEL[row.origin]}</span>
                    </div>
                    {reason && <p className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">{reason}</p>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {row.status === 'pending' && (
                      <>
                        <button className={primary} disabled={busy === row.id} onClick={() => act(row, 'approve')}><Check size={14} /> Approve</button>
                        <button className={btn} disabled={busy === row.id} onClick={() => act(row, 'reject')}><X size={14} /> Reject</button>
                      </>
                    )}
                    {row.status === 'approved' && <button className={btn} disabled={busy === row.id} onClick={() => act(row, 'pause')}><Pause size={14} /> Pause</button>}
                    {row.status === 'paused' && <button className={btn} disabled={busy === row.id} onClick={() => act(row, 'resume')}><Play size={14} /> Resume</button>}
                    <button className={btn} onClick={() => setOpen(open === row.id ? null : row.id)}>{open === row.id ? 'Close' : 'Details'}</button>
                  </div>
                </div>

                {msg?.id === row.id && <p className={`mt-2 text-sm ${msg.bad ? 'text-red-700 dark:text-red-300' : 'text-green-700 dark:text-green-300'}`}>{msg.text}</p>}

                {open === row.id && (
                  <div className="mt-3 grid gap-4 lg:grid-cols-[3fr_2fr]">
                    <Preview row={row} />
                    <div className="space-y-3 text-sm">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-gray-700 dark:text-gray-300">
                        <dt className="text-gray-500">Runs</dt><dd>{row.starts_at || row.ends_at ? `${when(row.starts_at)} → ${when(row.ends_at)}` : 'Always, until paused'}</dd>
                        <dt className="text-gray-500">Last shown</dt><dd>{ago(row.last_selected_at)}</dd>
                        <dt className="text-gray-500">Updated</dt><dd>{when(row.updated_at)}</dd>
                        {row.review_note && (<><dt className="text-gray-500">Note</dt><dd>{row.review_note}</dd></>)}
                      </dl>
                      {parts.length > 0 && (
                        <div>
                          <p className={label}>Why it scored {Math.round(row.score)}</p>
                          <ul className="mt-1 space-y-0.5 text-[13px] text-gray-700 dark:text-gray-300">
                            {parts.map(([k, v]) => <li key={k} className="flex justify-between gap-3"><span>{SCORE_PART_LABEL[k] ?? k}</span><span className="tabular-nums">{v > 0 ? '+' : ''}{Math.round(v * 10) / 10}</span></li>)}
                          </ul>
                          {typeof row.score_reasons?.engagement === 'string' && (
                            <p className="mt-1 text-xs text-gray-500">Engagement: {row.score_reasons.engagement}</p>
                          )}
                        </div>
                      )}
                      {row.status === 'approved' && (
                        <label className="block">
                          <span className={label}>Pin to a place (always shown there while it is eligible)</span>
                          <select className={`${field} mt-1`} value={row.pinned_position ?? ''} disabled={busy === row.id} onChange={(e) => pin(row, e.target.value)}>
                            <option value="">Not pinned: the engine decides</option>
                            {Array.from({ length: rules?.playlist_size ?? 8 }, (_, n) => n + 1).map((p) => <option key={p} value={p}>Place {p + 1} (after the hero{p > 1 ? ` and ${p - 1} more` : ''})</option>)}
                          </select>
                        </label>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {row.auto_managed
                          ? <p className="text-xs text-gray-500">The engine keeps this one in step with its source. Editing it here takes it over, so the engine stops updating it.</p>
                          : null}
                        <button className={btn} onClick={() => onEdit(row)}>Edit</button>
                        {row.status !== 'archived' && <button className={btn} disabled={busy === row.id} onClick={() => act(row, 'archive')}>Archive</button>}
                      </div>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ── Add or edit a slide ───────────────────────────────────────────────── */

interface Draft {
  id?: string;
  family: HomepageFamily; template: HomepageTemplate;
  headline: string; body: string;
  media_url: string; media_kind: HomepageMediaKind; media_provider: string | null; poster_url: string; logo_url: string;
  cta_label: string; cta_url: string; location: string; category: string;
  business: BusinessOption | null; business_id: string | null;
  sponsored: boolean; sponsor_label: string;
  starts_at: string; ends_at: string; priority: number; editorial_weight: number; aspect: string;
  /** What reading the link found (credit, title, size); saved in media_meta. */
  meta: Record<string, unknown>;
  source_url: string;
  /** Started from a brand's web page (Phase 4): saved as external_url, for review only. */
  from_brand: boolean;
  rights_ok: boolean;
}

const EMPTY_DRAFT: Draft = {
  family: 'editorial', template: 'image_banner', headline: '', body: '', media_url: '', media_kind: 'none', media_provider: null,
  poster_url: '', logo_url: '', cta_label: '', cta_url: '', location: '', category: '', business: null, business_id: null,
  sponsored: false, sponsor_label: '', starts_at: '', ends_at: '', priority: 0, editorial_weight: 0, aspect: '',
  meta: {}, source_url: '', from_brand: false, rights_ok: false,
};

const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function draftFromRow(row: HomepageItemRow): Draft {
  return {
    id: row.id, family: row.family, template: row.template, headline: row.headline, body: row.body ?? '',
    media_url: row.media_url ?? '', media_kind: row.media_kind, media_provider: row.media_provider, poster_url: row.poster_url ?? '',
    logo_url: row.logo_url ?? '', cta_label: row.cta_label ?? '', cta_url: row.cta_url ?? '', location: row.location ?? '',
    category: row.category ?? '', business: null, business_id: row.business_id, sponsored: row.sponsored,
    sponsor_label: row.sponsor_label ?? '', starts_at: toLocal(row.starts_at), ends_at: toLocal(row.ends_at),
    priority: row.priority, editorial_weight: row.editorial_weight,
    aspect: row.media_meta && typeof row.media_meta.aspect === 'string' ? row.media_meta.aspect : '',
    meta: row.media_meta ?? {},
    source_url: row.media_meta && typeof row.media_meta.source_url === 'string' ? row.media_meta.source_url : '',
    from_brand: row.origin === 'external_url',
    rights_ok: Boolean(row.media_meta?.rights_confirmed_at),
  };
}

/** The draft as a library row, so the preview uses exactly the visitor path. */
function draftAsRow(d: Draft): HomepageItemRow {
  return {
    id: d.id ?? 'draft', family: d.family, source_kind: 'manual', source_id: null, business_id: d.business_id,
    template: d.template, media_kind: d.media_url ? d.media_kind : 'none', media_url: d.media_url || null,
    poster_url: d.poster_url || null, media_provider: d.media_provider, media_meta: { ...d.meta, ...(d.aspect ? { aspect: d.aspect } : {}) },
    logo_url: d.logo_url || null, headline: d.headline || 'Your headline', body: d.body || null,
    cta_label: d.cta_label || null, cta_url: d.cta_url || null, category: d.category || null, location: d.location || null,
    sponsored: d.sponsored, sponsor_label: d.sponsor_label || null, origin: 'admin', status: 'pending', auto_managed: false,
    eligible: true, ineligible_reason: null, starts_at: null, ends_at: null, pinned_position: null, priority: d.priority,
    editorial_weight: d.editorial_weight, score: 0, score_reasons: {}, times_selected: 0, last_selected_at: null,
    review_note: null, created_at: '', updated_at: '',
  };
}

/** Same shapes the server names, for a captured frame. */
function aspectGuess(w: number, h: number): string {
  const r = w / h;
  const known: [string, number][] = [['16:9', 16 / 9], ['9:16', 9 / 16], ['1:1', 1], ['4:5', 0.8], ['4:3', 4 / 3], ['3:4', 0.75]];
  const best = known.reduce((a, b) => (Math.abs(r - b[1]) < Math.abs(r - a[1]) ? b : a));
  return Math.abs(r - best[1]) / best[1] < 0.04 ? best[0] : '';
}

function MediaField({ title, value, onLink, onUpload, hint, accept }: {
  title: string; value: string; onLink: (v: string) => void; onUpload: (f: File) => void; hint?: string; accept: string;
}) {
  return (
    <div>
      <span className={label}>{title}</span>
      <div className="mt-1 flex gap-2">
        <input className={field} value={value} placeholder="https://…" onChange={(e) => onLink(e.target.value)} aria-label={title} />
        <label className={`${btn} cursor-pointer`}>
          <Upload size={14} /> Upload
          <input type="file" accept={accept} className="sr-only"
            onChange={(e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ''; }} />
        </label>
      </div>
      {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

function EditorTab({ initial, onSaved, onCancel }: { initial: Draft; onSaved: (id: string) => void; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(initial);
  const [mediaNote, setMediaNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<BusinessOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setD(initial), [initial]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  const [reading, setReading] = useState(false);
  const [foundTitle, setFoundTitle] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const autoPoster = useRef<string | null>(null);

  const [brandUrl, setBrandUrl] = useState('');
  const [brand, setBrand] = useState<BrandAnswer | null>(null);
  const [brandErr, setBrandErr] = useState<string | null>(null);
  const [readingBrand, setReadingBrand] = useState(false);

  /** Fill the draft from what the brand's own page says. Every field stays editable. */
  const readBrand = async () => {
    const url = brandUrl.trim();
    if (!url || readingBrand) return;
    setReadingBrand(true); setBrandErr(null); setBrand(null);
    const r = await readBrandSite(url);
    setReadingBrand(false);
    if (!r.ok) { setBrandErr(r.reason); return; }
    setBrand(r);
    const f = brandDraftFields(r);
    setD((p) => ({
      ...p, ...f,
      family: p.family === 'editorial' ? 'business' : p.family,
      template: f.media_url ? (p.template === 'announcement' ? 'image_banner' : p.template) : p.template,
      poster_url: '', from_brand: true, rights_ok: false, sponsored: false, sponsor_label: '',
    }));
    setFoundTitle(null);
    setMediaNote(f.media_url ? { text: `Image from ${BRAND_SOURCE_LABEL[r.images[0].source]} on ${r.domain}.`, bad: false } : null);
  };

  const pickBrandImage = (url: string) => setD((p) => ({ ...p, media_url: url, media_kind: 'image', media_provider: 'external' }));

  /** Ask the server what the link really is: poster, title, credit, size. */
  const readLink = async () => {
    const url = d.media_url.trim();
    if (!url || reading) return;
    setReading(true); setErr(null);
    const a = await readMediaLink(url);
    setReading(false);
    if (!a.ok) { setD((p) => ({ ...p, media_kind: 'none' })); setMediaNote({ text: a.reason, bad: true }); return; }
    setD((p) => ({
      ...p, media_url: a.media_url, media_kind: a.media_kind, media_provider: a.media_provider,
      // A poster the admin chose stays; one we filled in from the link is replaced by the better one.
      poster_url: (!p.poster_url || p.poster_url === autoPoster.current ? a.poster_url : p.poster_url) || '',
      aspect: a.aspect ?? p.aspect,
      meta: metaFromIngest(a, url), source_url: url,
      template: a.media_kind !== 'image' && p.template === 'image_banner' ? 'cinematic_video' : p.template,
    }));
    setFoundTitle(a.title);
    const what = a.media_kind === 'embed' ? `Plays as a muted ${a.media_provider === 'youtube' ? 'YouTube' : 'Vimeo'} embed` : a.media_kind === 'video' ? 'A video file' : 'An image';
    const extra = [a.duration_s ? `${Math.round(a.duration_s)}s` : null, a.aspect, a.bytes ? `${(a.bytes / 1048576).toFixed(1)} MB` : null].filter(Boolean).join(' · ');
    setMediaNote({ text: [`${what}${extra ? ` (${extra})` : ''}.`, ...a.notes].join(' '), bad: false });
  };

  /** Make a poster from the video itself, then upload it like any poster. */
  const captureFrame = async () => {
    setCapturing(true); setErr(null);
    try {
      const { file, width, height } = await captureVideoFrame(d.media_url);
      const { url } = await uploadHomepageMedia(file);
      setD((p) => ({ ...p, poster_url: url, meta: { ...p.meta, width, height }, aspect: p.aspect || aspectGuess(width, height) }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setCapturing(false); }
  };

  const applyMediaLink = (url: string) => {
    setFoundTitle(null);
    setD((p) => ({ ...p, meta: {}, source_url: '' }));
    if (!url.trim()) { setD((p) => ({ ...p, media_url: '', media_kind: 'none', media_provider: null })); setMediaNote(null); return; }
    const g = guessMedia(url);
    if (!g.ok) { setD((p) => ({ ...p, media_url: url, media_kind: 'none' })); setMediaNote({ text: g.reason, bad: true }); return; }
    setD((p) => ({
      ...p, media_url: url.trim(), media_kind: g.media_kind, media_provider: g.media_provider,
      poster_url: p.poster_url || (autoPoster.current = g.poster_url) || '',
      template: g.media_kind === 'video' || g.media_kind === 'embed' ? (p.template === 'image_banner' ? 'cinematic_video' : p.template) : p.template,
    }));
    setMediaNote({ text: 'Press "Read link" to fetch its poster, title and size.', bad: false });
  };

  const upload = async (which: 'media' | 'poster' | 'logo', file: File) => {
    setUploading(which); setErr(null);
    try {
      const { url, kind } = await uploadHomepageMedia(file);
      if (which === 'media') {
        setD((p) => ({ ...p, media_url: url, media_kind: kind, media_provider: 'file', meta: {}, source_url: '', template: kind === 'video' && p.template === 'image_banner' ? 'cinematic_video' : p.template }));
        setMediaNote({ text: kind === 'video' ? 'Uploaded. Add a poster image so the slide is not blank while it loads.' : 'Uploaded.', bad: false });
      } else if (which === 'poster') set('poster_url', url);
      else set('logo_url', url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setUploading(null); }
  };

  useEffect(() => {
    if (term.trim().length < 2) { setFound([]); return; }
    let live = true;
    const t = window.setTimeout(() => {
      searchBusinesses(term).then((r) => { if (live) setFound(r); }).catch(() => { if (live) setFound([]); });
    }, 250);
    return () => { live = false; window.clearTimeout(t); };
  }, [term]);

  const linkBusiness = (b: BusinessOption) => {
    setD((p) => ({
      ...p, business: b, business_id: b.id,
      headline: p.headline || b.name, location: p.location || b.location || '', category: p.category || b.category || '',
      logo_url: p.logo_url || b.logo_url || '', cta_url: p.cta_url || `/business/${b.id}`, cta_label: p.cta_label || 'View business',
      family: p.family === 'editorial' ? 'business' : p.family,
    }));
    setTerm(''); setFound([]);
  };

  const save = async (approve: boolean) => {
    setErr(null);
    if (!d.headline.trim()) { setErr('Add a headline.'); return; }
    if (d.sponsored && !d.sponsor_label.trim()) { setErr('A sponsored slide needs a sponsor label, for example "Sponsored by Acme".'); return; }
    if (d.media_url && d.media_kind === 'none' && d.template !== 'announcement') { setErr('The media link was not recognised. Fix it or clear it.'); return; }
    if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at) { setErr('The end must be after the start.'); return; }
    if (d.from_brand && !d.rights_ok) { setErr('Confirm the brand has agreed to appear, and that its images may be used.'); return; }
    if (d.from_brand && approve) { setErr('A slide started from a website is saved for review first. Check it in the preview, then approve it from the library.'); return; }
    const input: HomepageItemInput = {
      ...(d.id ? { id: d.id } : {}),
      family: d.family, template: d.template, source_kind: d.business_id ? 'business' : d.from_brand ? 'external_url' : 'manual',
      ...(d.business_id ? { source_id: d.business_id } : {}),
      business_id: d.business_id, media_kind: d.media_url ? d.media_kind : 'none', media_url: d.media_url || null,
      poster_url: d.poster_url || null, media_provider: d.media_provider,
      media_meta: { ...d.meta, ...(d.aspect ? { aspect: d.aspect } : {}) },
      ...(d.source_url ? { source_url: d.source_url } : {}),
      logo_url: d.logo_url || null, headline: d.headline.trim(), body: d.body.trim() || null,
      cta_label: d.cta_label.trim() || null, cta_url: d.cta_url.trim() || null, location: d.location.trim() || null,
      category: d.category.trim() || null, sponsored: d.sponsored, sponsor_label: d.sponsored ? d.sponsor_label.trim() : null,
      origin: d.from_brand ? 'external_url' : 'admin',
      ...(d.from_brand ? { media_meta: { ...d.meta, ...(d.aspect ? { aspect: d.aspect } : {}), rights_confirmed_at: typeof d.meta.rights_confirmed_at === 'string' ? d.meta.rights_confirmed_at : new Date().toISOString() } } : {}),
      starts_at: d.starts_at ? new Date(d.starts_at).toISOString() : null,
      ends_at: d.ends_at ? new Date(d.ends_at).toISOString() : null,
      priority: d.priority, editorial_weight: d.editorial_weight,
    };
    setSaving(true);
    const r = await saveHomepageItem(input);
    if (!r.ok) { setSaving(false); setErr(r.error); return; }
    if (approve) {
      const a = await setHomepageItemStatus(r.data, 'approve');
      if (!a.ok) { setSaving(false); setErr(`Saved, but not approved: ${a.error}`); onSaved(r.data); return; }
    }
    setSaving(false);
    onSaved(r.data);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        {d.id && <p className="rounded-lg bg-blue-50 p-2 text-sm text-blue-900 dark:bg-blue-900/30 dark:text-blue-100">Editing an existing slide. Turning on &quot;sponsored&quot; sends it back for review.</p>}
        {!d.id && (
          <section className="rounded-xl border border-gray-200 p-3 dark:border-gray-700" aria-label="Start from a brand's website">
            <span className={label}>Start from a brand&apos;s website (optional)</span>
            <p className="mt-0.5 text-xs text-gray-500">Fills the slide with only what the brand&apos;s own page says about itself: its name, description, share image, logo and city. Nothing is written for it. Sites that ask automated readers to stay away are not read.</p>
            <div className="mt-2 flex gap-2">
              <input className={field} type="url" inputMode="url" placeholder="https://brand.com" value={brandUrl}
                onChange={(e) => setBrandUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void readBrand(); } }} />
              <button type="button" className={btn} onClick={readBrand} disabled={readingBrand || !brandUrl.trim()}>{readingBrand ? 'Reading…' : 'Read site'}</button>
            </div>
            {brandErr && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{brandErr}</p>}
            {brand && (
              <div className="mt-2 space-y-2 text-xs text-gray-600 dark:text-gray-300">
                <ul className="space-y-0.5">
                  {brand.name && <li>Name from {BRAND_SOURCE_LABEL[brand.name.source]}.</li>}
                  {brand.description && <li>Supporting line from {BRAND_SOURCE_LABEL[brand.description.source]}.</li>}
                  {brand.logo && <li>Logo from {BRAND_SOURCE_LABEL[brand.logo.source]}.</li>}
                  {brand.location && <li>City from {BRAND_SOURCE_LABEL[brand.location.source]}.</li>}
                  {brand.notes.map((n) => <li key={n} className="text-amber-700 dark:text-amber-300">{n}</li>)}
                  <li>These are the brand&apos;s own words. Check any claim, such as being &quot;#1&quot; or &quot;the best&quot;, before approving.</li>
                </ul>
                {brand.images.length > 1 && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Images the page offers">
                    {brand.images.map((im) => (
                      <button key={im.value} type="button" onClick={() => pickBrandImage(im.value)} aria-pressed={d.media_url === im.value}
                        className={`h-14 w-24 overflow-hidden rounded border-2 ${d.media_url === im.value ? 'border-gray-900 dark:border-white' : 'border-transparent'}`}>
                        <img src={im.value} alt="" className="h-full w-full object-cover" loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
                <label className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-100">
                  <input type="checkbox" className="mt-1" checked={d.rights_ok} onChange={(e) => { const on = e.target.checked; setD((p) => ({ ...p, rights_ok: on })); }} />
                  <span>The brand has agreed to appear on the NowOpen homepage, and its images may be used. (Saved for review; approve it from the library after checking the preview.)</span>
                </label>
              </div>
            )}
          </section>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label><span className={label}>Kind</span>
            <select className={`${field} mt-1`} value={d.family} onChange={(e) => set('family', e.target.value as HomepageFamily)}>
              {HOMEPAGE_FAMILIES.map((f) => <option key={f} value={f}>{FAMILY_LABEL[f]}</option>)}
            </select>
          </label>
          <label><span className={label}>Layout</span>
            <select className={`${field} mt-1`} value={d.template} onChange={(e) => set('template', e.target.value as HomepageTemplate)}>
              {HOMEPAGE_TEMPLATES.map((t) => <option key={t} value={t}>{TEMPLATE_LABEL[t]}</option>)}
            </select>
          </label>
        </div>

        <div>
          <span className={label}>Link a business (optional)</span>
          {d.business_id ? (
            <div className="mt-1 flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-800">
              <span className="truncate">{d.business?.name ?? 'Linked business'}{d.business?.claim_status && d.business.claim_status !== 'claimed' && ' · not claimed by its owner'}</span>
              <button className="text-sm font-semibold text-blue-700 dark:text-blue-300" onClick={() => setD((p) => ({ ...p, business: null, business_id: null }))}>Unlink</button>
            </div>
          ) : (
            <div className="relative mt-1">
              <input className={field} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Type a business name" aria-label="Search businesses" />
              {found.length > 0 && (
                <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
                  {found.map((b) => (
                    <li key={b.id}><button className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800" onClick={() => linkBusiness(b)}>
                      <span className="truncate">{b.name}</span><span className="shrink-0 text-xs text-gray-500">{b.location ?? ''}{b.claim_status === 'claimed' ? ' · claimed' : ''}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <label className="block"><span className={label}>Headline ({d.headline.length}/120)</span>
          <input className={`${field} mt-1`} maxLength={120} value={d.headline} onChange={(e) => set('headline', e.target.value)} />
        </label>
        <label className="block"><span className={label}>Supporting line ({d.body.length}/280)</span>
          <textarea className={`${field} mt-1`} rows={2} maxLength={280} value={d.body} onChange={(e) => set('body', e.target.value)} />
        </label>

        <MediaField title="Image or video" value={d.media_url} onLink={applyMediaLink} onUpload={(f) => upload('media', f)} accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
          hint={uploading === 'media' ? 'Uploading…' : 'A direct image or video link, a YouTube or Vimeo link, or upload (images up to 5 MB, videos up to 40 MB). Stock photos are refused.'} />
        {d.media_url && !d.media_url.includes('/storage/v1/object/public/') && (
          <div className="-mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={readLink} disabled={reading}>{reading ? 'Reading…' : 'Read link'}</button>
            {foundTitle && foundTitle !== d.headline && (
              <button type="button" className={btn} onClick={() => set('headline', foundTitle.slice(0, 120))}>Use its title: “{foundTitle.length > 40 ? `${foundTitle.slice(0, 40)}…` : foundTitle}”</button>
            )}
          </div>
        )}
        {mediaNote && <p className={`-mt-2 text-xs ${mediaNote.bad ? 'text-red-700 dark:text-red-300' : 'text-green-700 dark:text-green-300'}`}>{mediaNote.text}</p>}
        {creditLine(d.meta) && <p className="-mt-2 text-xs text-gray-600 dark:text-gray-400">Credit: {creditLine(d.meta)}. Kept with the slide so the maker is known.</p>}
        {(d.media_kind === 'video' || d.media_kind === 'embed') && (
          <MediaField title="Poster image (shown while the video loads)" value={d.poster_url} onLink={(v) => set('poster_url', v)} onUpload={(f) => upload('poster', f)} accept="image/jpeg,image/png,image/webp"
            hint={uploading === 'poster' ? 'Uploading…' : undefined} />
        )}
        {d.media_kind === 'video' && d.media_url && (
          <div className="-mt-2 flex items-center gap-2">
            <button type="button" className={btn} onClick={captureFrame} disabled={capturing}>{capturing ? 'Capturing…' : 'Capture a frame as the poster'}</button>
            <span className="text-xs text-gray-500">Takes the picture at about 1 second in.</span>
          </div>
        )}
        <MediaField title="Logo (optional)" value={d.logo_url} onLink={(v) => set('logo_url', v)} onUpload={(f) => upload('logo', f)} accept="image/jpeg,image/png,image/webp"
          hint={uploading === 'logo' ? 'Uploading…' : undefined} />

        <div className="grid grid-cols-2 gap-3">
          <label><span className={label}>Button text</span><input className={`${field} mt-1`} maxLength={40} value={d.cta_label} onChange={(e) => set('cta_label', e.target.value)} placeholder="View business" /></label>
          <label><span className={label}>Button link</span><input className={`${field} mt-1`} value={d.cta_url} onChange={(e) => set('cta_url', e.target.value)} placeholder="/discover or https://…" /></label>
          <label><span className={label}>Location</span><input className={`${field} mt-1`} value={d.location} onChange={(e) => set('location', e.target.value)} /></label>
          <label><span className={label}>Category</span><input className={`${field} mt-1`} value={d.category} onChange={(e) => set('category', e.target.value)} /></label>
          <label><span className={label}>Starts (optional)</span><input type="datetime-local" className={`${field} mt-1`} value={d.starts_at} onChange={(e) => set('starts_at', e.target.value)} /></label>
          <label><span className={label}>Ends (optional)</span><input type="datetime-local" className={`${field} mt-1`} value={d.ends_at} onChange={(e) => set('ends_at', e.target.value)} /></label>
          <label><span className={label}>Campaign priority (0–100)</span><input type="number" min={0} max={100} className={`${field} mt-1`} value={d.priority} onChange={(e) => set('priority', Math.max(0, Math.min(100, Number(e.target.value) || 0)))} /></label>
          <label><span className={label}>Editorial weight (−50 to 50)</span><input type="number" min={-50} max={50} className={`${field} mt-1`} value={d.editorial_weight} onChange={(e) => set('editorial_weight', Math.max(-50, Math.min(50, Number(e.target.value) || 0)))} /></label>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-900/20">
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
            <input type="checkbox" checked={d.sponsored} onChange={(e) => { const on = e.target.checked; setD((p) => ({ ...p, sponsored: on })); }} /> This is paid or sponsored
          </label>
          {d.sponsored && (
            <input className={`${field} mt-2`} maxLength={60} value={d.sponsor_label} onChange={(e) => set('sponsor_label', e.target.value)} placeholder='Label visitors see, e.g. "Sponsored by Acme"' aria-label="Sponsor label" />
          )}
          <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">Sponsored slides always carry their label, count against the sponsored cap, and still have to pass every eligibility rule.</p>
        </div>

        {err && <p className="text-sm font-semibold text-red-700 dark:text-red-300">{err}</p>}
        <div className="flex flex-wrap gap-2">
          {!d.from_brand && <button className={primary} disabled={saving || Boolean(uploading)} onClick={() => save(true)}><Check size={14} /> {saving ? 'Saving…' : 'Save and approve'}</button>}
          <button className={d.from_brand ? primary : btn} disabled={saving || Boolean(uploading)} onClick={() => save(false)}>{d.from_brand && saving ? 'Saving…' : 'Save for review'}</button>
          <button className={btn} disabled={saving} onClick={onCancel}>Cancel</button>
        </div>
        <p className="text-xs text-gray-500">Approved slides join the next rebuild. The database checks the rules again and refuses anything ineligible.</p>
      </div>

      <div className="lg:sticky lg:top-20 lg:self-start">
        <p className={label}>Preview</p>
        <div className="mt-1"><Preview row={draftAsRow(d)} /></div>
        <p className="mt-2 text-xs text-gray-500">Drawn by the homepage&apos;s own slide component. Text size follows the screen width, so on the homepage it may be a little larger.</p>
      </div>
    </div>
  );
}

/* ── Rules ─────────────────────────────────────────────────────────────── */

function RulesTab({ rules, onSaved }: { rules: HomepageRules; onSaved: (r: HomepageRules) => void }) {
  const [r, setR] = useState<HomepageRules>(rules);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => setR(rules), [rules]);
  const total = mixTotal(r.mix);

  const num = (k: keyof HomepageRules, v: string, min: number, max: number) =>
    setR((p) => ({ ...p, [k]: Math.max(min, Math.min(max, Number(v) || 0)) }));

  const save = async () => {
    setSaving(true); setMsg(null);
    const { weights: _weights, ...rest } = r;
    const res = await saveHomepageRules(rest);
    setSaving(false);
    if (res.ok) { onSaved(res.data); setMsg({ text: 'Saved. They apply from the next rebuild.', bad: false }); }
    else setMsg({ text: res.error, bad: true });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className={`${card} space-y-3`}>
        <label className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
          <input type="checkbox" checked={r.auto_select} onChange={(e) => setR((p) => ({ ...p, auto_select: e.target.checked }))} /> Choose and rotate slides automatically
        </label>
        <p className="-mt-2 text-xs text-gray-500">Off: the playlist stays as it is until someone presses Rebuild. Pinned and approved slides still follow the rules below.</p>
        {([
          ['playlist_size', 'Slides after the NowOpen hero', 1, 20],
          ['refresh_minutes', 'Rebuild every (minutes)', 5, 1440],
          ['min_score', 'Lowest score that can be shown', 0, 100],
          ['max_per_business', 'Most slides per business', 1, 5],
          ['max_per_category', 'Most slides per category', 1, 10],
        ] as [keyof HomepageRules, string, number, number][]).map(([k, t, min, max]) => (
          <label key={k} className="flex items-center justify-between gap-3 text-sm text-gray-800 dark:text-gray-200">
            <span>{t}</span>
            <input type="number" min={min} max={max} className={`${field} w-24`} value={r[k] as number} onChange={(e) => num(k, e.target.value, min, max)} />
          </label>
        ))}
        <label className="flex items-center justify-between gap-3 text-sm text-gray-800 dark:text-gray-200">
          <span>Most of the playlist that can be sponsored (%)</span>
          <input type="number" min={0} max={100} className={`${field} w-24`} value={Math.round(r.max_sponsored_share * 100)}
            onChange={(e) => setR((p) => ({ ...p, max_sponsored_share: Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100 }))} />
        </label>
        <p className="text-xs text-gray-500">The scheduler checks every 5 minutes and rebuilds once this many minutes have passed since the last check, so the real gap can be up to 5 minutes longer.</p>
      </div>

      <div className={`${card} space-y-2`}>
        <h3 className="text-sm font-bold text-gray-900 dark:text-white">Mix (must add up to 100)</h3>
        {HOMEPAGE_FAMILIES.map((f) => (
          <label key={f} className="flex items-center justify-between gap-3 text-sm text-gray-800 dark:text-gray-200">
            <span>{FAMILY_LABEL[f]}</span>
            <input type="number" min={0} max={100} className={`${field} w-24`} value={r.mix[f] ?? 0}
              onChange={(e) => setR((p) => ({ ...p, mix: { ...p.mix, [f]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } }))} />
          </label>
        ))}
        <p className={`text-sm font-semibold ${total === 100 ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>Total {total}{total !== 100 && ' — must be 100'}</p>
      </div>

      <div className="lg:col-span-2 flex items-center gap-3">
        <button className={primary} disabled={saving || total !== 100} onClick={save}>{saving ? 'Saving…' : 'Save rules'}</button>
        {msg && <p className={`text-sm ${msg.bad ? 'text-red-700 dark:text-red-300' : 'text-green-700 dark:text-green-300'}`}>{msg.text}</p>}
      </div>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────── */

export default function AdminHomepage() {
  const [tab, setTab] = useState<Tab>('now');
  const [items, setItems] = useState<HomepageItemRow[]>([]);
  const [selection, setSelection] = useState<SelectionRow | null>(null);
  const [rules, setRules] = useState<HomepageRules | null>(null);
  const [runs, setRuns] = useState<EngineRun[]>([]);
  const [stats, setStats] = useState<Map<string, ItemStats>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);

  useEffect(() => applySeo({ title: 'Homepage Intelligence — Admin', description: 'What the homepage shows and why.', path: '/admin/homepage', robots: 'noindex, nofollow' }), []);

  const reload = useCallback(() => {
    setErr(null);
    const say = (m: string) => (/permission denied|Admins only|Only admins/i.test(m) ? 'Homepage Intelligence is for NowOpen admins.' : m);
    Promise.all([loadHomepageItems(), loadCurrentSelection(), loadHomepageRules(), loadEngineRuns(), loadItemStats()])
      .then(([i, s, r, runRows, st]) => {
        setItems(i); setSelection(s); setRuns(runRows); setStats(st);
        if (r.ok) setRules(r.data); else setErr(say(r.error));
      })
      .catch((e) => setErr(say(e instanceof Error ? e.message : String(e))))
      .finally(() => setLoaded(true));
  }, []);
  useEffect(reload, [reload]);

  const refresh = async () => {
    setRefreshing(true); setRefreshMsg(null);
    const r = await refreshHomepageNow();
    setRefreshing(false);
    if (r.ok) {
      const d = r.data as Record<string, unknown>;
      const parts = [
        typeof d.discovered === 'number' ? `${d.discovered} found` : null,
        typeof d.expired === 'number' ? `${d.expired} expired` : null,
      ].filter(Boolean);
      setRefreshMsg({ text: `Rebuilt${parts.length ? ` (${parts.join(', ')})` : ''}.`, bad: false });
      reload();
    } else setRefreshMsg({ text: r.error, bad: true });
  };

  const c = useMemo(() => countLibrary(items), [items]);
  const openEditor = (row?: HomepageItemRow) => { setDraft(row ? draftFromRow(row) : { ...EMPTY_DRAFT }); setTab('editor'); };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"><ArrowLeft size={14} /> Back to Admin</Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-coolvetica text-3xl text-gray-900 dark:text-white">Homepage Intelligence</h1>
          <p className="mt-1 max-w-3xl text-sm text-gray-600 dark:text-gray-400">What the homepage hero shows after the NowOpen slide, and why. The engine picks from approved slides and claimed businesses; anything from outside starts waiting for review.</p>
        </div>
        <div className="flex gap-2">
          <button className={btn} onClick={reload}><RefreshCw size={14} /> Reload</button>
          <button className={primary} onClick={() => openEditor()}><Plus size={14} /> Add a slide</button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([
          ['On the homepage', selection?.item_ids.length ?? 0],
          ['Approved and eligible', c.live],
          ['Waiting for review', c.pending],
          ['Approved but blocked', c.blocked],
          ['Scheduled to start', c.scheduled],
          ['Ending within 7 days', c.endingSoon],
          ['Video slides', c.videos],
          ['Found by the engine', c.engine],
        ] as [string, number][]).map(([k, v]) => (
          <div key={k} className={card}>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{k}</p>
            <p className="mt-1 font-coolvetica text-2xl text-gray-900 dark:text-white">{!loaded ? '…' : err ? '—' : v}</p>
          </div>
        ))}
      </div>

      <div role="tablist" className="mt-6 flex flex-wrap gap-2">
        {TABS.map(([k, v]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => (k === 'editor' && tab !== 'editor' ? openEditor() : setTab(k))}
            className={`min-h-[40px] rounded-lg px-3 text-sm font-semibold ${tab === k ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200'}`}>
            {k === 'editor' && draft.id ? 'Edit slide' : v}{k === 'library' && c.pending > 0 ? ` (${c.pending} to review)` : ''}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {refreshMsg && <p className={`mb-3 text-sm ${refreshMsg.bad ? 'text-red-700 dark:text-red-300' : 'text-green-700 dark:text-green-300'}`}>{refreshMsg.text}</p>}
        {err && <p className="mb-3 text-sm text-red-700 dark:text-red-300">Could not load: {err}</p>}
        {!loaded ? <p className="text-sm text-gray-500">Loading…</p>
          : err ? null
          : tab === 'now' ? <NowTab selection={selection} items={items} rules={rules} runs={runs} stats={stats} onRefresh={refresh} refreshing={refreshing} />
            : tab === 'library' ? <LibraryTab items={items} rules={rules} stats={stats} reload={reload} onEdit={openEditor} />
              : tab === 'editor' ? <EditorTab initial={draft} onCancel={() => setTab('library')} onSaved={() => { reload(); setDraft(EMPTY_DRAFT); setTab('library'); }} />
                : rules ? <RulesTab rules={rules} onSaved={setRules} /> : null}
      </div>
    </div>
  );
}

