import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';

import { TOUR } from '../../lib/journeys/config';
import { useJourney } from '../../hooks/useJourney';
import { track } from '../../lib/telemetry';

/** The first element with this data-tour value that is actually on screen. */
function visibleTarget(name: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
  for (const el of Array.from(all)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden') return el;
  }
  return null;
}

interface Placement { rect: DOMRect | null; viaMenu: boolean }

/**
 * Four stops over the real header: Discover, Advertise, Create, your account.
 *
 * Non-blocking by design: there is no full-screen scrim, only a ring around
 * the element and a card beside it, so everything on the page stays usable.
 * When the header item is folded into the phone menu, the ring goes on the
 * menu button and the card offers "Go there" instead.
 */
export default function GuidedTour({ onEnd }: { onEnd: () => void }) {
  const { update } = useJourney();
  const [index, setIndex] = useState(0);
  const [place, setPlace] = useState<Placement>({ rect: null, viaMenu: false });
  const cardRef = useRef<HTMLDivElement>(null);
  const stop = TOUR[index];
  const last = index === TOUR.length - 1;

  const measure = useCallback(() => {
    const direct = visibleTarget(stop.target);
    const el = direct ?? visibleTarget('menu');
    setPlace({ rect: el ? el.getBoundingClientRect() : null, viaMenu: !direct });
  }, [stop.target]);

  useLayoutEffect(() => { measure(); }, [measure]);

  useEffect(() => {
    track('tour_started');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [measure]);

  useEffect(() => { cardRef.current?.focus(); }, [index]);

  const finish = useCallback((how: 'completed' | 'skipped') => {
    if (how === 'completed') track('tour_completed', { step: index + 1 });
    else track('tour_skipped', { step: index + 1 });
    update((s) => ({ ...s, tourDone: true, welcomeDone: true }));
    onEnd();
  }, [index, onEnd, update]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish('skipped');
      else if (e.key === 'ArrowRight' && !last) setIndex((i) => i + 1);
      else if (e.key === 'ArrowLeft' && index > 0) setIndex((i) => i - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish, index, last]);

  const rect = place.rect;
  const pad = 6;
  // Card under the target, kept on screen; a bottom sheet on narrow phones.
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  const cardStyle: React.CSSProperties = narrow || !rect
    ? {}
    : {
      top: Math.min(rect.bottom + 14, window.innerHeight - 240),
      left: Math.max(16, Math.min(rect.left + rect.width / 2 - 170, window.innerWidth - 356)),
    };

  return (
    <>
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[70] rounded-xl ring-4 ring-blue-500/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.18)] transition-all duration-200 motion-reduce:transition-none"
          style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
        />
      )}
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className={`fixed z-[71] bg-white dark:bg-gray-800 shadow-2xl border border-gray-200 dark:border-gray-700 p-5 focus:outline-none ${
          narrow || !rect ? 'inset-x-0 bottom-0 rounded-t-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'w-[340px] rounded-2xl'
        }`}
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums">
              Step {index + 1} of {TOUR.length}
            </p>
            <h2 id="tour-title" className="mt-0.5 text-lg font-bold text-gray-900 dark:text-white">{stop.title}</h2>
          </div>
          <button
            type="button"
            onClick={() => finish('skipped')}
            aria-label="Close tour"
            className="flex h-11 w-11 -mr-3 -mt-3 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <X size={18} />
          </button>
        </div>
        <p id="tour-body" className="mt-1 text-sm text-gray-600 dark:text-gray-300">
          {stop.body}
          {place.viaMenu && ' On this screen it is in the menu.'}
        </p>

        <div className="mt-3 flex gap-1" aria-hidden="true">
          {TOUR.map((t, i) => (
            <span key={t.target} className={`h-1 flex-1 rounded-full ${i <= index ? 'bg-blue-600' : 'bg-gray-200 dark:bg-gray-700'}`} />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => finish('skipped')}
            className="text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 min-h-[44px] px-1"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-2">
            {place.viaMenu && (
              <Link
                to={stop.to}
                onClick={() => finish(last ? 'completed' : 'skipped')}
                className="inline-flex items-center rounded-lg border border-gray-300 dark:border-gray-600 px-3 min-h-[44px] text-sm font-medium text-gray-700 dark:text-gray-200"
              >
                Go there
              </Link>
            )}
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex((i) => i - 1)}
                aria-label="Previous step"
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? finish('completed') : setIndex((i) => i + 1))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 min-h-[44px] text-sm font-semibold text-white hover:bg-blue-700"
            >
              {last ? 'Done' : 'Next'} {!last && <ArrowRight size={16} />}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
