import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Building2, Smartphone, Pause, Play, XCircle, ExternalLink, Undo2, Plus } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { card, hint, input } from '../spotlight/ui';
import TemplatePicker, { type TemplateChoice } from './TemplatePicker';
import { paramWarnings } from '../../../../supabase/functions/_shared/whatsappBulk';
import CampaignsView from './CampaignsView';
import {
  createBroadcast, describeError, EXCLUDED_LABEL, fmtWhen, markRecipient, personalise, processBroadcast,
  setBroadcastState, startBroadcast, waMeLink, type Broadcast, type Counts, type Recipient,
} from './api';

export default function BroadcastsView() {
  const [rows, setRows] = useState<Broadcast[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('whatsapp_broadcasts').select('*').order('created_at', { ascending: false }).limit(100);
    if (e) { setError(describeError(e)); return; }
    setError(null);
    setRows((data ?? []) as Broadcast[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = rows.find((r) => r.id === openId) ?? null;

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white">Bulk messages</h3>
            <p className={`${hint} max-w-3xl`}>
              Send one message to a group of contacts, picked by tag. <b>Official number</b> sends an approved template from the
              Cloud API in throttled batches. <b>From my phone</b> gives you a personal WhatsApp link per contact to tap through
              and send yourself: free, no template, but it sends from the WhatsApp account on your phone.
            </p>
          </div>
          <button type="button" onClick={() => { setComposing(true); setOpenId(null); }}
            className="ml-auto min-h-[44px] px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold inline-flex items-center gap-2">
            <Plus className="w-4 h-4" /> New bulk message
          </button>
        </div>
      </section>

      {composing && <Composer onCancel={() => setComposing(false)} onCreated={(id) => { setComposing(false); setOpenId(id); void load(); }} />}
      {open && <Runner key={open.id} b={open} onChanged={load} />}

      {error && <p className="text-sm text-red-600">{error}</p>}
      {rows.length > 0 && (
        <section className={card}>
          <h4 className="font-semibold text-gray-900 dark:text-white mb-2">History</h4>
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => { setOpenId(r.id); setComposing(false); }} className="w-full text-left py-3 flex flex-wrap gap-2 items-center text-sm">
                  {r.mode === 'api' ? <Building2 className="w-4 h-4 text-blue-600" /> : <Smartphone className="w-4 h-4 text-green-600" />}
                  <span className="font-semibold text-gray-900 dark:text-white">{r.name}</span>
                  <span className={`text-[10px] font-bold uppercase ${r.status === 'done' ? 'text-green-600' : r.status === 'sending' ? 'text-blue-600' : r.status === 'cancelled' ? 'text-gray-400' : 'text-amber-600'}`}>{r.status}</span>
                  <span className={`${hint} ml-auto`}>{r.sent}/{r.total} sent{r.failed ? ` · ${r.failed} failed` : ''} · {fmtWhen(r.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className={card}>
        <summary className="font-semibold text-gray-900 dark:text-white cursor-pointer">Official number readiness (live checks)</summary>
        <div className="mt-3"><CampaignsView /></div>
      </details>
    </div>
  );
}

function Composer({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const [mode, setMode] = useState<'api' | 'phone'>('phone');
  const [name, setName] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<Array<[string, number]>>([]);
  const [onlyOptedIn, setOnlyOptedIn] = useState(false);
  const [choice, setChoice] = useState<TemplateChoice>({ template: null, params: [] });
  const [message, setMessage] = useState('Hi {name}, ');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabase.from('whatsapp_threads').select('tags').limit(1000).then(({ data, error }) => {
      if (error) return;
      const counts = new Map<string, number>();
      for (const r of data ?? []) for (const t of (r.tags as string[]) ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
      setAllTags([...counts.entries()].sort((a, b) => b[1] - a[1]));
    });
  }, []);

  const toggle = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  const create = async () => {
    if (mode === 'api' && choice.template) {
      const warns = paramWarnings(choice.template, choice.params);
      if (warns.length && !window.confirm(`${warns.map((w) => w.message).join('\n')}\n\nPrepare it anyway?`)) return;
    }
    setBusy(true);
    const r = await createBroadcast({
      name, mode, audience: { tags, onlyOptedIn },
      ...(mode === 'api'
        ? { template: choice.template?.name, language: choice.template?.language, params: choice.params }
        : { message }),
    });
    setBusy(false);
    if (r.error || !r.data) { toast.error(r.error ?? 'Could not prepare it.'); return; }
    onCreated(r.data.id);
  };

  return (
    <section className={`${card} space-y-4`}>
      <h4 className="font-semibold text-gray-900 dark:text-white">New bulk message</h4>
      <input className={input} placeholder="Name, e.g. Lagos restaurants: claim your listing" value={name} onChange={(e) => setName(e.target.value)} aria-label="Bulk message name" />

      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Send from">
        {([
          ['phone', Smartphone, 'From my phone', 'Works today. Tap through one link per contact; sends from the WhatsApp on your phone.'],
          ['api', Building2, 'Official number', 'Approved template, sent automatically. Needs a working payment method on the WhatsApp Business Account.'],
        ] as const).map(([m, Icon, label, d]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={`text-left rounded-lg border p-3 ${mode === m ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
            <div className="flex items-center gap-2 font-semibold text-sm text-gray-900 dark:text-white"><Icon className="w-4 h-4" /> {label}</div>
            <div className={hint}>{d}</div>
          </button>
        ))}
      </div>

      <div>
        <div className="text-sm font-semibold text-gray-900 dark:text-white mb-1">Who receives it</div>
        <p className={`${hint} mb-2`}>Pick tags (contacts with any of them). No tags means every contact. Opted-out contacts are always left out.</p>
        <div className="flex flex-wrap gap-2">
          {allTags.length === 0 && <span className={hint}>No tags yet. Import contacts with a tag first.</span>}
          {allTags.map(([t, n]) => (
            <button key={t} type="button" onClick={() => toggle(t)}
              className={`text-xs px-3 min-h-[32px] rounded-full border ${tags.includes(t) ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}>
              #{t} · {n}
            </button>
          ))}
        </div>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyOptedIn} onChange={(e) => setOnlyOptedIn(e.target.checked)} />
          Only people who opted in to marketing (tick this for any promotion)
        </label>
      </div>

      {mode === 'api'
        ? <TemplatePicker value={choice} onChange={setChoice} sampleName="Ada" />
        : (
          <div>
            <textarea className={`${input} min-h-[120px]`} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message" />
            <p className={hint}>{'{name}'} becomes each contact's name ("there" if unknown). Preview: {personalise(message, 'Ada').slice(0, 160)}</p>
          </div>
        )}

      <div className="flex gap-2">
        <button type="button" disabled={busy || !name.trim()} onClick={() => void create()}
          className="min-h-[44px] px-5 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Preparing…' : 'Prepare recipient list'}</button>
        <button type="button" onClick={onCancel} className="min-h-[44px] px-4 text-sm">Cancel</button>
      </div>
      <p className={hint}>Nothing is sent yet. The next step shows exactly who will receive it and asks you to confirm.</p>
    </section>
  );
}

async function loadRecipients(id: string): Promise<{ rows: Recipient[]; error: string | null }> {
  const rows: Recipient[] = [];
  for (let from = 0; from < 4000; from += 1000) {
    const { data, error } = await supabase.from('whatsapp_broadcast_recipients')
      .select('id, phone, display_name, status, error, sent_at').eq('broadcast_id', id).order('id').range(from, from + 999);
    if (error) return { rows, error: describeError(error) };
    rows.push(...((data ?? []) as Recipient[]));
    if (!data || data.length < 1000) break;
  }
  return { rows, error: null };
}

function Runner({ b, onChanged }: { b: Broadcast; onChanged: () => Promise<void> }) {
  const [recips, setRecips] = useState<Recipient[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [counts, setCounts] = useState<Counts | null>(null);
  const [running, setRunning] = useState(false);
  const [stopNote, setStopNote] = useState<string | null>(null);
  const stop = useRef(false);

  const refresh = useCallback(async () => {
    const r = await loadRecipients(b.id);
    setError(r.error);
    setRecips(r.rows);
  }, [b.id]);
  useEffect(() => { void refresh(); return () => { stop.current = true; }; }, [refresh]);

  const tally = counts ?? recips.reduce<Counts>((acc, r) => { acc[r.status] += 1; return acc; }, { queued: 0, sending: 0, sent: 0, failed: 0, skipped: 0 });

  const begin = async () => {
    const r = await startBroadcast(b.id, Number(confirm));
    if (r.error) { toast.error(r.error); return; }
    await onChanged();
    if (b.mode === 'api') void runApi();
  };

  // Batches run while this screen is open; closing it pauses progress, never duplicates it.
  const runApi = async () => {
    setRunning(true); stop.current = false; setStopNote(null);
    while (!stop.current) {
      const r = await processBroadcast(b.id);
      if (r.error || !r.data) { toast.error(r.error ?? 'Stopped.'); break; }
      setCounts(r.data.counts);
      if (r.data.stoppedBy) {
        setStopNote(`Paused automatically: Meta failed a delivery with code ${r.data.stoppedBy.failure_code}. ${r.data.stoppedBy.failure_advice ?? r.data.stoppedBy.failure_detail ?? ''}`);
      }
      if (r.data.status !== 'sending') break;
      await new Promise((res) => setTimeout(res, 1000));
    }
    setRunning(false);
    await refresh(); await onChanged();
  };

  const state = async (to: 'paused' | 'sending' | 'cancelled') => {
    if (to === 'cancelled' && !window.confirm('Cancel? Contacts not yet messaged will be skipped.')) return;
    stop.current = to !== 'sending';
    const r = await setBroadcastState(b.id, to);
    if (r.error) { toast.error(r.error); return; }
    await onChanged(); await refresh();
    if (to === 'sending' && b.mode === 'api') void runApi();
  };

  const mark = async (rec: Recipient, status: 'sent' | 'skipped' | 'queued') => {
    const r = await markRecipient(b.id, rec.id, status);
    if (r.error) { toast.error(r.error); return; }
    setRecips((cur) => cur.map((x) => (x.id === rec.id ? { ...x, status, sent_at: status === 'sent' ? new Date().toISOString() : null } : x)));
    setCounts(r.data?.counts ?? null);
    if (r.data?.status === 'done') await onChanged();
  };

  const openNext = async () => {
    const next = recips.find((r) => r.status === 'queued');
    if (!next || !b.message) return;
    window.open(waMeLink(next.phone, personalise(b.message, next.display_name)), '_blank', 'noopener');
    await mark(next, 'sent');
  };

  const excludedText = Object.entries(b.excluded ?? {}).map(([k, n]) => `${n} ${EXCLUDED_LABEL[k] ?? k}`).join(', ');

  return (
    <section className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center gap-2">
        {b.mode === 'api' ? <Building2 className="w-5 h-5 text-blue-600" /> : <Smartphone className="w-5 h-5 text-green-600" />}
        <h4 className="font-semibold text-gray-900 dark:text-white">{b.name}</h4>
        <span className="text-[10px] font-bold uppercase text-gray-500">{b.status}</span>
      </div>
      <p className="text-sm text-gray-700 dark:text-gray-200">
        <b>{b.total}</b> recipients{b.audience?.tags?.length ? ` tagged ${b.audience.tags.map((t) => `#${t}`).join(', ')}` : ' (all contacts)'}
        {excludedText && <span className={hint}> · left out: {excludedText}</span>}
      </p>
      <div className="rounded-lg bg-gray-50 dark:bg-gray-900/40 p-3 text-sm whitespace-pre-wrap">
        {b.mode === 'api' ? `Template ${b.template_name} (${b.template_language}, ${b.template_category})` : personalise(b.message ?? '', 'Ada')}
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <span>Sent <b>{tally.sent}</b></span><span>Waiting <b>{tally.queued + tally.sending}</b></span>
        <span>Failed <b>{tally.failed}</b></span><span>Skipped <b>{tally.skipped}</b></span>
      </div>
      <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
        <div className="h-full bg-green-600" style={{ width: `${b.total ? Math.round(((tally.sent + tally.failed + tally.skipped) / b.total) * 100) : 0}%` }} />
      </div>
      {stopNote && <p className="text-sm text-amber-700">{stopNote}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {b.status === 'draft' && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 p-3 space-y-2">
          <p className="text-sm text-amber-900 dark:text-amber-200">
            {b.mode === 'api'
              ? `This sends a template to ${b.total} people from the official number. While Meta reports code 131042 (no payment method), messages are accepted and then not delivered; it pauses itself at the first such failure.`
              : `You will tap through ${b.total} WhatsApp links, one per person, and press send in WhatsApp each time.`}
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            <input className={`${input} w-40`} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={`Type ${b.total}`} aria-label="Confirm recipient count" inputMode="numeric" />
            <button type="button" disabled={Number(confirm) !== b.total} onClick={() => void begin()}
              className="min-h-[44px] px-5 rounded-lg bg-green-600 text-white text-sm font-semibold disabled:opacity-50">
              {b.mode === 'api' ? `Send to ${b.total}` : `Start (${b.total})`}
            </button>
            <button type="button" onClick={() => void state('cancelled')} className="min-h-[44px] px-4 text-sm">Discard</button>
          </div>
        </div>
      )}

      {b.mode === 'api' && (b.status === 'sending' || b.status === 'paused') && (
        <div className="flex flex-wrap gap-2">
          {b.status === 'sending' && !running && <button type="button" onClick={() => void runApi()} className="min-h-[44px] px-4 rounded-lg bg-green-600 text-white text-sm inline-flex items-center gap-2"><Play className="w-4 h-4" /> Continue sending</button>}
          {b.status === 'sending' && <button type="button" onClick={() => void state('paused')} className="min-h-[44px] px-4 rounded-lg border text-sm inline-flex items-center gap-2"><Pause className="w-4 h-4" /> Pause</button>}
          {b.status === 'paused' && <button type="button" onClick={() => void state('sending')} className="min-h-[44px] px-4 rounded-lg bg-green-600 text-white text-sm inline-flex items-center gap-2"><Play className="w-4 h-4" /> Resume</button>}
          <button type="button" onClick={() => void state('cancelled')} className="min-h-[44px] px-4 rounded-lg border text-sm inline-flex items-center gap-2"><XCircle className="w-4 h-4" /> Cancel</button>
          {running && <span className={`${hint} self-center`}>Sending in batches of 10. Keep this screen open; closing it pauses progress without duplicating anything.</span>}
        </div>
      )}

      {b.mode === 'phone' && b.status === 'sending' && (
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" onClick={() => void openNext()} disabled={!recips.some((r) => r.status === 'queued')}
            className="min-h-[48px] px-5 rounded-lg bg-green-600 text-white font-semibold inline-flex items-center gap-2 disabled:opacity-50">
            <ExternalLink className="w-4 h-4" /> Open next in WhatsApp
          </button>
          <span className={hint}>Each tap opens WhatsApp with the message typed and marks that person sent. Undo below if you did not send.</span>
          <button type="button" onClick={() => void state('cancelled')} className="min-h-[44px] px-4 text-sm ml-auto">Stop</button>
        </div>
      )}

      <div className="max-h-80 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-700 text-sm">
        {recips.map((r) => (
          <div key={r.id} className="py-2 flex flex-wrap items-center gap-2">
            <span className="font-medium text-gray-900 dark:text-white">{r.display_name ?? '—'}</span>
            <span className={hint}>+{r.phone}</span>
            <span className={`text-[10px] font-bold uppercase ${r.status === 'sent' ? 'text-green-600' : r.status === 'failed' ? 'text-red-600' : r.status === 'skipped' ? 'text-gray-400' : 'text-amber-600'}`}>
              {b.mode === 'phone' && r.status === 'sent' ? 'marked sent' : r.status}
            </span>
            {r.error && <span className="text-xs text-red-600">{r.error}</span>}
            {b.mode === 'phone' && b.status === 'sending' && (
              <span className="ml-auto flex gap-1">
                {r.status === 'queued' && b.message && (
                  <a href={waMeLink(r.phone, personalise(b.message, r.display_name))} target="_blank" rel="noreferrer" onClick={() => void mark(r, 'sent')}
                    className="min-h-[36px] px-3 rounded-lg border text-xs inline-flex items-center gap-1"><ExternalLink className="w-3 h-3" /> Open</a>
                )}
                {r.status === 'queued' && <button type="button" onClick={() => void mark(r, 'skipped')} className="min-h-[36px] px-3 text-xs">Skip</button>}
                {r.status !== 'queued' && <button type="button" onClick={() => void mark(r, 'queued')} className="min-h-[36px] px-3 text-xs inline-flex items-center gap-1"><Undo2 className="w-3 h-3" /> Undo</button>}
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
