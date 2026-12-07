import { Globe } from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';

interface CurrencySelectorProps {
  className?: string;
  /*
   * Header use: show the short code (EN, NGN) and keep the full names in the
   * dropdown. The native select is laid over the code, transparent, so the
   * control, its keyboard behaviour and its accessible name are unchanged.
   * The full "NGN — Nigerian Naira" was 155px wide, the single widest item in
   * a header that overflowed at 1024 and 1280 (measured 2026-12-07).
   */
  compact?: boolean;
}

export default function CurrencySelector({ className = '', compact = false }: CurrencySelectorProps) {
  const { currency, setCurrency, currencies, ratesLive } = useCurrency();

  return (
    <label
      className={`relative inline-flex items-center gap-1 text-gray-600 dark:text-gray-400 ${compact ? 'px-1.5 min-h-[36px] rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 focus-within:ring-2 focus-within:ring-blue-500' : ''} ${className}`}
      title={ratesLive ? 'Prices converted at live exchange rates' : 'Prices converted at approximate rates'}
    >
      <Globe size={15} className="flex-shrink-0" aria-hidden="true" />
      <span className="sr-only">Display currency</span>
      {compact && <span aria-hidden="true" className="text-sm font-medium">{currency}</span>}
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value)}
        className={compact
          ? 'absolute inset-0 w-full h-full opacity-0 cursor-pointer'
          : 'appearance-none bg-transparent pr-1 py-1 text-sm font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 rounded'}
      >
        {currencies.map(c => (
          <option key={c.code} value={c.code} className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">
            {c.code} — {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
