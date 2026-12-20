import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Gem, Loader2, X } from 'lucide-react';

import { useAuth } from '../../contexts/AuthContext';
import { formatNoc, nocValue } from '../../lib/credits/noc';
import { fetchTemplateTiers, useTemplateTiers } from '../../lib/create/tiers';
import { PREMIUM_ITEM } from '../../lib/create/premiumLibrary';
import { buyPremium, premiumState, quotePremium, type PremiumState } from '../../lib/create/premiumDownload';

/**
 * The question before a Premium design downloads (founder, 2026-12-20):
 * what it costs in NOC and naira, what you have, what you will have after.
 * Nothing is taken until "Pay and download" is pressed, and a design you
 * already bought says so and downloads at no cost.
 *
 *   const premium = usePremiumGate();
 *   <button onClick={() => premium.gate(key, name, download)}>Download</button>
 *   {premium.dialog}
 *
 * A null key (a free design) runs the download straight away.
 */

interface Pending { designKey: string; name: string; run: () => Promise<boolean | void> }

export function usePremiumGate() {
  const [pending, setPending] = useState<Pending | null>(null);
  const gate = useCallback((key: string | null, name: string, run: () => Promise<boolean | void>) => {
    if (!key) { void run(); return; }
    setPending({ designKey: key, name, run });
  }, []);
  const dialog = pending ? <PremiumDownloadDialog {...pending} onClose={() => setPending(null)} /> : null;
  return { gate, dialog };
}

function PremiumDownloadDialog({ designKey, name, run, onClose }: Pending & { onClose: () => void }) {
  const { user } = useAuth();
  const location = useLocation();
  const tiers = useTemplateTiers();
  const [state, setState] = useState<PremiumState | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const naira = (noc: number) => (tiers ? ` (${nocValue(noc, tiers.minorPerNoc, tiers.currency)})` : '');

  useEffect(() => {
    let live = true;
    if (!user) {
      /* Signed out, the public tier table still knows the price, and whether it is on. */
      void fetchTemplateTiers().then((t) => {
        if (!live) return;
        const item = t?.byItem.get(PREMIUM_ITEM);
        setState(item?.onSale && item.noc > 0 ? { kind: 'signed-out', cost: item.noc } : { kind: 'off' });
      });
      return () => { live = false; };
    }
    void quotePremium(designKey, true).then((q) => {
      if (!live) return;
      setState(q ? premiumState(q) : { kind: 'off' });
    });
    return () => { live = false; };
  }, [user, designKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const download = async (pay: boolean) => {
    setBusy(true); setProblem(null);
    if (pay) {
      const bought = await buyPremium(designKey);
      if (!bought.ok) {
        setBusy(false);
        setProblem(bought.message);
        return;
      }
    }
    try {
      await run();
      onClose();
    } catch {
      setProblem(pay
        ? 'Paid, but the file did not download. Press Download again: it costs nothing now.'
        : 'The file did not download. Try again.');
      setState((s) => (s && s.kind === 'can-buy' ? { kind: 'owned', cost: s.cost } : s));
    } finally {
      setBusy(false);
    }
  };

  const next = encodeURIComponent(`${location.pathname}${location.search}`);

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-4" role="presentation" onClick={() => !busy && onClose()}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="premium-dl-title"
        data-testid="premium-download-dialog"
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl dark:bg-gray-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
            <Gem size={12} aria-hidden /> Premium design
          </p>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            <X size={16} />
          </button>
        </div>
        <h2 id="premium-dl-title" className="mt-3 text-lg font-bold text-gray-900 dark:text-white">Download “{name}”</h2>

        <div className="mt-3 text-sm text-gray-700 dark:text-gray-300" aria-live="polite">
          {!state && <p className="flex items-center gap-2 text-gray-500"><Loader2 size={14} className="animate-spin" /> Checking the price…</p>}

          {state?.kind === 'off' && <p>Premium designs are free to download right now.</p>}

          {state?.kind === 'signed-out' && (
            <>
              <p>This design costs <strong>{formatNoc(state.cost)}{naira(state.cost)}</strong> to download. Sign in to pay with your NOC.</p>
              <Link to={`/login?next=${next}`} className="mt-4 flex min-h-[44px] items-center justify-center rounded-xl bg-gray-900 px-4 text-sm font-semibold text-white dark:bg-white dark:text-gray-900">
                Sign in to download
              </Link>
            </>
          )}

          {state?.kind === 'owned' && <p>You already own this design. Downloading it again costs nothing.</p>}

          {state?.kind === 'can-buy' && (
            <dl className="space-y-1.5 rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
              <div className="flex justify-between"><dt>Price</dt><dd className="font-semibold">{formatNoc(state.cost)}{naira(state.cost)}</dd></div>
              <div className="flex justify-between"><dt>You have</dt><dd>{formatNoc(state.available)}</dd></div>
              <div className="flex justify-between border-t border-gray-200 pt-1.5 dark:border-gray-700"><dt>After download</dt><dd>{formatNoc(state.after)}</dd></div>
            </dl>
          )}

          {state?.kind === 'short' && (
            <>
              <p>This design costs <strong>{formatNoc(state.cost)}{naira(state.cost)}</strong>. You have {formatNoc(state.available)}, so you need {formatNoc(state.shortfall)} more.</p>
              <Link to="/wallet" className="mt-4 flex min-h-[44px] items-center justify-center rounded-xl bg-gray-900 px-4 text-sm font-semibold text-white dark:bg-white dark:text-gray-900">
                Get NOC
              </Link>
            </>
          )}

          {(state?.kind === 'can-buy' || state?.kind === 'owned') && (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Pay once per design: every later download of it is free.</p>
          )}
        </div>

        {problem && <p role="alert" className="mt-3 text-sm text-rose-600">{problem}</p>}

        {(state?.kind === 'can-buy' || state?.kind === 'owned' || state?.kind === 'off') && (
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={onClose} disabled={busy}
              className="min-h-[44px] flex-1 rounded-xl border border-gray-300 text-sm font-semibold dark:border-gray-600">
              Cancel
            </button>
            <button type="button" onClick={() => void download(state.kind === 'can-buy')} disabled={busy}
              data-testid="premium-download-confirm"
              className="flex min-h-[44px] flex-[2] items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-bold text-amber-950 hover:bg-amber-400 disabled:opacity-60">
              {busy && <Loader2 size={14} className="animate-spin" />}
              {state.kind === 'can-buy' ? `Pay ${formatNoc(state.cost)} and download` : 'Download'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
