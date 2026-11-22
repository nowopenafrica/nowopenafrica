/**
 * Spotlight Studio → Autopilot.
 *
 * Two jobs work behind the scenes every 15 minutes and only fill review queues:
 *   Spotlight Autopilot — builds spotlights (claimed listings first, then
 *     unclaimed, then new Instagram businesses) into the queue below.
 *   Instagram Autopilot — finds new Instagram businesses (accounts that
 *     businesses tag, and posts tagging @nowopenafrica) and files them in the
 *     Review queue, once the Instagram source is authorised.
 *
 * The queue: filter by where the business came from, tick, approve in bulk,
 * and download the MP4s as one zip.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { Archive, Bot, CheckCircle2, Instagram, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import ConfirmDialog from '../../ConfirmDialog';
import {
  approveMany, archiveMany, listQueue, loadAutopilot, ORIGIN_LABEL, saveAutopilot,
  type AutopilotKey, type AutopilotRun, type AutopilotSettings, type Origin, type QueueRow,
} from '../../../lib/spotlight/autopilot';
import { heroOf, STATUS_LABEL } from '../../../lib/spotlight/types';
import { publicUrl } from '../../../lib/spotlight/store';
import BulkMp4 from './BulkMp4';
import ReelRenderPanel from './ReelRenderPanel';
import { btnQuiet, card, hint, input, label, STATUS_TONE } from './ui';

const ago = (iso: string | null) => {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

/** One line for a run, in plain words. */
function describe(r: { ok?: boolean | null; summary?: Record<string, unknown> } | null): string {
  if (!r) return 'No run yet.';
  const s = r.summary ?? {};
  if (r.ok === null && !Object.keys(s).length) return 'Running…';
  if (s.reason) return String(s.reason);
  if (s.skipped && typeof s.skipped === 'string') return `Waited: ${s.skipped}.`;
  const parts: string[] = [];
  if (typeof s.filed === 'number') parts.push(`${s.filed} filed`);
  if (typeof s.lookups === 'number') parts.push(`${s.lookups} checked`);
  if (Array.isArray(s.skipped) && s.skipped.length) parts.push(`${s.skipped.length} skipped`);
  if (typeof s.harvested === 'number' && s.harvested) parts.push(`${s.harvested} leads from tags`);
  if (typeof s.mentionsNoted === 'number' && s.mentionsNoted) parts.push(`${s.mentionsNoted} @mentions noted`);
  if (s.paused) parts.push(String(s.paused));
  if (s.deferred) parts.push(String(s.deferred));
  return parts.join(' · ') || 'Nothing to do.';
}

export default function AutopilotView({ onOpen }: { onOpen: (id: string) => void }) {
  const [settings, setSettings] = useState<AutopilotSettings[]>([]);
  const [runs, setRuns] = useState<AutopilotRun[]>([]);
  const [igSource, setIgSource] = useState<{ active: boolean; automated: string } | null>(null);
  const [leads, setLeads] = useState<Record<string, number>>({});
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const r = await loadAutopilot();
    setSettings(r.settings); setRuns(r.runs); setIgSource(r.igSource); setLeads(r.leads); setLoadErr(r.error);
  }, []);
  useEffect(() => { void refresh(); const t = setInterval(() => void refresh(), 60_000); return () => clearInterval(t); }, [refresh]);

  const change = async (key: AutopilotKey, patch: Partial<Pick<AutopilotSettings, 'enabled' | 'batch_size' | 'queue_cap'>>) => {
    setSettings((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
    const { error } = await saveAutopilot(key, patch);
    if (error) { toast.error(`Not saved: ${error.message}`); void refresh(); }
  };

  const sp = settings.find((s) => s.key === 'spotlight');
  const ig = settings.find((s) => s.key === 'instagram');
  const igAuthorised = !!igSource?.active && igSource.automated === 'permitted';
  const lastOf = (key: AutopilotKey) => runs.find((r) => r.key === key) ?? null;

  return (
    <div className="space-y-6">
      {loadErr && <p className="text-sm text-red-600">Could not load the Autopilot: {loadErr}</p>}
      <ReelRenderPanel />
      <div className="grid gap-4 lg:grid-cols-2">
        <JobCard
          icon={<Bot className="w-5 h-5" />} title="Spotlight Autopilot" s={sp} last={lastOf('spotlight')} onChange={(p) => void change('spotlight', p)}
          about="Every 15 minutes it builds the next few spotlights from what each business publishes about itself: claimed listings first, then unclaimed, then new Instagram businesses waiting in the Review queue. They land in the queue below; nothing is approved or sent."
        />
        <JobCard
          icon={<Instagram className="w-5 h-5" />} title="Instagram Autopilot" s={ig} last={lastOf('instagram')} onChange={(p) => void change('instagram', p)}
          about="Every 15 minutes it checks Instagram accounts that businesses tag in their own posts, and accounts tagging @nowopenafrica. Real Business accounts are filed in the Review queue for a person to publish."
          extra={(
            <>
              <p className={`${hint} mt-2`}>
                Leads: {leads.queued ?? 0} waiting · {leads.filed ?? 0} filed · {(leads.listed ?? 0) + (leads.already_filed ?? 0)} already known · {leads.not_business ?? 0} not business accounts
              </p>
              {!igAuthorised && (
                <p className="mt-2 text-xs rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-800 p-2 text-amber-900 dark:text-amber-100 flex gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Waiting for authorisation: the Instagram source (instagram_graph) is not switched on for automated use. Leads are still collected; nothing is looked up or filed until it is.
                </p>
              )}
            </>
          )}
        />
      </div>
      <Queue onOpen={onOpen} />
    </div>
  );
}

function JobCard({ icon, title, about, s, last, onChange, extra }: {
  icon: ReactNode; title: string; about: string; s: AutopilotSettings | undefined; last: AutopilotRun | null;
  onChange: (p: Partial<Pick<AutopilotSettings, 'enabled' | 'batch_size' | 'queue_cap'>>) => void; extra?: ReactNode;
}) {
  return (
    <section className={card}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 font-bold text-gray-900 dark:text-white">{icon} {title}</div>
        {s && (
          <label className="inline-flex items-center gap-2 text-sm font-semibold cursor-pointer">
            <input type="checkbox" className="w-5 h-5" checked={s.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
            {s.enabled ? 'On' : 'Off'}
          </label>
        )}
      </div>
      <p className={`${hint} mt-1`}>{about}</p>
      {s && (
        <div className="flex flex-wrap gap-3 mt-3">
          <label className="text-xs">
            <span className={label}>Per run</span>
            <select className={`${input} w-auto`} value={s.batch_size} onChange={(e) => onChange({ batch_size: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="text-xs">
            <span className={label}>Pause when waiting</span>
            <select className={`${input} w-auto`} value={s.queue_cap} onChange={(e) => onChange({ queue_cap: Number(e.target.value) })}>
              {[50, 100, 150, 200, 300, 500].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
      )}
      <p className="text-xs text-gray-600 dark:text-gray-300 mt-3">
        <span className="font-semibold">Last run {ago(last?.started_at ?? s?.last_run_at ?? null)}:</span> {describe(last)}
      </p>
      {extra}
    </section>
  );
}

function Queue({ onOpen }: { onOpen: (id: string) => void }) {
  const [origin, setOrigin] = useState<Origin | 'all'>('all');
  const [status, setStatus] = useState<'needs_review' | 'approved' | 'all'>('needs_review');
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [working, setWorking] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const load = useCallback(async (pg = 0) => {
    setLoading(true);
    const r = await listQueue({ origin, status, page: pg });
    setLoading(false);
    if (r.error) { setError(r.error.message); return; }
    setError(null);
    setRows((prev) => (pg === 0 ? r.rows : [...prev, ...r.rows]));
    setMore(r.rows.length === r.pageSize);
    setPage(pg);
    if (pg === 0) setPicked(new Set());
  }, [origin, status]);
  useEffect(() => { void load(0); }, [load]);

  const chosen = rows.filter((r) => picked.has(r.id));
  const toggle = (id: string) => setPicked((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const all = picked.size === rows.length && rows.length > 0;

  const approve = async () => {
    const todo = chosen.filter((r) => r.status === 'needs_review' || r.status === 'draft');
    if (!todo.length) { toast('Nothing selected needs approving.'); return; }
    setWorking(true);
    const r = await approveMany(todo);
    setWorking(false);
    if (r.failed.length) toast.error(`${r.approved} approved. Not approved (changed meanwhile, or refused): ${r.failed.join(', ')}`, { duration: 10000 });
    else toast.success(`${r.approved} approved.`);
    void load(0);
  };
  const archive = async () => {
    setConfirmArchive(false);
    setWorking(true);
    const { error: e } = await archiveMany(chosen.map((r) => r.id));
    setWorking(false);
    if (e) toast.error(`Not archived: ${e.message}`); else { toast.success(`${chosen.length} archived.`); void load(0); }
  };

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-gray-900 dark:text-white">Autopilot queue</h3>
        <button type="button" className={btnQuiet} onClick={() => void load(0)}><RefreshCw className="w-4 h-4" /> Refresh</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {(['all', 'claimed', 'unclaimed', 'online'] as const).map((o) => (
          <button key={o} type="button" onClick={() => setOrigin(o)}
            className={`px-3 min-h-[36px] rounded-full text-xs font-semibold border ${origin === o ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}>
            {o === 'all' ? 'All' : ORIGIN_LABEL[o]}
          </button>
        ))}
        <select className={`${input} w-auto ml-auto`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Queue status">
          <option value="needs_review">Waiting for review</option>
          <option value="approved">Approved</option>
          <option value="all">Everything</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-4 p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60">
        <label className="inline-flex items-center gap-2 text-sm font-semibold mr-2">
          <input type="checkbox" className="w-5 h-5" checked={all} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
          {picked.size ? `${picked.size} selected` : 'Select all'}
        </label>
        <button type="button" className={btnQuiet} disabled={!picked.size || working} onClick={() => void approve()}><CheckCircle2 className="w-4 h-4" /> Approve</button>
        <button type="button" className={btnQuiet} disabled={!picked.size || working} onClick={() => setConfirmArchive(true)}><Archive className="w-4 h-4" /> Archive</button>
        <div className="basis-full h-0" />
        <BulkMp4 rows={chosen} />
      </div>

      {error && <p className="text-sm text-red-600 mt-3">Could not load the queue: {error}</p>}
      {!loading && !error && rows.length === 0 && <p className={`${hint} py-10 text-center`}>Nothing here yet. The Autopilot adds spotlights every 15 minutes while it is on.</p>}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 mt-4">
        {rows.map((r) => {
          const hero = heroOf(r.media);
          const src = hero ? (hero.storagePath ? publicUrl(hero.storagePath) : hero.url ?? '') : '';
          const auto = (r.design as { autopilot?: { writer?: string; writerNote?: string | null } }).autopilot;
          return (
            <li key={r.id} className="flex gap-2 items-start rounded-xl border border-gray-200 dark:border-gray-700 p-3 bg-white dark:bg-gray-900">
              <input type="checkbox" className="w-5 h-5 mt-1 shrink-0" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.title}`} />
              <button type="button" onClick={() => onOpen(r.id)} className="flex gap-3 text-left min-w-0 flex-1">
                <div className="w-14 h-16 rounded-lg overflow-hidden bg-blue-50 dark:bg-gray-800 flex-none">
                  {src && <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-gray-900 dark:text-white truncate">{r.title}</div>
                  <div className={`${hint} truncate`}>{r.instagramHandle ? `@${r.instagramHandle}` : r.websiteUrl ?? ''}</div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                    {r.origin && <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200">{ORIGIN_LABEL[r.origin].split(' ')[0]}</span>}
                    {typeof r.quality.score === 'number' && <span className={hint}>Quality {r.quality.score}</span>}
                  </div>
                  {auto?.writer === 'rules' && <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">Plain copy: the AI writer was busy. Open to rewrite.</p>}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {loading && <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-blue-600" /></div>}
      {more && !loading && <div className="flex justify-center mt-4"><button type="button" className={btnQuiet} onClick={() => void load(page + 1)}>Load more</button></div>}
      <ConfirmDialog
        open={confirmArchive}
        title={`Archive ${chosen.length} spotlight${chosen.length === 1 ? '' : 's'}?`}
        message="They leave the queue and are kept under Archived; you can open and restore any of them later."
        confirmLabel="Archive"
        onConfirm={() => void archive()}
        onCancel={() => setConfirmArchive(false)}
      />
      <p className={`${hint} mt-4`}>
        MP4s are made in this browser when you download, one after another (about half a minute each), with each business’s own Instagram video and sound. Nothing is stored.
      </p>
    </section>
  );
}
