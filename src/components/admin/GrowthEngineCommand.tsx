import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, Plus, ExternalLink, AlertTriangle, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { localDateISO } from '../../lib/dates';
import {
  OPP_KINDS, OPP_KIND_LABEL, INSTRUMENTS, AVAILABILITIES, STAGES, STAGE_LABEL, VERDICTS, ACTION_KINDS,
  ACTION_KIND_LABEL, AUTONOMY_LABEL, CLOSED_STAGES,
  opportunityProblems, stageBlocker, actionNeedsApproval, growthKpis, nextBest, daysUntil, isStale, formatAmount,
  type Opportunity, type GrowthAction, type GrowthFact, type OppKind, type Stage, type ActionKind,
  type Availability, type Instrument, type Verdict,
} from '../../lib/growthEngine';

// NowOpen Global Growth Engine: the founder command centre (phase 1).
// Funding, investors, sponsors, partners, media and events in one pipeline; a founder approval
// queue nothing outward-facing can skip; and the verified facts every proposal draws from.
// Every number is a count or sum of rows. Estimates are labelled and never added to results.

type Tab = 'Briefing' | 'Pipeline' | 'Approvals' | 'Facts';

interface Briefing {
  date: string;
  progressed: { title: string; from: string; to: string }[];
  discovered: { id: string; kind: OppKind; title: string; organisation: string; availability: Availability }[];
  top: { id: string; title: string; organisation: string; fit_score: number | null; fit_reasoning: string; deadline: string | null; next_action: string } | null;
  awaiting_approval: { id: string; kind: ActionKind; title: string; opportunity: string | null; proposed_by: string }[];
  overdue_actions: number;
  facts_needed: number;
  relationship_work: { id: string; title: string; organisation: string; stage: Stage; introduction_path: string }[];
  deadlines: { id: string; title: string; organisation: string; deadline: string; stage: Stage }[];
  last_sweep: string | null;
}
interface LiveFacts { as_of: string; facts: { key: string; label: string; value: number }[] }

const card = 'rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800';
const input = 'rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm text-gray-900 dark:text-white';
const btn = 'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold';
const muted = 'text-sm text-gray-600 dark:text-gray-300';

function errText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

const AVAIL_TONE: Record<Availability, string> = {
  open: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  rolling: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  upcoming: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300',
  unverified: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  closed: 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
  discontinued: 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
};

function Pill({ children, tone }: { children: React.ReactNode; tone: string }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{children}</span>;
}

function money(byCurrency: Record<string, number>): string {
  const parts = Object.entries(byCurrency).map(([c, v]) => `${c} ${new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(v)}`);
  return parts.length ? parts.join(' · ') : 'none';
}

export default function GrowthEngineCommand() {
  const [tab, setTab] = useState<Tab>('Briefing');
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [actions, setActions] = useState<GrowthAction[]>([]);
  const [facts, setFacts] = useState<GrowthFact[]>([]);
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [live, setLive] = useState<LiveFacts | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [o, a, f, b, l] = await Promise.all([
      supabase.from('growth_opportunities').select('*').order('deadline', { ascending: true, nullsFirst: false }),
      supabase.from('growth_actions').select('*').order('created_at', { ascending: false }),
      supabase.from('growth_facts').select('*').order('sort'),
      supabase.rpc('growth_briefing'),
      supabase.rpc('growth_live_facts'),
    ]);
    const firstError = o.error ?? a.error ?? f.error ?? b.error ?? l.error;
    setLoadError(firstError ? errText(firstError) : null);
    setOpps((o.data ?? []) as Opportunity[]);
    setActions((a.data ?? []) as GrowthAction[]);
    setFacts((f.data ?? []) as GrowthFact[]);
    setBriefing((b.data ?? null) as Briefing | null);
    setLive((l.data ?? null) as LiveFacts | null);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const kpis = useMemo(() => growthKpis(opps, actions, facts), [opps, actions, facts]);
  const pending = actions.filter((a) => a.status === 'proposed' || a.status === 'deferred');

  return (
    <div className="space-y-4">
      <div className={`${card} p-5`}>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gray-500 dark:text-gray-400">NowOpen Africa · Global Growth Engine</p>
        <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">Funding, investors, sponsors, partners and press — in one pipeline.</p>
        <p className={`mt-1 ${muted}`}>
          The engine finds, prepares and tracks. You decide. Nothing is sent, submitted, published or paid without your approval here,
          and nothing is marked open without an official source and the date it was checked.
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist">
          {(['Briefing', 'Pipeline', 'Approvals', 'Facts'] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${tab === t
                ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200'}`}>
              {t}
              {t === 'Approvals' && kpis.awaitingApproval > 0 && <span className="ml-1 rounded-full bg-amber-500 px-1.5 text-[11px] text-white">{kpis.awaitingApproval}</span>}
              {t === 'Facts' && kpis.factsNeeded > 0 && <span className="ml-1 rounded-full bg-gray-400 px-1.5 text-[11px] text-white">{kpis.factsNeeded}</span>}
            </button>
          ))}
        </div>
      </div>

      {loading && <div className={`${card} p-6 flex items-center gap-2 ${muted}`}><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
      {!loading && loadError && (
        <div className={`${card} p-4 text-sm text-red-700 dark:text-red-300`}>
          Could not load the growth engine: {loadError}. If this says the relation does not exist, migration
          20261206040000_growth_opportunity_engine has not been applied yet.
        </div>
      )}
      {!loading && !loadError && tab === 'Briefing' && <BriefingTab b={briefing} live={live} kpis={kpis} opps={opps} />}
      {!loading && !loadError && tab === 'Pipeline' && <PipelineTab opps={opps} actions={actions} onChange={load} />}
      {!loading && !loadError && tab === 'Approvals' && <ApprovalsTab actions={pending} opps={opps} onChange={load} />}
      {!loading && !loadError && tab === 'Facts' && <FactsTab facts={facts} live={live} onChange={load} />}
    </div>
  );
}

// ── Briefing ─────────────────────────────────────────────────────────────────────────────────────
function BriefingTab({ b, live, kpis, opps }: { b: Briefing | null; live: LiveFacts | null; kpis: ReturnType<typeof growthKpis>; opps: Opportunity[] }) {
  const next = nextBest(opps).slice(0, 3);
  const tiles: [string, string | number, string?][] = [
    ['Opportunities tracked', kpis.total, `${kpis.active} active`],
    ['Verified open / upcoming', kpis.liveVerified, `${kpis.unverified} still unverified`],
    ['Waiting for you', kpis.awaitingApproval, 'actions needing approval'],
    ['Deadlines in 14 days', kpis.deadlinesIn14],
    ['Secured (actual)', money(kpis.securedByCurrency), `${kpis.won} won`],
    ['Pipeline estimate', money(kpis.estimatedByCurrency), 'our estimate, not a result'],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className={`${card} p-4`}>
            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</p>
            <p className="mt-1 text-xl font-bold text-gray-900 dark:text-white">{value}</p>
            {sub && <p className="text-xs text-gray-500 dark:text-gray-400">{sub}</p>}
          </div>
        ))}
      </div>

      <div className={`${card} p-5 space-y-4`}>
        <p className="font-bold text-gray-900 dark:text-white">Today's briefing {b?.date ? `· ${b.date}` : ''}</p>
        <Section q="1. What progressed yesterday?">
          {b?.progressed.length ? b.progressed.map((p, i) => <li key={i}>{p.title}: {STAGE_LABEL[p.from as Stage] ?? p.from} → {STAGE_LABEL[p.to as Stage] ?? p.to}</li>) : <li>Nothing moved stage in the last 24 hours.</li>}
        </Section>
        <Section q="2. What was discovered?">
          {b?.discovered.length ? b.discovered.map((d) => <li key={d.id}>{d.title} ({d.organisation}) · {OPP_KIND_LABEL[d.kind]} · {d.availability}</li>) : <li>No new opportunities in the last 24 hours.</li>}
        </Section>
        <Section q="3. Highest-value opportunity today">
          {b?.top ? <li><b>{b.top.title}</b> ({b.top.organisation}){b.top.fit_score != null ? ` · fit ${b.top.fit_score}` : ''}{b.top.deadline ? ` · closes ${b.top.deadline}` : ''}. {b.top.fit_reasoning}{b.top.next_action ? ` Next: ${b.top.next_action}` : ''}</li>
            : <li>No verified open opportunity yet. Add one with its official source, or verify one of the unverified ones.</li>}
        </Section>
        <Section q="4. Waiting for your approval">
          {b?.awaiting_approval.length ? b.awaiting_approval.map((a) => <li key={a.id}>{ACTION_KIND_LABEL[a.kind]}: {a.title}{a.opportunity ? ` (${a.opportunity})` : ''} · proposed by {a.proposed_by}</li>) : <li>Nothing is waiting.</li>}
        </Section>
        <Section q="5. What is blocked?">
          <li>{b?.overdue_actions ?? 0} overdue actions.</li>
          <li>{b?.facts_needed ?? 0} company facts still need your answer before applications can use them.</li>
        </Section>
        <Section q="6. Needs a human relationship">
          {b?.relationship_work.length ? b.relationship_work.map((r) => <li key={r.id}>{r.title} ({r.organisation}) · {STAGE_LABEL[r.stage]}{r.introduction_path ? ` · via ${r.introduction_path}` : ''}</li>) : <li>No introductions, meetings or negotiations open.</li>}
        </Section>
        <Section q="7. What to prioritise next">
          {next.length ? next.map((o) => <li key={o.id}>{o.title} ({o.organisation}){o.deadline ? ` · ${daysUntil(o.deadline)} days left` : ''}{o.next_action ? ` · ${o.next_action}` : ''}</li>) : <li>Nothing ranked yet.</li>}
          {b?.deadlines.map((d) => <li key={`d-${d.id}`}>Deadline: {d.title} closes {d.deadline} ({STAGE_LABEL[d.stage]})</li>)}
        </Section>
        <Section q="8. Measurable results">
          <li>Secured: {money(kpis.securedByCurrency)}. Estimates are not included.</li>
          {live?.facts.map((f) => <li key={f.key}>{f.label}: {f.value.toLocaleString()}</li>)}
        </Section>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Daily sweep (06:15 Lagos): closes passed deadlines, asks for re-checks of sources older than 30 days, and alerts
          deadlines inside 14 days. Last run: {b?.last_sweep ? new Date(b.last_sweep).toLocaleString() : 'not yet'}.
        </p>
      </div>
    </div>
  );
}

function Section({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-sm font-semibold text-gray-900 dark:text-white">{q}</p>
      <ul className={`mt-1 list-disc pl-5 ${muted} space-y-0.5`}>{children}</ul>
    </div>
  );
}

// ── Pipeline ─────────────────────────────────────────────────────────────────────────────────────
const EMPTY_FORM = {
  kind: 'funding' as OppKind, instrument: 'unknown' as Instrument, title: '', organisation: '', summary: '',
  official_url: '', apply_url: '', source_url: '', source_checked_at: '', benefit: '',
  deadline: '', opens_on: '', availability: 'unverified' as Availability, eligibility: '',
  eligibility_verdict: 'unknown' as Verdict, fit_score: '', fit_reasoning: '', next_action: '',
};

function PipelineTab({ opps, actions, onChange }: { opps: Opportunity[]; actions: GrowthAction[]; onChange: () => void }) {
  const [kind, setKind] = useState<OppKind | 'all'>('all');
  const [showClosed, setShowClosed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const rows = opps.filter((o) => (kind === 'all' || o.kind === kind) && (showClosed || !CLOSED_STAGES.includes(o.stage)));
  const draft: Partial<Opportunity> = {
    ...form, fit_score: form.fit_score === '' ? null : Number(form.fit_score),
    source_checked_at: form.source_checked_at || null, deadline: form.deadline || null, opens_on: form.opens_on || null,
  };
  const problems = opportunityProblems(draft);

  async function add() {
    if (problems.length) return;
    setSaving(true);
    const { error } = await supabase.from('growth_opportunities').insert({ ...draft, discovered_by: 'founder' });
    setSaving(false);
    if (error) { toast.error(errText(error)); return; }
    toast.success('Added');
    setForm(EMPTY_FORM); setAdding(false); onChange();
  }

  async function setStage(o: Opportunity, to: Stage) {
    const blocker = stageBlocker(to, actions.filter((a) => a.opportunity_id === o.id));
    if (blocker) { toast.error(blocker); return; }
    if (to === 'won' && !o.outcome_note.trim()) { toast.error('Record what was actually secured first (open the row).'); return; }
    const { error } = await supabase.from('growth_opportunities').update({ stage: to }).eq('id', o.id);
    if (error) toast.error(errText(error)); else onChange();
  }

  const f = (k: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((s) => ({ ...s, [k]: e.target.value }));

  return (
    <div className="space-y-3">
      <div className={`${card} p-3 flex flex-wrap items-center gap-2`}>
        <select className={input} value={kind} onChange={(e) => setKind(e.target.value as OppKind | 'all')} aria-label="Kind">
          <option value="all">All kinds</option>
          {OPP_KINDS.map((k) => <option key={k} value={k}>{OPP_KIND_LABEL[k]}</option>)}
        </select>
        <label className={`flex items-center gap-1 ${muted}`}><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show closed</label>
        <span className="flex-1" />
        <button className={`${btn} bg-gray-900 text-white dark:bg-white dark:text-gray-900`} onClick={() => setAdding((v) => !v)}><Plus className="h-4 w-4" /> Add opportunity</button>
      </div>

      {adding && (
        <div className={`${card} p-4 grid gap-2 md:grid-cols-2`}>
          <select className={input} value={form.kind} onChange={f('kind')} aria-label="Kind">{OPP_KINDS.map((k) => <option key={k} value={k}>{OPP_KIND_LABEL[k]}</option>)}</select>
          <select className={input} value={form.instrument} onChange={f('instrument')} aria-label="Instrument">{INSTRUMENTS.map((k) => <option key={k} value={k}>{k}</option>)}</select>
          <input className={input} placeholder="Programme or opportunity name" value={form.title} onChange={f('title')} />
          <input className={input} placeholder="Organisation" value={form.organisation} onChange={f('organisation')} />
          <input className={input} placeholder="Official page (https://…)" value={form.official_url} onChange={f('official_url')} />
          <input className={input} placeholder="Application link (https://…)" value={form.apply_url} onChange={f('apply_url')} />
          <input className={input} placeholder="Source you checked (https://…)" value={form.source_url} onChange={f('source_url')} />
          <label className={`flex items-center gap-2 ${muted}`}>Checked on <input type="date" className={input} value={form.source_checked_at} onChange={f('source_checked_at')} /></label>
          <select className={input} value={form.availability} onChange={f('availability')} aria-label="Availability">{AVAILABILITIES.map((k) => <option key={k} value={k}>{k}</option>)}</select>
          <input className={input} placeholder="Benefit (as the source states it)" value={form.benefit} onChange={f('benefit')} />
          <label className={`flex items-center gap-2 ${muted}`}>Opens <input type="date" className={input} value={form.opens_on} onChange={f('opens_on')} /></label>
          <label className={`flex items-center gap-2 ${muted}`}>Deadline <input type="date" className={input} value={form.deadline} onChange={f('deadline')} /></label>
          <textarea className={`${input} md:col-span-2`} rows={2} placeholder="Eligibility, in the source's words" value={form.eligibility} onChange={f('eligibility')} />
          <select className={input} value={form.eligibility_verdict} onChange={f('eligibility_verdict')} aria-label="Eligibility verdict">{VERDICTS.map((k) => <option key={k} value={k}>eligibility: {k}</option>)}</select>
          <input className={input} type="number" min={0} max={100} placeholder="Fit 0–100 (optional)" value={form.fit_score} onChange={f('fit_score')} />
          <textarea className={`${input} md:col-span-2`} rows={2} placeholder="Why it fits (required with a fit score)" value={form.fit_reasoning} onChange={f('fit_reasoning')} />
          <input className={`${input} md:col-span-2`} placeholder="Next action" value={form.next_action} onChange={f('next_action')} />
          {problems.length > 0 && <ul className="md:col-span-2 text-xs text-amber-700 dark:text-amber-300 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          <div className="md:col-span-2 flex gap-2">
            <button disabled={saving || problems.length > 0} onClick={add} className={`${btn} bg-emerald-600 text-white disabled:opacity-50`}>{saving ? 'Saving…' : 'Save'}</button>
            <button onClick={() => setAdding(false)} className={`${btn} bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200`}>Cancel</button>
          </div>
        </div>
      )}

      {rows.length === 0 && <div className={`${card} p-6 ${muted}`}>Nothing here yet. Add an opportunity with its official source.</div>}
      {rows.map((o) => {
        const stale = isStale(o);
        const days = o.deadline ? daysUntil(o.deadline) : null;
        return (
          <div key={o.id} className={`${card} p-4`}>
            <div className="flex flex-wrap items-start gap-2">
              <div className="flex-1 min-w-[220px]">
                <button className="text-left font-semibold text-gray-900 dark:text-white hover:underline" onClick={() => setOpen(open === o.id ? null : o.id)}>{o.title}</button>
                <p className="text-xs text-gray-500 dark:text-gray-400">{o.organisation} · {OPP_KIND_LABEL[o.kind]} · {o.instrument}{o.benefit ? ` · ${o.benefit}` : ''}{formatAmount(o) ? ` · ${formatAmount(o)}` : ''}</p>
              </div>
              <Pill tone={AVAIL_TONE[o.availability]}>{o.availability}</Pill>
              {stale && <Pill tone={AVAIL_TONE.unverified}>source older than 30 days</Pill>}
              {days != null && o.availability !== 'closed' && <Pill tone={days <= 14 ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}>{days < 0 ? 'deadline passed' : `${days} days left`}</Pill>}
              <select className={input} value={o.stage} onChange={(e) => void setStage(o, e.target.value as Stage)} aria-label="Stage">
                {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
              </select>
            </div>
            {open === o.id && <OppDetail o={o} actions={actions.filter((a) => a.opportunity_id === o.id)} onChange={onChange} />}
          </div>
        );
      })}
    </div>
  );
}

function OppDetail({ o, actions, onChange }: { o: Opportunity; actions: GrowthAction[]; onChange: () => void }) {
  const [kind, setKind] = useState<ActionKind>('prepare_document');
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState(o.outcome_note);
  const needs = actionNeedsApproval(kind, null);

  async function propose() {
    if (!title.trim()) return;
    const { error } = await supabase.from('growth_actions').insert({
      opportunity_id: o.id, kind, title: title.trim(), reason, proposed_by: 'founder', autonomy_level: needs ? 3 : 2,
    });
    if (error) toast.error(errText(error)); else { setTitle(''); setReason(''); toast.success(needs ? 'Added to Approvals' : 'Task added'); onChange(); }
  }
  async function saveOutcome() {
    const { error } = await supabase.from('growth_opportunities').update({ outcome_note: outcome }).eq('id', o.id);
    if (error) toast.error(errText(error)); else { toast.success('Saved'); onChange(); }
  }
  async function markVerified() {
    const { error } = await supabase.from('growth_opportunities').update({ source_checked_at: new Date().toISOString() }).eq('id', o.id);
    if (error) toast.error(errText(error)); else { toast.success('Marked as checked today'); onChange(); }
  }

  return (
    <div className="mt-3 space-y-3 border-t border-gray-100 dark:border-gray-700 pt-3 text-sm">
      <div className="grid gap-1 md:grid-cols-2 text-gray-700 dark:text-gray-300">
        {o.summary && <p className="md:col-span-2">{o.summary}</p>}
        {o.eligibility && <p className="md:col-span-2"><b>Eligibility:</b> {o.eligibility} <i>({o.eligibility_verdict})</i></p>}
        {o.fit_score != null && <p className="md:col-span-2"><b>Fit {o.fit_score}:</b> {o.fit_reasoning}</p>}
        {o.estimated_value != null && <p><b>Our estimate:</b> {o.currency} {o.estimated_value} — {o.estimate_basis}</p>}
        {o.opens_on && <p><b>Opens:</b> {o.opens_on}</p>}
        {o.deadline && <p><b>Deadline:</b> {o.deadline}</p>}
        {o.required_docs.length > 0 && <p className="md:col-span-2"><b>Documents:</b> {o.required_docs.join(', ')}</p>}
        {o.next_action && <p className="md:col-span-2"><b>Next:</b> {o.next_action}{o.next_action_due ? ` (by ${o.next_action_due})` : ''}</p>}
        <p className="md:col-span-2 flex flex-wrap gap-3">
          {o.official_url && <a className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 underline" href={o.official_url} target="_blank" rel="noreferrer">Official page <ExternalLink className="h-3 w-3" /></a>}
          {o.apply_url && <a className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 underline" href={o.apply_url} target="_blank" rel="noreferrer">Apply <ExternalLink className="h-3 w-3" /></a>}
          {o.source_url && <a className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 underline" href={o.source_url} target="_blank" rel="noreferrer">Source <ExternalLink className="h-3 w-3" /></a>}
          <span className="text-xs text-gray-500">Source checked: {o.source_checked_at ? o.source_checked_at.slice(0, 10) : 'never'}</span>
          {o.source_url && <button className="text-xs underline text-gray-600 dark:text-gray-300" onClick={markVerified}>I re-checked the source today</button>}
        </p>
      </div>

      <div>
        <p className="font-semibold text-gray-900 dark:text-white">Actions</p>
        {actions.length === 0 && <p className={muted}>None yet.</p>}
        <ul className="space-y-1">
          {actions.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 text-gray-700 dark:text-gray-300">
              <Pill tone="bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200">{a.status}</Pill>
              {ACTION_KIND_LABEL[a.kind]}: {a.title}
              {a.requires_approval && <span className="text-xs text-amber-700 dark:text-amber-300">needs approval</span>}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <select className={input} value={kind} onChange={(e) => setKind(e.target.value as ActionKind)} aria-label="Action kind">
            {ACTION_KINDS.map((k) => <option key={k} value={k}>{ACTION_KIND_LABEL[k]}</option>)}
          </select>
          <input className={`${input} flex-1 min-w-[200px]`} placeholder="What should happen" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className={`${input} flex-1 min-w-[200px]`} placeholder="Why" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className={`${btn} bg-gray-900 text-white dark:bg-white dark:text-gray-900`} onClick={propose}>{needs ? 'Propose for approval' : 'Add task'}</button>
        </div>
      </div>

      <div>
        <p className="font-semibold text-gray-900 dark:text-white">Outcome (actuals only)</p>
        <div className="mt-1 flex gap-2">
          <input className={`${input} flex-1`} placeholder="What was actually secured, e.g. 'USD 5,000 cloud credits, letter dated…'" value={outcome} onChange={(e) => setOutcome(e.target.value)} />
          <button className={`${btn} bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200`} onClick={saveOutcome}>Save</button>
        </div>
      </div>
    </div>
  );
}

// ── Approvals ────────────────────────────────────────────────────────────────────────────────────
function ApprovalsTab({ actions, opps, onChange }: { actions: GrowthAction[]; opps: Opportunity[]; onChange: () => void }) {
  const byId = new Map(opps.map((o) => [o.id, o]));
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(a: GrowthAction, status: 'approved' | 'rejected' | 'deferred' | 'done' | 'cancelled') {
    const patch: Record<string, unknown> = { status, decision_note: notes[a.id] ?? '' };
    if (status === 'deferred') {
      const d = new Date(); d.setDate(d.getDate() + 7);
      patch.deferred_until = localDateISO(d);
    }
    const { error } = await supabase.from('growth_actions').update(patch).eq('id', a.id);
    if (error) toast.error(errText(error)); else { toast.success(status === 'deferred' ? 'Deferred one week' : `Marked ${status}`); onChange(); }
  }

  const needs = actions.filter((a) => a.requires_approval);
  const tasks = actions.filter((a) => !a.requires_approval);

  const Row = ({ a }: { a: GrowthAction }) => {
    const o = a.opportunity_id ? byId.get(a.opportunity_id) : undefined;
    return (
      <div className={`${card} p-4 space-y-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200">{ACTION_KIND_LABEL[a.kind]}</Pill>
          <Pill tone="bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200">Level {a.autonomy_level} · {AUTONOMY_LABEL[a.autonomy_level]}</Pill>
          {a.status === 'deferred' && <Pill tone={AVAIL_TONE.upcoming}><Clock className="inline h-3 w-3" /> until {a.deferred_until}</Pill>}
          <span className="text-xs text-gray-500">proposed by {a.proposed_by}{a.due_on ? ` · due ${a.due_on}` : ''}</span>
        </div>
        <p className="font-semibold text-gray-900 dark:text-white">{a.title}</p>
        {o && <p className="text-xs text-gray-500">For: {o.title} ({o.organisation})</p>}
        <dl className={`grid gap-1 md:grid-cols-2 ${muted}`}>
          {a.description && <div className="md:col-span-2"><dt className="font-semibold inline">What: </dt><dd className="inline">{a.description}</dd></div>}
          {a.reason && <div><dt className="font-semibold inline">Why: </dt><dd className="inline">{a.reason}</dd></div>}
          {a.expected_benefit && <div><dt className="font-semibold inline">Benefit: </dt><dd className="inline">{a.expected_benefit}</dd></div>}
          {a.risks && <div><dt className="font-semibold inline">Risks: </dt><dd className="inline">{a.risks}</dd></div>}
          {a.cost_estimate != null && <div><dt className="font-semibold inline">Cost: </dt><dd className="inline">{a.cost_currency} {a.cost_estimate}</dd></div>}
          {a.evidence.length > 0 && <div className="md:col-span-2"><dt className="font-semibold inline">Evidence: </dt><dd className="inline">{a.evidence.map((e) => <a key={e} href={e} target="_blank" rel="noreferrer" className="mr-2 underline">{e}</a>)}</dd></div>}
        </dl>
        {Object.keys(a.payload ?? {}).length > 0 && (
          <pre className="max-h-48 overflow-auto rounded-lg bg-gray-50 dark:bg-gray-900 p-2 text-xs text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{JSON.stringify(a.payload, null, 2)}</pre>
        )}
        <input className={`${input} w-full`} placeholder="Note (optional)" value={notes[a.id] ?? ''} onChange={(e) => setNotes((s) => ({ ...s, [a.id]: e.target.value }))} />
        <div className="flex flex-wrap gap-2">
          {a.requires_approval ? (
            <>
              <button className={`${btn} bg-emerald-600 text-white`} onClick={() => decide(a, 'approved')}><CheckCircle2 className="h-4 w-4" /> Approve</button>
              <button className={`${btn} bg-red-600 text-white`} onClick={() => decide(a, 'rejected')}><XCircle className="h-4 w-4" /> Reject</button>
              <button className={`${btn} bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200`} onClick={() => decide(a, 'deferred')}>Defer a week</button>
            </>
          ) : (
            <>
              <button className={`${btn} bg-emerald-600 text-white`} onClick={() => decide(a, 'done')}>Done</button>
              <button className={`${btn} bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200`} onClick={() => decide(a, 'cancelled')}>Cancel</button>
            </>
          )}
        </div>
        {a.requires_approval && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Approving records your decision. It does not send anything: the send or submission is still done by you
            (or by an approved workflow), then marked done.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <p className="font-semibold text-gray-900 dark:text-white flex items-center gap-1"><AlertTriangle className="h-4 w-4 text-amber-500" /> Needs your decision ({needs.length})</p>
      {needs.length === 0 && <div className={`${card} p-4 ${muted}`}>Nothing is waiting for approval.</div>}
      {needs.map((a) => <Row key={a.id} a={a} />)}
      <p className="pt-2 font-semibold text-gray-900 dark:text-white">Open tasks ({tasks.length})</p>
      {tasks.length === 0 && <div className={`${card} p-4 ${muted}`}>No open tasks.</div>}
      {tasks.map((a) => <Row key={a.id} a={a} />)}
    </div>
  );
}

// ── Facts ────────────────────────────────────────────────────────────────────────────────────────
function FactsTab({ facts, live, onChange }: { facts: GrowthFact[]; live: LiveFacts | null; onChange: () => void }) {
  const [edit, setEdit] = useState<Record<string, { value: string; source: string }>>({});

  async function verify(f: GrowthFact) {
    const e = edit[f.id] ?? { value: f.value, source: f.source };
    if (!e.value.trim() || !e.source.trim()) { toast.error('A verified fact needs a value and where it comes from.'); return; }
    const { error } = await supabase.from('growth_facts')
      .update({ value: e.value.trim(), source: e.source.trim(), status: 'verified', verified_at: new Date().toISOString() })
      .eq('id', f.id);
    if (error) toast.error(errText(error)); else { toast.success('Verified'); onChange(); }
  }

  return (
    <div className="space-y-3">
      <div className={`${card} p-4`}>
        <p className="font-semibold text-gray-900 dark:text-white">Measured live{live ? ` · ${new Date(live.as_of).toLocaleString()}` : ''}</p>
        <ul className={`mt-1 list-disc pl-5 ${muted}`}>
          {live?.facts.map((f) => <li key={f.key}>{f.label}: <b>{f.value.toLocaleString()}</b></li>)}
        </ul>
      </div>
      <p className={muted}>
        Applications, proposals and pitches may only use facts verified here. Anything empty is flagged to you, never filled in.
        Changing a verified value sends it back for re-verification.
      </p>
      {facts.map((f) => {
        const e = edit[f.id] ?? { value: f.value, source: f.source };
        return (
          <div key={f.id} className={`${card} p-3 space-y-2`}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="flex-1 font-semibold text-gray-900 dark:text-white">{f.label}</p>
              <Pill tone="bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">{f.category}</Pill>
              {f.sensitive && <Pill tone={AVAIL_TONE.unverified}>sensitive</Pill>}
              <Pill tone={f.status === 'verified' ? AVAIL_TONE.open : AVAIL_TONE.unverified}>{f.status === 'verified' ? `verified ${f.verified_at?.slice(0, 10) ?? ''}` : 'needs your answer'}</Pill>
            </div>
            <textarea className={`${input} w-full`} rows={2} placeholder="Your answer" value={e.value}
              onChange={(ev) => setEdit((s) => ({ ...s, [f.id]: { ...e, value: ev.target.value } }))} />
            <div className="flex gap-2">
              <input className={`${input} flex-1`} placeholder="Source (e.g. CAC certificate, bank statement, founder)" value={e.source}
                onChange={(ev) => setEdit((s) => ({ ...s, [f.id]: { ...e, source: ev.target.value } }))} />
              <button className={`${btn} bg-emerald-600 text-white`} onClick={() => verify(f)}>Verify</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
