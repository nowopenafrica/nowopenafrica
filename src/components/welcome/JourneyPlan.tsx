import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';

import type { Journey } from '../../lib/journeys/config';
import { stepDone, type Facts } from '../../lib/journeys/checklist';
import type { JourneyState } from '../../lib/journeys/state';
import { track } from '../../lib/telemetry';

/**
 * A journey as a short numbered list of real destinations.
 *
 * A step shows a tick only when it is proven (a fact or a milestone). Steps
 * without proof are plain guidance and never pretend to be done.
 */
export default function JourneyPlan({
  journey, facts = {}, milestones = {}, onNavigate, compact = false,
}: {
  journey: Journey;
  facts?: Facts;
  milestones?: JourneyState['milestones'];
  onNavigate?: () => void;
  compact?: boolean;
}) {
  return (
    <ol className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {journey.steps.map((step, i) => {
        const done = stepDone(step, facts, milestones) === true;
        return (
          <li key={`${journey.id}-${i}`}>
            <Link
              to={step.to}
              onClick={() => {
                track('journey_step_opened', { journey: journey.id, step: i + 1 });
                onNavigate?.();
              }}
              className="group flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2.5 min-h-[44px] hover:border-blue-400 dark:hover:border-blue-500 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                  done
                    ? 'bg-green-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200'
                }`}
                aria-hidden="true"
              >
                {done ? <Check size={14} /> : i + 1}
              </span>
              <span className={`flex-1 text-sm ${done ? 'text-gray-500 dark:text-gray-400 line-through decoration-gray-300' : 'text-gray-900 dark:text-white'}`}>
                {step.label}
                {done && <span className="sr-only"> (done)</span>}
              </span>
              <ArrowRight size={16} className="shrink-0 text-gray-400 group-hover:text-blue-600 transition" aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
