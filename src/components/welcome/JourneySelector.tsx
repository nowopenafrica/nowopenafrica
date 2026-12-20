import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';

import { JOURNEYS, journeyById, type IntentId } from '../../lib/journeys/config';
import { useJourney } from '../../hooks/useJourney';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { track } from '../../lib/telemetry';
import { startTour } from './tourEvents';
import JourneyPlan from './JourneyPlan';

/**
 * "What would you like to do on NowOpen?"
 *
 * One question, then a short plan of real destinations. Choosing is saved so
 * the homepage and the dashboard can pick up where the person left off. It is
 * a dialog, opened only by someone pressing "Get started", never on its own.
 */
export default function JourneySelector({ onClose }: { onClose: () => void }) {
  const { journey: state, update } = useJourney();
  const auth = useOptionalAuth();
  const [picked, setPicked] = useState<IntentId | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const chosen = journeyById(picked);

  useEffect(() => {
    track('journey_selector_opened');
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>('button, a')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [onClose]);

  const choose = (id: IntentId) => {
    setPicked(id);
    track('journey_selected', { journey: id, signedIn: Boolean(auth?.user) });
    update((s) => ({ ...s, intent: id, welcomeDone: true }));
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="journey-selector-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-gray-50 dark:bg-gray-900 shadow-2xl animate-fadeIn motion-reduce:animate-none"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/95 dark:bg-gray-900/95 backdrop-blur px-5 py-4">
          {chosen ? (
            <button
              type="button"
              onClick={() => setPicked(null)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-blue-600 min-h-[44px] -my-2"
            >
              <ArrowLeft size={16} /> All options
            </button>
          ) : (
            <h2 id="journey-selector-title" className="text-lg font-bold text-gray-900 dark:text-white">
              What would you like to do on NowOpen?
            </h2>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 -mr-2 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-800"
          >
            <X size={20} />
          </button>
        </header>

        {!chosen ? (
          <div className="p-4 sm:p-5">
            <ul className="grid gap-2 sm:grid-cols-2">
              {JOURNEYS.map((j) => (
                <li key={j.id}>
                  <button
                    type="button"
                    onClick={() => choose(j.id)}
                    aria-pressed={state.intent === j.id}
                    className={`w-full h-full text-left rounded-xl border px-4 py-3 min-h-[64px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      state.intent === j.id
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-blue-400'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-gray-900 dark:text-white">{j.label}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">{j.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
              You can change this any time from <Link to="/help" onClick={onClose} className="underline">Help</Link>.
              Nothing here signs you up.
            </p>
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-4">
            <div>
              <h2 id="journey-selector-title" className="text-lg font-bold text-gray-900 dark:text-white">{chosen.label}</h2>
              <p className="text-sm text-gray-600 dark:text-gray-300">Here is how it works. Start anywhere; we will remember where you are.</p>
            </div>
            <JourneyPlan journey={chosen} milestones={state.milestones} onNavigate={onClose} />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Link
                to={chosen.steps[0].to}
                onClick={() => { track('journey_step_opened', { journey: chosen.id, step: 1, from: 'start' }); onClose(); }}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 min-h-[44px] text-sm font-semibold text-white hover:bg-blue-700"
              >
                Start <ArrowRight size={16} />
              </Link>
              {!state.tourDone && (
                <button
                  type="button"
                  onClick={() => { onClose(); startTour(); }}
                  className="inline-flex items-center rounded-lg border border-gray-300 dark:border-gray-600 px-4 min-h-[44px] text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-white dark:hover:bg-gray-800"
                >
                  Show me around first
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
