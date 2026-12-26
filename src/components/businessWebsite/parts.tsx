import type { ReactNode } from 'react';

export const btn = {
  base: 'inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-control text-base font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--bp)]',
  brand: 'bg-[var(--bp)] text-white hover:bg-[var(--bp-hover)]',
  white: 'bg-white text-gray-900 hover:bg-gray-100',
  glass: 'border border-white/50 text-white hover:bg-white/10',
  outline: 'border border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800',
};

export const brandText = 'text-[color:var(--bp-text)] dark:text-[color:var(--bp-light)]';
export const muted = 'text-gray-600 dark:text-gray-300';
export const pad = 'px-5 sm:px-8 lg:px-14 2xl:px-24';

export function Section({ id, title, intro, tone = 'plain', children }: {
  id: string; title: string; intro?: string; tone?: 'plain' | 'soft'; children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`scroll-mt-[66px] py-14 sm:py-20 lg:py-24 ${pad} ${
        tone === 'soft' ? 'bg-[var(--bp-soft)] dark:bg-gray-800/60' : 'bg-white dark:bg-gray-900'}`}
    >
      <div className="mb-7 sm:mb-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <h2 id={`${id}-title`} className="text-[clamp(30px,4.2vw,56px)] leading-[1.04] font-bold text-gray-900 dark:text-white text-balance">
          {title}
        </h2>
        {intro && <p className={`max-w-md text-base ${muted}`}>{intro}</p>}
      </div>
      {children}
    </section>
  );
}
