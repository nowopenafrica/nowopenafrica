/*
 * Class builders for the ui primitives, kept apart from the components so
 * React Fast Refresh keeps working (a .tsx that exports both a component and
 * a plain function loses it). Use these where an element must be rendered by
 * something else, e.g. the Visual Editor's <Editable to>.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded-control font-semibold whitespace-nowrap select-none ' +
  'motion-safe:transition-colors motion-safe:duration-150 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-500 ' +
  'dark:focus-visible:ring-offset-gray-900 ' +
  'disabled:opacity-50 disabled:pointer-events-none aria-disabled:opacity-50 aria-disabled:pointer-events-none';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800 shadow-card',
  secondary:
    'bg-white text-gray-800 border border-gray-300 hover:bg-gray-50 hover:border-gray-400 ' +
    'dark:bg-gray-800 dark:text-gray-100 dark:border-gray-600 dark:hover:bg-gray-700',
  ghost: 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700/60',
  danger: 'bg-danger-600 text-white hover:bg-danger-700 active:bg-danger-800',
  // On dark or image backgrounds (hero, gradient bands).
  inverse: 'bg-white text-gray-900 hover:bg-gray-100 shadow-card',
};

// min-h in px: 36 is the compact desktop control, 44 the touch minimum.
const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3 text-sm',
  md: 'min-h-[44px] px-5 text-sm',
  lg: 'min-h-[48px] px-6 text-base',
};

/** The class string, for places that must render their own element (e.g. the Visual Editor's <Editable to>). */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
}: { variant?: ButtonVariant; size?: ButtonSize; fullWidth?: boolean; className?: string } = {}): string {
  return [BASE, VARIANTS[variant], SIZES[size], fullWidth ? 'w-full' : '', className].filter(Boolean).join(' ');
}

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

const PADDING: Record<CardPadding, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4 lg:p-6',
  lg: 'p-6 lg:p-8',
};

export function cardClasses({
  interactive = false,
  padding = 'md',
  className = '',
}: { interactive?: boolean; padding?: CardPadding; className?: string } = {}): string {
  return [
    'rounded-card border border-gray-200/80 bg-white shadow-card dark:border-gray-700/80 dark:bg-gray-800',
    PADDING[padding],
    interactive
      ? 'motion-safe:transition motion-safe:duration-200 hover:shadow-raised focus-within:shadow-raised ' +
        'hover:border-gray-300 dark:hover:border-gray-600 motion-safe:hover:-translate-y-0.5'
      : '',
    className,
  ].filter(Boolean).join(' ');
}
