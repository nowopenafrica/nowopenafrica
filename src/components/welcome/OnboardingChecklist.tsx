import { Link } from 'react-router-dom';
import { ArrowRight, Check, X } from 'lucide-react';

import { buildChecklist } from '../../lib/journeys/checklist';
import { useJourney } from '../../hooks/useJourney';
import { useJourneyFacts } from '../../hooks/useJourneyFacts';
import { track } from '../../lib/telemetry';

/**
 * "Your NowOpen journey": the few steps that matter for this person, each
 * ticked only from data (a row they own, or an action that succeeded).
 *
 * Hidden once everything is done or once dismissed. Dismissing is remembered
 * on the account, so it does not come back on another device.
 */
export default function OnboardingChecklist({ userId, refreshKey = 0 }: { userId: string; refreshKey?: number }) {
  const { journey, update } = useJourney();
  const { facts, signupRole, loaded } = useJourneyFacts(userId, refreshKey);

  if (!loaded || journey.checklistDismissed) return null;
  const list = buildChecklist(journey, facts, signupRole);
  if (list.tasks.length === 0 || list.percent === 100) return null;

  return (
    <section
      aria-labelledby="journey-checklist-title"
      className="mb-6 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="journey-checklist-title" className="text-base font-semibold text-gray-900 dark:text-white">{list.title}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
            {list.tasks.filter((t) => t.done).length} of {list.tasks.length} done
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            track('checklist_dismissed', { percent: list.percent });
            update((s) => ({ ...s, checklistDismissed: true }));
          }}
          aria-label="Dismiss checklist"
          className="flex h-11 w-11 -mr-2 -mt-2 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
        >
          <X size={16} />
        </button>
      </div>

      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700"
        role="progressbar"
        aria-valuenow={list.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${list.percent}% complete`}
      >
        <div className="h-full rounded-full bg-blue-600 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${list.percent}%` }} />
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {list.tasks.map((t) => (
          <li key={t.label}>
            {t.done ? (
              <div className="flex items-center gap-3 rounded-xl px-3 py-2 min-h-[44px] text-sm text-gray-500 dark:text-gray-400">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-600 text-white" aria-hidden="true"><Check size={13} /></span>
                <span className="line-through decoration-gray-300">{t.label}</span>
                <span className="sr-only">(done)</span>
              </div>
            ) : (
              <Link
                to={t.to}
                onClick={() => track('checklist_task_opened', { task: t.label.slice(0, 60) })}
                className={`group flex items-center gap-3 rounded-xl border px-3 py-2 min-h-[44px] text-sm transition ${
                  list.next === t
                    ? 'border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-700 dark:bg-blue-900/20 dark:text-blue-100'
                    : 'border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:border-blue-300'
                }`}
              >
                <span className="h-6 w-6 shrink-0 rounded-full border-2 border-gray-300 dark:border-gray-600" aria-hidden="true" />
                <span className="flex-1">{t.label}</span>
                <ArrowRight size={15} className="shrink-0 text-gray-400 group-hover:text-blue-600" aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
