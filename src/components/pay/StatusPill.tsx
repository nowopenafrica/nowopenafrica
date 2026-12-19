import { BUSINESS_LABELS } from '../../../supabase/functions/_shared/pay/manage';
import type { OrderStatus } from '../../../supabase/functions/_shared/pay/orderStatus';

const TONES = {
  wait: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  act: 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100',
  good: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100',
  bad: 'bg-red-100 text-red-900 dark:bg-red-900/50 dark:text-red-100',
  neutral: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
} as const;

export default function StatusPill({ status }: { status: OrderStatus }) {
  const label = BUSINESS_LABELS[status] ?? { title: status, tone: 'neutral' as const };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[label.tone]}`}>{label.title}</span>;
}
