export const input = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white min-h-[44px]';
export const area = `${input} min-h-[88px] leading-relaxed`;
export const label = 'block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1';
export const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed';
export const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
export const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;
export const btnSmall = 'inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 min-h-[36px] text-xs font-semibold border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50';
export const card = 'rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4';
export const panelTitle = 'text-sm font-bold text-gray-900 dark:text-white';
export const hint = 'text-xs text-gray-500 dark:text-gray-400';

export const STATUS_TONE: Record<string, string> = {
  researching: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  draft: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-100',
  needs_review: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  exported: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  sent: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200',
  archived: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
};
