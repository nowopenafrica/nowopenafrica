/**
 * "WhatsApp payment alerts" in Payments & payout details (phase G). The
 * signed-in person turns alerts on or off for themselves only. Says plainly
 * when NowOpen has not switched WhatsApp sending on yet.
 */
import { useCallback, useEffect, useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import {
  WhatsAppAlertError, loadWhatsAppAlert, phoneProblem, showPhone, turnOffWhatsAppAlert, turnOnWhatsAppAlert,
  type WhatsAppAlertStatus,
} from '../../lib/pay/payWhatsApp';

const field = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white min-h-[44px]';
const btn = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';

export default function WhatsAppAlertsCard({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<WhatsAppAlertStatus | null>(null);
  const [hidden, setHidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadError(null);
    try {
      const s = await loadWhatsAppAlert(businessId);
      setStatus(s);
      setPhone(s.phone ? `+${s.phone}` : (s.suggested ?? ''));
    } catch (e) {
      if (e instanceof WhatsAppAlertError && e.forbidden) setHidden(true);   // not on the money team: nothing to show
      else setLoadError('Could not load your WhatsApp alert setting.');
    }
  }, [businessId]);

  useEffect(() => { void refresh(); }, [refresh]);

  if (hidden) return null;

  const turnOn = async () => {
    const p = phoneProblem(phone);
    if (p) { setProblem(p); return; }
    setBusy(true); setProblem(null);
    try {
      await turnOnWhatsAppAlert(businessId, phone);
      setEditing(false);
      await refresh();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true); setProblem(null);
    try { await turnOffWhatsAppAlert(businessId); await refresh(); }
    catch (e) { setProblem(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const showForm = status && (!status.on || editing || status.stopped);

  return (
    <section aria-labelledby="pay-wa-title" className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <BellRing size={18} className="text-emerald-600 shrink-0" aria-hidden="true" />
        <h3 id="pay-wa-title" className="text-sm font-bold text-gray-900 dark:text-white">WhatsApp payment alerts</h3>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Get a WhatsApp message when a customer says they have paid, so you can check your account. This is just for you;
        each team member turns it on for their own number. Email and in-app alerts carry on either way.
      </p>

      {loadError && <p role="alert" className="text-sm text-red-700">{loadError} <button className="underline font-semibold" onClick={refresh}>Try again</button></p>}
      {!status && !loadError && <Loader2 className="animate-spin text-gray-400" aria-label="Loading" />}

      {status && !status.switch && (
        <p role="status" className="rounded-lg bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-100">
          NowOpen hasn't started sending WhatsApp alerts yet. You can turn yours on now and they'll start when it does.
        </p>
      )}

      {status?.on && status.stopped && (
        <p role="status" className="rounded-lg bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-100">
          You replied STOP on WhatsApp, so alerts to {showPhone(status.phone)} are paused. Turn them on again below to restart them.
        </p>
      )}

      {status?.on && !status.stopped && !editing && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-800 dark:text-gray-100">
            On, to <span className="font-mono">{showPhone(status.phone)}</span>
          </p>
          <div className="flex gap-2">
            <button type="button" className={`${btn} border border-gray-300 dark:border-gray-600`} disabled={busy} onClick={() => setEditing(true)}>Change number</button>
            <button type="button" className={`${btn} border border-gray-300 dark:border-gray-600`} disabled={busy} onClick={turnOff}>Turn off</button>
          </div>
        </div>
      )}

      {showForm && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void turnOn(); }}>
          <label htmlFor="pay-wa-phone" className="block text-xs font-semibold text-gray-700 dark:text-gray-300">Your WhatsApp number</label>
          <input id="pay-wa-phone" className={field} inputMode="tel" autoComplete="tel" value={phone}
            onChange={(e) => setPhone(e.target.value)} placeholder="+234 803 000 0000"
            aria-invalid={problem ? true : undefined} aria-describedby={problem ? 'pay-wa-problem' : undefined} />
          {problem && <p id="pay-wa-problem" role="alert" className="text-xs text-red-700">{problem}</p>}
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Only payment alerts, never marketing. Reply STOP to any alert to turn them off.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`} disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
              {status?.on && !status.stopped ? 'Save number' : 'Turn on WhatsApp alerts'}
            </button>
            {editing && <button type="button" className={`${btn} border border-gray-300`} onClick={() => { setEditing(false); setProblem(null); }}>Cancel</button>}
          </div>
        </form>
      )}
    </section>
  );
}
