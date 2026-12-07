import type { HTMLAttributes, ReactNode } from 'react';

/*
 * The one card surface (Premium refinement, Stage 2, 2026-12-07).
 *
 * Resting: hairline border + `shadow-card`. Interactive: lifts to
 * `shadow-raised` on hover and focus-within, and moves 2px only when the
 * visitor has not asked for reduced motion. Heavy shadows (2xl) are for
 * overlays, not cards.
 */

import { cardClasses, type CardPadding } from './classes';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: CardPadding;
  children?: ReactNode;
}

export function Card({ interactive, padding, className, children, ...rest }: CardProps) {
  return (
    <div className={cardClasses({ interactive, padding, className })} {...rest}>
      {children}
    </div>
  );
}
