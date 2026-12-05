import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Globe2, MapPin, ShieldCheck, Loader2, Plus, ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  TOUR_STATUSES, TOUR_STATUS_LABEL, TOUR_GATES, TOUR_GATE_LABEL, TOUR_PHASES, TOUR_PHASE_LABEL,
  VISIT_STATUSES, VISIT_KINDS, CONSENTS, OFFICIAL_SOURCE_GATES,
  gateState, statusBlockers, checkProblems, visitProblems, tourKpis, countriesByPhase, readiness,
  type TourCountry, type TourCheck, type TourCity, type TourVisit, type TourStatus, type TourGate,
  type TourPhase, type VisitStatus, type Consent, type GateState,
} from '../../lib/africaTour';

// NowOpen Africa: The Africa Tour command centre (milestone 1).
// Countries and their ten clearance gates, cities, and visits — all read from the tour_* tables.
// Every number is a count of rows. The database enforces the clearance and consent rules; this
// screen explains them before a save so a refusal is never a surprise.

type Tab = 'Overview' | 'Countries' | 'Cities & visits';

const GATE_TONE: Record<GateState, string> = {
  clear: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  stale: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  failed: 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  pending: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
  missing: 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
};

const card = 'rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800';
const input = 'rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm text-gray-900 dark:text-white';

function errText(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

export default function AfricaTourCommand() {
  const [tab, setTab] = useState<Tab>('Overview');
  const [countries, setCountries] = useState<TourCountry[]>([]);
  const [checks, setChecks] = useState<TourCheck[]>([]);
  const [cities, setCities] = useState<TourCity[]>([]);
  const [visits, setVisits] = useState<TourVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [c, k, ci, v] = await Promise.all([
      supabase.from('tour_countries').select('*').order('name'),
      supabase.from('tour_country_checks').select('*'),
      supabase.from('tour_cities').select('*').order('name'),
      supabase.from('tour_visits').select('*').order('created_at'),
    ]);
    const firstError = c.error ?? k.error ?? ci.error ?? v.error;
    setLoadError(firstError ? errText(firstError) : null);
    setCountries((c.data ?? []) as TourCountry[]);
    setChecks((k.data ?? []) as TourCheck[]);
    setCities((ci.data ?? []) as TourCity[]);
    setVisits((v.data ?? []) as TourVisit[]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const kpis = useMemo(() => tourKpis(countries, cities, visits), [countries, cities, visits]);

  return (
    <div className="space-y-4">
      <div className={`${card} p-5`}>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gray-500 dark:text-gray-400">NowOpen Africa · The Africa Tour</p>
        <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">54 nations. Countless stories. One open continent.</p>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
          Planning mode. Countries move along the checklist only when their clearance gates are recorded, dated and sourced.
        </p>
        <div className="mt-4 flex gap-2" role="tablist">
          {(['Overview', 'Countries', 'Cities & visits'] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${tab === t
                ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200'}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Loading the tour…</div>
      )}
      {!loading && loadError && (
        <div className={`${card} p-4 flex gap-3 text-sm text-amber-800 dark:text-amber-200`}>
          <AlertTriangle size={18} className="shrink-0" />
          <div>
            <p className="font-semibold">The tour tables could not be read.</p>
            <p className="mt-1">If the Africa Tour migration has not been applied yet, that is expected. Detail: {loadError}</p>
          </div>
        </div>
      )}

      {!loading && !loadError && tab === 'Overview' && (
        <Overview kpis={kpis} countries={countries} cities={cities} visits={visits} checks={checks} />
      )}
      {!loading && !loadError && tab === 'Countries' && (
        <Countries countries={countries} checks={checks} onChanged={load} />
      )}
      {!loading && !loadError && tab === 'Cities & visits' && (
        <CitiesVisits countries={countries} cities={cities} visits={visits} onChanged={load} />
      )}
    </div>
  );
}

// ── Overview ─────────────────────────────────────────────────────────────────────────────────

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className={`${card} p-4`}>
      <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
    </div>
  );
}

function Overview({ kpis, countries, cities, visits, checks }: {
  kpis: ReturnType<typeof tourKpis>; countries: TourCountry[]; cities: TourCity[]; visits: TourVisit[]; checks: TourCheck[];
}) {
  const pilot = cities.find((c) => c.is_pilot);
  const pilotVisits = pilot ? visits.filter((v) => v.city_id === pilot.id) : [];
  const pilotCountry = pilot ? countries.find((c) => c.id === pilot.country_id) : undefined;
  const pilotReady = pilotCountry ? readiness(checks.filter((k) => k.country_id === pilotCountry.id)) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Countries tracked" value={kpis.countries} />
        <Stat label="Countries researched" value={kpis.researched} hint="past Planned" />
        <Stat label="Production approved" value={kpis.cleared} hint="all ten gates clear" />
        <Stat label="Countries visited" value={kpis.visited} />
        <Stat label="Cities" value={kpis.cities} hint={`${kpis.citiesActive} active`} />
        <Stat label="Visits in the plan" value={kpis.visits} hint={`${kpis.visitsConfirmed} confirmed`} />
        <Stat label="Visits done" value={kpis.visitsDone} hint={`${kpis.published} published`} />
        <Stat label="Filming consent granted" value={kpis.consentGranted} />
      </div>

      {pilot && (
        <div className={`${card} p-4`}>
          <p className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
            <MapPin size={16} /> Pilot: {pilot.name}{pilotCountry ? `, ${pilotCountry.name}` : ''}
          </p>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
            {pilotVisits.length} visits in the plan, {pilotVisits.filter((v) => v.status === 'prospect').length} still uncontacted prospects.
            {pilotReady && ` Country gates clear: ${pilotReady.clear} of ${pilotReady.of}.`}
            {pilot.planned_start ? ` Planned from ${pilot.planned_start}.` : ' No dates set.'}
          </p>
        </div>
      )}

      <div className={`${card} p-4`}>
        <p className="mb-3 text-sm font-bold text-gray-900 dark:text-white">Regional phases</p>
        <div className="space-y-2">
          {countriesByPhase(countries).map(({ phase, countries: list }) => {
            const past = list.filter((c) => c.status !== 'planned' && c.status !== 'deferred').length;
            return (
              <div key={phase} className="flex items-center gap-3 text-sm">
                <span className="w-40 shrink-0 text-gray-700 dark:text-gray-200">{TOUR_PHASE_LABEL[phase]}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
                  <div className="h-full bg-amber-500" style={{ width: list.length ? `${(past / list.length) * 100}%` : '0%' }} />
                </div>
                <span className="w-20 text-right tabular-nums text-gray-500 dark:text-gray-400">{past} / {list.length}</span>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Bar = countries moved past Planned. Counts come straight from the rows.</p>
      </div>
    </div>
  );
}

// ── Countries ────────────────────────────────────────────────────────────────────────────────

function Countries({ countries, checks, onChanged }: { countries: TourCountry[]; checks: TourCheck[]; onChanged: () => void }) {
  const [phase, setPhase] = useState<TourPhase | 'all'>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const shown = countries.filter((c) =>
    (phase === 'all' || c.tour_phase === phase) && (!q || c.name.toLowerCase().includes(q.toLowerCase())));

  async function setStatus(c: TourCountry, to: TourStatus) {
    const blockers = statusBlockers(c.status, to, checks.filter((k) => k.country_id === c.id));
    if (blockers.length) {
      toast.error(`Record these gates first: ${blockers.map((g) => TOUR_GATE_LABEL[g]).join(', ')}`);
      return;
    }
    const { error } = await supabase.from('tour_countries').update({ status: to }).eq('id', c.id);
    if (error) { toast.error(errText(error)); return; }
    toast.success(`${c.name}: ${TOUR_STATUS_LABEL[to]}`);
    onChanged();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Phase" className={input} value={phase} onChange={(e) => setPhase(e.target.value as TourPhase | 'all')}>
          <option value="all">All phases</option>
          {TOUR_PHASES.map((p) => <option key={p} value={p}>{TOUR_PHASE_LABEL[p]}</option>)}
        </select>
        <input aria-label="Search countries" placeholder="Search countries" className={input} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="text-sm text-gray-500 dark:text-gray-400">{shown.length} of {countries.length}</span>
      </div>

      <div className={`${card} divide-y divide-gray-100 dark:divide-gray-700`}>
        {shown.length === 0 && <p className="p-4 text-sm text-gray-500">No countries match.</p>}
        {shown.map((c) => {
          const mine = checks.filter((k) => k.country_id === c.id);
          const r = readiness(mine);
          const isOpen = open === c.id;
          return (
            <div key={c.id}>
              <div className="flex flex-wrap items-center gap-3 p-3">
                <button onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  <span className="font-semibold text-gray-900 dark:text-white">{c.name}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{c.capital} · {TOUR_PHASE_LABEL[c.tour_phase]}</span>
                </button>
                <span className="flex items-center gap-1 text-xs tabular-nums text-gray-600 dark:text-gray-300">
                  <ShieldCheck size={14} /> {r.clear}/{r.of}{r.stale ? ` · ${r.stale} stale` : ''}{r.failed ? ` · ${r.failed} failed` : ''}
                </span>
                <select aria-label={`Status for ${c.name}`} className={input} value={c.status}
                  onChange={(e) => void setStatus(c, e.target.value as TourStatus)}>
                  {TOUR_STATUSES.map((s) => <option key={s} value={s}>{TOUR_STATUS_LABEL[s]}</option>)}
                </select>
              </div>
              {isOpen && <GatePanel country={c} checks={mine} onChanged={onChanged} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GatePanel({ country, checks, onChanged }: { country: TourCountry; checks: TourCheck[]; onChanged: () => void }) {
  const byGate = new Map(checks.map((k) => [k.gate, k]));
  return (
    <div className="space-y-2 bg-gray-50 p-3 dark:bg-gray-900/40">
      <p className="text-xs text-gray-600 dark:text-gray-300">
        Each gate is a dated record. A pass older than 90 days counts as stale and will not clear a status.
        Advisory, visa and health passes need an official link.
      </p>
      {TOUR_GATES.map((g) => <GateRow key={g} country={country} gate={g} existing={byGate.get(g)} onChanged={onChanged} />)}
    </div>
  );
}

function GateRow({ country, gate, existing, onChanged }: { country: TourCountry; gate: TourGate; existing?: TourCheck; onChanged: () => void }) {
  const [result, setResult] = useState<TourCheck['result']>(existing?.result ?? 'pending');
  const [summary, setSummary] = useState(existing?.summary ?? '');
  const [sourceUrl, setSourceUrl] = useState(existing?.source_url ?? '');
  const [checkedOn, setCheckedOn] = useState(existing?.checked_at?.slice(0, 10) ?? '');
  const [saving, setSaving] = useState(false);
  const state = gateState(existing);

  async function save() {
    const draft = { gate, result, summary, source_url: sourceUrl, checked_at: checkedOn ? new Date(`${checkedOn}T12:00:00Z`).toISOString() : null };
    const problems = checkProblems(draft);
    if (problems.length) { toast.error(problems.join(' ')); return; }
    setSaving(true);
    const { error } = await supabase.from('tour_country_checks')
      .upsert({ country_id: country.id, ...draft }, { onConflict: 'country_id,gate' });
    setSaving(false);
    if (error) { toast.error(errText(error)); return; }
    toast.success(`${country.name}: ${TOUR_GATE_LABEL[gate]} saved`);
    onChanged();
  }

  return (
    <div className="grid gap-2 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-800 md:grid-cols-[14rem_8rem_1fr_1fr_9rem_auto] md:items-center">
      <span className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${GATE_TONE[state]}`}>{state}</span>
        {TOUR_GATE_LABEL[gate]}
      </span>
      <select aria-label={`${TOUR_GATE_LABEL[gate]} result`} className={input} value={result} onChange={(e) => setResult(e.target.value as TourCheck['result'])}>
        <option value="pending">Pending</option>
        <option value="passed">Passed</option>
        <option value="failed">Failed</option>
        <option value="not_applicable">Not applicable</option>
      </select>
      <input aria-label={`${TOUR_GATE_LABEL[gate]} finding`} placeholder="What was checked, what it found" className={input} value={summary} onChange={(e) => setSummary(e.target.value)} />
      <input aria-label={`${TOUR_GATE_LABEL[gate]} source`} placeholder={OFFICIAL_SOURCE_GATES.includes(gate) ? 'Official source link (required to pass)' : 'Source link (optional)'}
        className={input} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
      <input aria-label={`${TOUR_GATE_LABEL[gate]} checked on`} type="date" className={input} value={checkedOn} onChange={(e) => setCheckedOn(e.target.value)} />
      <button onClick={() => void save()} disabled={saving}
        className="rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-gray-900">
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}

// ── Cities & visits ──────────────────────────────────────────────────────────────────────────

function CitiesVisits({ countries, cities, visits, onChanged }: {
  countries: TourCountry[]; cities: TourCity[]; visits: TourVisit[]; onChanged: () => void;
}) {
  const [cityId, setCityId] = useState<string>(() => cities.find((c) => c.is_pilot)?.id ?? cities[0]?.id ?? '');
  const [newCountry, setNewCountry] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newVisit, setNewVisit] = useState('');
  const [newKind, setNewKind] = useState<TourVisit['kind']>('business');

  const city = cities.find((c) => c.id === cityId);
  const countryName = (id: string) => countries.find((c) => c.id === id)?.name ?? '';
  const list = visits.filter((v) => v.city_id === cityId);

  async function addCity() {
    if (!newCountry || !newCity.trim()) { toast.error('Pick a country and name the city.'); return; }
    const { data, error } = await supabase.from('tour_cities').insert({ country_id: newCountry, name: newCity.trim() }).select('id').single();
    if (error) { toast.error(errText(error)); return; }
    setNewCity('');
    if (data?.id) setCityId(data.id as string);
    onChanged();
  }

  async function addVisit() {
    if (!cityId || !newVisit.trim()) { toast.error('Name the visit.'); return; }
    const { error } = await supabase.from('tour_visits').insert({ city_id: cityId, title: newVisit.trim(), kind: newKind });
    if (error) { toast.error(errText(error)); return; }
    setNewVisit('');
    onChanged();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="City" className={input} value={cityId} onChange={(e) => setCityId(e.target.value)}>
          {cities.length === 0 && <option value="">No cities yet</option>}
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}, {countryName(c.country_id)}{c.is_pilot ? ' (pilot)' : ''}</option>)}
        </select>
        <span className="mx-1 text-gray-300">|</span>
        <select aria-label="Country for new city" className={input} value={newCountry} onChange={(e) => setNewCountry(e.target.value)}>
          <option value="">Country…</option>
          {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input aria-label="New city name" placeholder="New city" className={input} value={newCity} onChange={(e) => setNewCity(e.target.value)} />
        <button onClick={() => void addCity()} className="flex items-center gap-1 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-800 dark:bg-gray-700 dark:text-gray-100">
          <Plus size={14} /> Add city
        </button>
      </div>

      {city && (
        <div className={`${card} p-4`}>
          <p className="flex items-center gap-2 font-bold text-gray-900 dark:text-white"><Globe2 size={16} /> {city.name}, {countryName(city.country_id)}</p>
          {city.notes && <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{city.notes}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <input aria-label="New visit" placeholder="Business, landmark or institution" className={`${input} min-w-[16rem] flex-1`} value={newVisit} onChange={(e) => setNewVisit(e.target.value)} />
            <select aria-label="Visit kind" className={input} value={newKind} onChange={(e) => setNewKind(e.target.value as TourVisit['kind'])}>
              {VISIT_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <button onClick={() => void addVisit()} className="flex items-center gap-1 rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-semibold text-white dark:bg-white dark:text-gray-900">
              <Plus size={14} /> Add visit
            </button>
          </div>
        </div>
      )}

      <div className={`${card} divide-y divide-gray-100 dark:divide-gray-700`}>
        {city && list.length === 0 && <p className="p-4 text-sm text-gray-500">No visits in {city.name} yet.</p>}
        {list.map((v) => <VisitRow key={v.id} visit={v} onChanged={onChanged} />)}
      </div>
    </div>
  );
}

function VisitRow({ visit, onChanged }: { visit: TourVisit; onChanged: () => void }) {
  async function patch(change: Partial<TourVisit>) {
    const next = { ...visit, ...change };
    // Granting consent records the moment; the database refuses a grant without one.
    if ((change.filming_consent === 'granted' || change.listing_consent === 'granted') && !next.consent_recorded_at) {
      next.consent_recorded_at = new Date().toISOString();
      change = { ...change, consent_recorded_at: next.consent_recorded_at };
    }
    const problems = visitProblems(next);
    if (problems.length) { toast.error(problems.join(' ')); return; }
    const { error } = await supabase.from('tour_visits').update(change).eq('id', visit.id);
    if (error) { toast.error(errText(error)); return; }
    onChanged();
  }

  return (
    <div className="flex flex-wrap items-center gap-2 p-3">
      <div className="min-w-[14rem] flex-1">
        <p className="font-semibold text-gray-900 dark:text-white">{visit.title}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {visit.kind}{visit.area ? ` · ${visit.area}` : ''}{visit.business_id ? ' · listed on NowOpen' : ''}
        </p>
        {visit.notes && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{visit.notes}</p>}
      </div>
      <select aria-label={`Status for ${visit.title}`} className={input} value={visit.status}
        onChange={(e) => void patch({ status: e.target.value as VisitStatus })}>
        {VISIT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <input aria-label={`Date for ${visit.title}`} type="date" className={input} value={visit.scheduled_at?.slice(0, 10) ?? ''}
        onChange={(e) => void patch({ scheduled_at: e.target.value ? new Date(`${e.target.value}T09:00:00Z`).toISOString() : null })} />
      <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
        Filming
        <select aria-label={`Filming consent for ${visit.title}`} className={input} value={visit.filming_consent}
          onChange={(e) => void patch({ filming_consent: e.target.value as Consent })}>
          {CONSENTS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
        Listing
        <select aria-label={`Listing consent for ${visit.title}`} className={input} value={visit.listing_consent}
          onChange={(e) => void patch({ listing_consent: e.target.value as Consent })}>
          {CONSENTS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
    </div>
  );
}
