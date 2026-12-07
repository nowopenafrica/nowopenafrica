import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

/*
 * The one text field (Premium refinement, Stage 2, 2026-12-07).
 *
 * Always labelled (a visible label, or `hideLabel` for a visually hidden one,
 * never a placeholder standing in for a label). The hint and the error are
 * wired to the input with aria-describedby, and an error sets aria-invalid,
 * so a screen reader hears what went wrong when it lands on the field.
 * 44px tall in px for the touch minimum.
 */

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: ReactNode;
  hideLabel?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  /** Icon inside the field, before the text. */
  leading?: ReactNode;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hideLabel = false, hint, error, leading, id, className = '', containerClassName = '', ...rest },
  ref,
) {
  const auto = useId();
  const inputId = id ?? `in-${auto}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [rest['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={containerClassName}>
      <label
        htmlFor={inputId}
        className={hideLabel ? 'sr-only' : 'mb-1.5 block text-sm font-medium text-gray-800 dark:text-gray-200'}
      >
        {label}
      </label>
      <div className="relative">
        {leading && (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-400" aria-hidden="true">
            {leading}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            'block w-full min-h-[44px] rounded-control border bg-white px-3 text-base sm:text-sm text-gray-900 placeholder:text-gray-400',
            'dark:bg-gray-900 dark:text-gray-100',
            'motion-safe:transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus:border-brand-500',
            error
              ? 'border-danger-500 focus-visible:ring-danger-500'
              : 'border-gray-300 dark:border-gray-600 hover:border-gray-400',
            leading ? 'pl-10' : '',
            className,
          ].filter(Boolean).join(' ')}
          {...rest}
        />
      </div>
      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{hint}</p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium text-danger-700 dark:text-danger-500">{error}</p>
      )}
    </div>
  );
});
