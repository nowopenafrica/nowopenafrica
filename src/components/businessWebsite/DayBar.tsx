import { useEffect, useState } from 'react';

import { dayBar } from '../../lib/businessPage/dayBar';
import { publicOpenState } from '../../lib/openingHours';
import { muted, pad } from './parts';

/** Today's opening hours drawn on a 24-hour line, with a marker for now. */
export default function DayBar({ business, dark }: { business: any; dark: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const day = dayBar(business, now);
  if (!day) return null;
  const state = publicOpenState(business, now);
  const quiet = dark ? 'text-white/75' : muted;

  return (
    <div className={`${pad} py-4 ${dark ? 'bg-black/60 border-t border-white/15 text-white' : 'bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 mb-2.5 text-[15px]">
        <p className="font-bold">
          {state.label}{state.detail && <span className={`font-normal ${quiet}`}> · {state.detail}</span>}
        </p>
        <p className={`text-sm ${quiet}`}>{day.clock} local time</p>
      </div>
      <div aria-hidden="true">
        <div className={`relative h-2 rounded-full ${dark ? 'bg-white/20' : 'bg-gray-200 dark:bg-gray-700'}`}>
          {day.segments.map((s) => (
            <span key={s.start} className="absolute inset-y-0 rounded-full bg-emerald-500" style={{ left: `${s.start}%`, width: `${s.end - s.start}%` }} />
          ))}
          <span className={`absolute -top-1 h-4 w-1 rounded-full ${dark ? 'bg-white' : 'bg-gray-900 dark:bg-white'}`} style={{ left: `calc(${day.nowPct}% - 2px)` }} />
        </div>
        <div className={`mt-1.5 flex justify-between text-[11px] ${quiet}`}>
          <span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span><span>12 am</span>
        </div>
      </div>
    </div>
  );
}
