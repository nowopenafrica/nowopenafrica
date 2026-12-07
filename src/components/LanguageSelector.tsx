import { Languages } from 'lucide-react';

import { useI18n } from '../contexts/I18nContext';
import { LOCALES, Locale } from '../lib/i18n';

interface LanguageSelectorProps {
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

// Sits beside the currency selector, which is the honest place for it: the two
// answer the same question — "show me this in terms I read" — and someone
// looking for one will look for the other in the same corner.
//
// Options are labelled with each language's endonym ("Français", not "French").
// Somebody who needs the French option is, by definition, not reliably reading
// the English word for it.
export default function LanguageSelector({ className = '', compact = false }: LanguageSelectorProps) {
  const { locale, setLocale, t } = useI18n();

  return (
    <label
      className={`relative inline-flex items-center gap-1 text-gray-600 dark:text-gray-400 ${compact ? 'px-1.5 min-h-[36px] rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 focus-within:ring-2 focus-within:ring-blue-500' : ''} ${className}`}
      title={t('lang.change')}
    >
      <Languages size={15} className="flex-shrink-0" aria-hidden="true" />
      <span className="sr-only">{t('lang.label')}</span>
      {compact && <span aria-hidden="true" className="text-sm font-medium uppercase">{locale}</span>}
      <select
        value={locale}
        onChange={(e) => setLocale(e.target.value as Locale)}
        className={compact
          ? 'absolute inset-0 w-full h-full opacity-0 cursor-pointer'
          : 'appearance-none bg-transparent pr-1 py-1 text-sm font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 rounded'}
      >
        {LOCALES.map((l) => (
          <option
            key={l.code}
            value={l.code}
            // lang on the option so a screen reader pronounces "Français" as
            // French while the rest of the menu is read in the page language.
            lang={l.code}
            className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
          >
            {l.endonym}
          </option>
        ))}
      </select>
    </label>
  );
}
