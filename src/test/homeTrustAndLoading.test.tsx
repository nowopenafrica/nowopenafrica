import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import ListingExplorer from '../components/home/ListingExplorer';

/**
 * Premium Experience Refinement, Stage 1 findings (2026-12-07).
 *
 * 1. On a cold first visit to www the listing grid said "No businesses listed
 *    yet — the directory is being built" and "Showing 0 of 0" until the read
 *    answered. While loading it must show a skeleton instead.
 * 2. The homepage claimed every listing "was claimed by the person who runs
 *    it", listed CNN, UBA and Martell under "brands using NowOpen Africa", and
 *    offered founding members "a verified badge". None of that is true.
 */

const renderExplorer = (props: Partial<React.ComponentProps<typeof ListingExplorer>> = {}) =>
  render(
    <MemoryRouter>
      <ListingExplorer businesses={[]} adverts={[]} mediaServices={[]} {...props} />
    </MemoryRouter>,
  );

describe('the homepage grid while the first read is in flight', () => {
  it('shows a loading state, not the empty directory', () => {
    renderExplorer({ loading: true });
    expect(screen.getByText(/loading businesses/i)).toBeInTheDocument();
    expect(screen.queryByText(/no businesses listed yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/showing 0 of 0/i)).not.toBeInTheDocument();
  });

  it('still shows the honest empty state once loading has finished', () => {
    renderExplorer({ loading: false });
    expect(screen.queryByText(/loading businesses/i)).not.toBeInTheDocument();
    expect(screen.getByText(/no businesses listed yet/i)).toBeInTheDocument();
  });
});

describe('homepage copy makes no claim the data contradicts', () => {
  const home = readFileSync('src/pages/Home.tsx', 'utf8');
  const crawler = readFileSync('src/lib/marketingPageRender.ts', 'utf8');
  const explorer = readFileSync('src/components/home/ListingExplorer.tsx', 'utf8');
  const waitlist = readFileSync('src/pages/Waitlist.tsx', 'utf8');
  const trial = readFileSync('src/components/TrialPromoModal.tsx', 'utf8');

  // Comments may quote the old wording to explain the change, so strip them
  // before looking.
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  it('does not say every listing is claimed', () => {
    for (const src of [home, crawler, explorer]) {
      expect(code(src)).not.toMatch(/every (one of them|listing)[^.]*claimed/i);
      expect(code(src)).not.toMatch(/you can reach it/i);
    }
  });

  it('only shows businesses that claimed their profile in the brand strip', () => {
    expect(code(home)).not.toMatch(/amazing businesses and brands/i);
    expect(home).toMatch(/claimedBrands\.map/);
    expect(home).toMatch(/businesses\.filter\(\(b\) => isClaimed\(/);
  });

  it('does not offer the verified badge as a perk', () => {
    expect(code(home)).not.toMatch(/and a verified badge/i);
    expect(code(waitlist)).not.toMatch(/free verified badge/i);
    expect(code(crawler)).not.toMatch(/free verified badge/i);
    expect(code(trial)).not.toMatch(/verified badge/i);
  });

  it('does not advertise features the product does not have', () => {
    expect(code(home)).not.toMatch(/Instant Booking|precision targeting|real-time with comprehensive analytics/i);
  });
});
