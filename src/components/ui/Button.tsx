import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

/*
 * The one button (Premium refinement, Stage 2, 2026-12-07).
 *
 * Before this there were 1,919 hand-styled <button>s and no shared component,
 * so height, radius, weight and focus treatment differed page to page. New
 * and touched code uses this; old buttons move over as their pages are
 * worked on.
 *
 * Heights are px on purpose: the root font-size is 13.5–16px depending on
 * width, so a rem height cannot promise the 44px touch minimum (see the
 * rem sizing note in docs/engineering/design-system.md).
 */

import { buttonClasses, type ButtonVariant, type ButtonSize } from './classes';

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  /** Icon before the label. */
  leading?: ReactNode;
  /** Icon after the label. */
  trailing?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export interface ButtonProps extends CommonProps, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> {
  /** Shows a spinner, keeps the width, and blocks a second click. */
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, fullWidth, leading, trailing, loading = false, className, children, type = 'button', disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, fullWidth, className })}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : leading}
      {children}
      {!loading && trailing}
    </button>
  );
});

export interface ButtonLinkProps extends CommonProps, Omit<LinkProps, 'className' | 'children'> {}

/** A link that looks like a Button. Use it for navigation, never a <Button onClick={navigate}>. */
export function ButtonLink({ variant, size, fullWidth, leading, trailing, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClasses({ variant, size, fullWidth, className })} {...rest}>
      {leading}
      {children}
      {trailing}
    </Link>
  );
}
