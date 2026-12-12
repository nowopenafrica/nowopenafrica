import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { TierBadge, TierFilterBar, TierNote } from './TierControls';
import { PremiumContext } from '../../lib/create/premiumLibrary';

const table = { byItem: new Map(), minorPerNoc: 5000, currency: 'NGN' };
const premium = { short: '25 NOC', long: '25 NOC (₦1,250)', onSale: false };

describe('tier controls inside the Premium library', () => {
  it('shows the one Premium price on a design the old tiers called free', () => {
    render(
      <PremiumContext.Provider value={premium}>
        <TierBadge info={{ tier: 'free', noc: 0, minScore: 85, onSale: false }} table={table} />
      </PremiumContext.Provider>,
    );
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Premium · 25 NOC');
    expect(screen.getByTestId('tier-badge')).toHaveAttribute('data-tier', 'premium');
  });

  it('drops the per-tier filter and note, which the section note replaces', () => {
    render(
      <PremiumContext.Provider value={premium}>
        <TierFilterBar id="x" value="all" onChange={() => {}} counts={{ free: 3, premium: 2 }} />
        <TierNote />
      </PremiumContext.Provider>,
    );
    expect(screen.queryByTestId('tier-filter')).toBeNull();
    expect(screen.queryByTestId('tier-note')).toBeNull();
  });

  it('is unchanged outside the Premium library', () => {
    render(<TierBadge info={{ tier: 'premium', noc: 30, minScore: 90, onSale: false }} table={table} />);
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Premium · 30 NOC');
  });
});
