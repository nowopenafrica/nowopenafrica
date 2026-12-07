import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

/**
 * Premium refinement 10.1, 2026-12-07: the Business Clock's "AI Opening
 * Assistant" wrote a random "Today's offer: Buy 1 Get 1 Free" into posts the
 * owner copies and publishes. It must now use the owner's own running offer,
 * or none.
 */
const state: { offers: unknown[] } = { offers: [] };

vi.mock('../lib/supabase', () => {
  const chain = (table: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c: any = {
      select: vi.fn(() => c),
      eq: vi.fn(() => c),
      update: vi.fn(() => c),
      then: (resolve: (v: unknown) => void) =>
        resolve({ data: table === 'business_offers' ? state.offers : [], error: null }),
    };
    return c;
  };
  return { supabase: { from: vi.fn((t: string) => chain(t)) } };
});
vi.mock('../lib/openStatusSync', () => ({ syncOpenStatus: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import BusinessClockCard from '../components/dashboard/BusinessClockCard';
import type { Business } from '../types';

const business = {
  id: 'b-1', name: 'Mama Put Kitchen', category: 'Restaurant', description: 'Home cooking.', location: 'Ibadan',
} as unknown as Business;

describe('Opening post ideas', () => {
  beforeEach(() => { state.offers = []; localStorage.clear(); });

  it('is not called AI, and invents no offer when the business has none', async () => {
    render(<BusinessClockCard business={business} />);
    expect(screen.queryByText('AI Opening Assistant')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Write today's opening posts/ }));
    expect(await screen.findByText(/You have no live offer/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Buy 1 Get 1|20% off everything|Free delivery on orders/);
  });

  it("uses the owner's own running offer", async () => {
    state.offers = [{ id: 'o1', business_id: 'b-1', title: 'Jollof Friday', headline: 'Jollof + drink ₦2,500', active: true }];
    render(<BusinessClockCard business={business} />);
    fireEvent.click(screen.getByRole('button', { name: /Write today's opening posts/ }));
    await waitFor(() => expect(screen.getByText(/Includes your live offer: Jollof \+ drink ₦2,500/)).toBeInTheDocument());
  });
});
