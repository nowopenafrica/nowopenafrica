import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, Search, Upload } from 'lucide-react';
import ImportDialog from './ImportDialog';
import BusinessContactSearch from './BusinessContactSearch';
import NewChatDialog from './NewChatDialog';
import { card, hint, input } from '../spotlight/ui';
import { describeError, fmtPhone, fmtWhen, listThreads, updateThread, type Consent, type Thread } from './api';
import { supabase } from '../../../lib/supabase';

function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v);
  // Neutralise spreadsheet formulas as well as quoting.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Everyone who has written to the official number, plus contacts imported or
 * started by an admin. Each import records what consent those people gave.
 */
export default function ContactsView({ onOpenThread }: { onOpenThread: (phone: string) => void }) {
  const [rows, setRows] = useState<Thread[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [consentFilter, setConsentFilter] = useState<'all' | Consent>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [source, setSource] = useState('');
  const [importing, setImporting] = useState(false);
  const [chatWith, setChatWith] = useState<{ waId: string; name: string; businessId: string } | null>(null);

  const load = async () => {
    const { data, error: e } = await listThreads();
    if (e) { setError(describeError(e)); return; }
    setError(null);
    setRows((data ?? []) as Thread[]);
  };
  useEffect(() => { void load(); }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => (consentFilter === 'all' || r.marketing_consent === consentFilter)
      && (!needle || [r.display_name, r.phone, r.businesses?.name, ...(r.tags ?? [])].some((v) => v?.toLowerCase().includes(needle))));
  }, [rows, q, consentFilter]);

  const setConsent = async (phone: string, consent: Consent) => {
    if (consent === 'opted_in' && !source.trim()) {
      toast.error('Say where the opt-in came from, e.g. "Asked for offers on WhatsApp, 22 Nov".');
      return;
    }
    const { error: e } = await updateThread(phone, {
      marketing_consent: consent,
      consent_at: consent === 'unknown' ? null : new Date().toISOString(),
      consent_source: consent === 'unknown' ? null : (source.trim() || 'admin'),
    });
    if (e) { toast.error(describeError(e)); return; }
    setEditing(null); setSource('');
    toast.success('Consent recorded.');
    await load();
  };

  const exportCsv = () => {
    const head = ['phone', 'name', 'business', 'status', 'tags', 'marketing_consent', 'consent_at', 'consent_source', 'last_inbound_at'];
    const lines = [head.join(','), ...shown.map((r) => [
      `+${r.phone}`, r.display_name, r.businesses?.name, r.status, (r.tags ?? []).join(' '),
      r.marketing_consent, r.consent_at, r.consent_source, r.last_inbound_at,
    ].map(csvCell).join(','))];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nowopen-whatsapp-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="space-y-4">
    {chatWith && <NewChatDialog initial={chatWith} onClose={() => setChatWith(null)} onStarted={(p) => { setChatWith(null); onOpenThread(p); }} />}
    <section className={card}>
      <h3 className="font-bold text-gray-900 dark:text-white">Find business contacts</h3>
      <p className={`${hint} mt-1 mb-3 max-w-3xl`}>
        Every NowOpen business, with the numbers and emails it publishes: from its listing, its Instagram profile and its own
        website. Businesses with a website or Instagram but no number are looked up automatically every 15 minutes. Nothing is
        sent until you choose to message someone.
      </p>
      <SweepStatus />
      <BusinessContactSearch onChat={setChatWith} />
    </section>
    <section className={card}>
      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={(tag) => { setImporting(false); if (tag) setQ(tag); void load(); }} />}
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className={`${input} pl-9`} placeholder="Search contacts" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search contacts" />
        </div>
        <select className={`${input} w-auto`} value={consentFilter} onChange={(e) => setConsentFilter(e.target.value as 'all' | Consent)} aria-label="Filter by consent">
          <option value="all">Any consent</option>
          <option value="opted_in">Opted in to marketing</option>
          <option value="unknown">Consent unknown</option>
          <option value="opted_out">Opted out</option>
        </select>
        <button type="button" onClick={() => setImporting(true)}
          className="min-h-[44px] px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold inline-flex items-center gap-2">
          <Upload className="w-4 h-4" /> Import CSV / contacts
        </button>
        <button type="button" onClick={exportCsv} disabled={!shown.length}
          className="min-h-[44px] px-4 rounded-lg border text-sm inline-flex items-center gap-2 disabled:opacity-50">
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </div>
      <p className={`${hint} mb-3`}>
        Writing in is not consent to marketing. Only "opted in" contacts may ever receive a campaign, and each opt-in needs a
        source. Anyone who sends STOP or UNSUBSCRIBE is opted out automatically, and no import can undo that.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!error && rows.length === 0 && <p className={`${hint} py-8 text-center`}>No contacts yet. People appear here when they message the number, or import them above.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-100 dark:border-gray-700">
              <th className="py-2 pr-3">Contact</th><th className="py-2 pr-3">Business</th><th className="py-2 pr-3">Last message</th>
              <th className="py-2 pr-3">Marketing consent</th><th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.phone} className="border-b border-gray-50 dark:border-gray-800 align-top">
                <td className="py-2 pr-3">
                  <div className="font-semibold text-gray-900 dark:text-white">{r.display_name || '—'}</div>
                  <div className={hint}>{fmtPhone(r.phone)}{r.tags.length ? ` · ${r.tags.map((t) => `#${t}`).join(' ')}` : ''}</div>
                </td>
                <td className="py-2 pr-3">{r.businesses?.name ?? <span className={hint}>not linked</span>}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{fmtWhen(r.last_inbound_at)}</td>
                <td className="py-2 pr-3">
                  <div>{r.marketing_consent === 'opted_in' ? 'Opted in' : r.marketing_consent === 'opted_out' ? 'Opted out' : 'Unknown'}</div>
                  {r.consent_source && <div className={hint}>{r.consent_source}{r.consent_at ? ` · ${fmtWhen(r.consent_at)}` : ''}</div>}
                  {editing === r.phone ? (
                    <div className="mt-2 space-y-2 max-w-xs">
                      <input className={input} placeholder="Where did this consent come from?" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Consent source" />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="min-h-[36px] px-3 rounded-lg bg-blue-600 text-white text-xs" onClick={() => void setConsent(r.phone, 'opted_in')}>Opted in</button>
                        <button type="button" className="min-h-[36px] px-3 rounded-lg border text-xs" onClick={() => void setConsent(r.phone, 'opted_out')}>Opted out</button>
                        <button type="button" className="min-h-[36px] px-3 rounded-lg border text-xs" onClick={() => void setConsent(r.phone, 'unknown')}>Clear</button>
                        <button type="button" className="min-h-[36px] px-3 text-xs" onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="mt-1 text-xs text-blue-600" onClick={() => { setEditing(r.phone); setSource(''); }}>Change</button>
                  )}
                </td>
                <td className="py-2 text-right">
                  <button type="button" className="min-h-[36px] px-3 rounded-lg border text-xs" onClick={() => onOpenThread(r.phone)}>Open chat</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
    </div>
  );
}

/** What the automatic finder has done so far, from its own log. */
function SweepStatus() {
  const [stats, setStats] = useState<{ checked: number; found: number; findings: number; last: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [all, found, findings, last] = await Promise.all([
        supabase.from('business_contact_sweeps').select('business_id', { count: 'exact', head: true }),
        supabase.from('business_contact_sweeps').select('business_id', { count: 'exact', head: true }).eq('outcome', 'found'),
        supabase.from('business_contact_findings').select('id', { count: 'exact', head: true }),
        supabase.from('business_contact_sweeps').select('last_run_at').order('last_run_at', { ascending: false }).limit(1),
      ]);
      if (!alive || all.error || found.error || findings.error || last.error) return;
      setStats({ checked: all.count ?? 0, found: found.count ?? 0, findings: findings.count ?? 0, last: last.data?.[0]?.last_run_at ?? null });
    })();
    return () => { alive = false; };
  }, []);
  if (!stats) return null;
  return (
    <p className={`${hint} mb-3`}>
      Automatic finder: {stats.checked} businesses looked up, {stats.found} with contacts, {stats.findings} contacts recorded
      {stats.last ? ` · last run ${fmtWhen(stats.last)}` : ' · first run pending'}.
    </p>
  );
}
