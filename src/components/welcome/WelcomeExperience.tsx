import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, Megaphone, Palette, X } from 'lucide-react';

import { PILLARS, journeyById, type PillarId } from '../../lib/journeys/config';
import { nextJourneyStep } from '../../lib/journeys/checklist';
import { useJourney } from '../../hooks/useJourney';
import { useJourneyFacts } from '../../hooks/useJourneyFacts';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { track } from '../../lib/telemetry';
import { openJourneySelector, startTour } from './tourEvents';

const PILLAR_STYLE: Record<PillarId, { icon: typeof Compass; ring: string; chip: string; cta: string }> = {
  business: {
    icon: Compass,
    ring: 'hover:border-blue-400 dark:hover:border-blue-500',
    chip: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
    cta: 'text-blue-700 dark:text-blue-300',
  },
  advertise: {
    icon: Megaphone,
    ring: 'hover:border-orange-400 dark:hover:border-orange-500',
    chip: 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
    cta: 'text-orange-700 dark:text-orange-300',
  },
  create: {
    icon: Palette,
    ring: 'hover:border-green-500 dark:hover:border-green-500',
    chip: 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300',
    cta: 'text-green-700 dark:text-green-300',
  },
};

/**
 * The first thing a new visitor reads under the search: what NowOpen is, the
 * three things they can do, and a way to be guided. Inline, never a popup, so
 * it costs nothing to ignore and the directory below is a scroll away.
 *
 * Returning visitors never see it again. If they chose a journey, they get one
 * line saying where they are in it instead.
 */
export default function WelcomeExperience() {
  const { journey, update } = useJourney();
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const viewed = useRef(false);
  const showWelcome = !journey.welcomeDone;

  useEffect(() => {
    if (showWelcome && !viewed.current) {
      viewed.current = true;
      track('welcome_viewed', { signedIn: Boolean(user) });
    }
  }, [showWelcome, user]);

  if (!showWelcome) return <ContinueStrip />;

  const skip = () => {
    track('welcome_skipped');
    update((s) => ({ ...s, welcomeDone: true }));
  };

  return (
    <section aria-labelledby="welcome-title" className="site-container pt-6 sm:pt-8">
      <div className="relative rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:p-7 shadow-sm animate-fadeIn motion-reduce:animate-none">
        <button
          type="button"
          onClick={skip}
          className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full px-3 min-h-[40px] text-xs font-medium text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-800 dark:hover:text-gray-200"
        >
          Skip introduction <X size={14} aria-hidden="true" />
        </button>

        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">Welcome to NowOpen Africa</p>
        <h2 id="welcome-title" className="mt-1 pr-28 text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">
          Everything Africa has to offer. All in one place.
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm sm:text-base text-gray-600 dark:text-gray-300">
          Discover businesses, find advertising opportunities and get creative work made. Browsing is free and needs no account.
        </p>

        <ul className="mt-5 grid gap-3 md:grid-cols-3">
          {PILLARS.map((p) => {
            const s = PILLAR_STYLE[p.id];
            const Icon = s.icon;
            return (
              <li key={p.id}>
                <Link
                  to={p.to}
                  onClick={() => {
                    track('welcome_pillar_selected', { pillar: p.id });
                    update((st) => ({ ...st, welcomeDone: true }));
                  }}
                  className={`group grid h-full grid-cols-[auto_1fr_auto] items-center gap-x-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-800/60 p-3 md:flex md:flex-col md:items-stretch md:p-4 transition ${s.ring} hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
                >
                  {/* Phones: one compact row (icon, words, arrow) so all three
                      fit on a screen. md and up: a card with its own button line. */}
                  <span className="row-span-2 flex items-center gap-2 md:row-span-1">
                    <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${s.chip}`} aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className="hidden text-xs font-semibold tabular-nums text-gray-400 md:inline">{p.number}</span>
                  </span>
                  <span className="text-[15px] font-semibold text-gray-900 dark:text-white md:mt-3 md:text-base">{p.title}</span>
                  <ArrowRight size={16} className={`row-span-2 md:hidden ${s.cta}`} aria-hidden="true" />
                  <span className="col-start-2 text-sm text-gray-600 dark:text-gray-300 md:mt-1 md:flex-1">{p.blurb}</span>
                  <span className={`mt-3 hidden items-center gap-1.5 text-sm font-semibold md:inline-flex ${s.cta}`}>
                    {p.cta} <ArrowRight size={15} className="transition group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 flex flex-col gap-3 border-t border-gray-100 dark:border-gray-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-gray-700 dark:text-gray-300">Not sure where to start?</span>
            <button
              type="button"
              onClick={openJourneySelector}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 min-h-[44px] text-sm font-semibold text-white hover:bg-blue-700"
            >
              Get started <ArrowRight size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={startTour}
              className="inline-flex items-center rounded-lg px-3 min-h-[44px] text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              Take a 30-second tour
            </button>
          </div>
          {!user && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              <Link to="/login" className="font-medium text-gray-900 dark:text-white underline-offset-2 hover:underline">Sign in</Link>
              <span aria-hidden="true"> · </span>
              <Link to="/register" className="font-medium text-gray-900 dark:text-white underline-offset-2 hover:underline">Create an account</Link>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** For a returning visitor who chose a journey: one line, the next step, a way out. */
function ContinueStrip() {
  const { journey, update } = useJourney();
  const auth = useOptionalAuth();
  const { facts } = useJourneyFacts(auth?.user?.id ?? null);
  const chosen = journeyById(journey.intent);
  if (!chosen) return null;
  const next = nextJourneyStep(chosen, facts, journey.milestones);

  return (
    <section aria-label="Your NowOpen journey" className="site-container pt-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-700 dark:text-gray-300">
          <span className="font-semibold text-gray-900 dark:text-white">{chosen.label}.</span>{' '}
          {next
            ? <>Next: {next.step.label} <span className="text-gray-400 tabular-nums">({next.index + 1} of {chosen.steps.length})</span></>
            : 'Every step done. Nice work.'}
        </p>
        <div className="flex items-center gap-2">
          {next && (
            <Link
              to={next.step.to}
              onClick={() => track('journey_step_opened', { journey: chosen.id, step: next.index + 1, from: 'continue' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 min-h-[44px] text-sm font-semibold text-white hover:bg-blue-700"
            >
              Continue <ArrowRight size={15} aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            onClick={openJourneySelector}
            className="rounded-lg px-3 min-h-[44px] text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Change
          </button>
          <button
            type="button"
            onClick={() => update((s) => ({ ...s, intent: null }))}
            aria-label="Hide this"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}
