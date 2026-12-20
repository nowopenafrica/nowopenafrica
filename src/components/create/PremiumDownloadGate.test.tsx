import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth = { user: { id: 'u1' } as { id: string } | null };
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../lib/create/tiers', () => ({
  useTemplateTiers: () => ({ byItem: new Map(), minorPerNoc: 5000, currency: 'NGN' }),
  fetchTemplateTiers: async () => ({ byItem: new Map([['premium-library', { tier: 'premium', noc: 25, minScore: 0, onSale: true }]]), minorPerNoc: 5000, currency: 'NGN' }),
}));
const quote = vi.fn();
const buy = vi.fn();
vi.mock('../../lib/create/premiumDownload', async (orig) => ({
  ...(await orig<typeof import('../../lib/create/premiumDownload')>()),
  quotePremium: (...a: unknown[]) => quote(...a),
  buyPremium: (...a: unknown[]) => buy(...a),
}));

import { usePremiumGate } from './PremiumDownloadGate';

function Harness({ k, run }: { k: string | null; run: () => Promise<void> }) {
  const g = usePremiumGate();
  return <MemoryRouter><button onClick={() => g.gate(k, 'Salon flyer', run)}>Download</button>{g.dialog}</MemoryRouter>;
}

beforeEach(() => { quote.mockReset(); buy.mockReset(); auth.user = { id: 'u1' }; });

describe('premium download prompt', () => {
  it('a free design downloads with no question', () => {
    const run = vi.fn(async () => {});
    render(<Harness k={null} run={run} />);
    fireEvent.click(screen.getByText('Download'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('premium-download-dialog')).toBeNull();
  });

  it('shows the price and balance, and charges only on Pay', async () => {
    quote.mockResolvedValue({ cost: 25, owned: false, available: 40, signedIn: true });
    buy.mockResolvedValue({ ok: true, charged: true });
    const run = vi.fn(async () => {});
    render(<Harness k="salon-flyer" run={run} />);
    fireEvent.click(screen.getByText('Download'));
    await screen.findByText('After download');
    expect(screen.getByText(/15 NOC/)).toBeTruthy();
    expect(buy).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('premium-download-confirm'));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(buy).toHaveBeenCalledWith('salon-flyer');
  });

  it('a design already bought downloads without charging', async () => {
    quote.mockResolvedValue({ cost: 25, owned: true, available: 0, signedIn: true });
    const run = vi.fn(async () => {});
    render(<Harness k="salon-flyer" run={run} />);
    fireEvent.click(screen.getByText('Download'));
    await screen.findByText(/already own this design/);
    fireEvent.click(screen.getByTestId('premium-download-confirm'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(buy).not.toHaveBeenCalled();
  });

  it('not enough NOC: no download, a way to get more', async () => {
    quote.mockResolvedValue({ cost: 25, owned: false, available: 5, signedIn: true });
    const run = vi.fn(async () => {});
    render(<Harness k="salon-flyer" run={run} />);
    fireEvent.click(screen.getByText('Download'));
    await screen.findByText('Get NOC');
    expect(screen.queryByTestId('premium-download-confirm')).toBeNull();
  });

  it('when no price is switched on, it downloads free', async () => {
    quote.mockResolvedValue(null);
    const run = vi.fn(async () => {});
    render(<Harness k="salon-flyer" run={run} />);
    fireEvent.click(screen.getByText('Download'));
    await screen.findByText(/free to download right now/);
    fireEvent.click(screen.getByTestId('premium-download-confirm'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(buy).not.toHaveBeenCalled();
  });

  it('signed out: the price and a sign-in link', async () => {
    auth.user = null;
    render(<Harness k="salon-flyer" run={vi.fn(async () => {})} />);
    fireEvent.click(screen.getByText('Download'));
    await screen.findByText('Sign in to download');
    expect(screen.getByText(/25 NOC/)).toBeTruthy();
  });
});
