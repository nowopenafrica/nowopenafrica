import { describe, it, vi, expect } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/**
 * QA-1, 2026-12-07. Seen on the preview: for about a second a Business Pro
 * administrator's dashboard said "Free Launch plan" and "0 Businesses",
 * because role, plan and businesses start as defaults and rendered before
 * their reads answered. Until both reads answer, the panel shows a skeleton.
 */
const gate = vi.hoisted(() => ({} as { release?: () => void }));

vi.mock('../lib/supabase', () => {
  const tableData: Record<string, unknown[]> = {
    businesses: [{ id: 'b1', name: 'Test Cafe', category: 'restaurant', user_id: 'u1' }],
  };
  // The users row (role + plan) answers only when the test releases it.
  const usersRow = new Promise<{ data: unknown; error: null }>((resolve) => {
    gate.release = () => resolve({ data: { role: 'admin', plan: 'starter', plan_status: 'active' }, error: null });
  });
  const q = (table: string) => {
    const result = { data: tableData[table] ?? [], error: null };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chain: any = {
      select: vi.fn(() => chain), eq: vi.fn(() => chain), in: vi.fn(() => chain),
      order: vi.fn(() => chain), limit: vi.fn(() => chain),
      maybeSingle: vi.fn(() => (table === 'users'
        ? usersRow
        : Promise.resolve({ data: (tableData[table] ?? [])[0] ?? null, error: null }))),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      then: (onF?: any, onR?: any) => Promise.resolve(result).then(onF, onR),
    };
    return chain;
  };
  return {
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      },
      from: vi.fn((table: string) => q(table)),
    },
  };
});

vi.mock('../contexts/AuthContext', () => {
  // One stable object: Dashboard refetches whenever `user` changes identity.
  const auth = { user: { id: 'u1', email: 'owner@example.com' }, session: null, loading: false, signOut: vi.fn() };
  return { useAuth: () => auth };
});

vi.mock('../contexts/CurrencyContext', () => ({
  useCurrency: () => ({
    currency: 'USD', setCurrency: vi.fn(), format: (n: number) => `$${n}`, formatUsd: (n: number) => `$${n}`,
    rate: 1, ratesLive: false, currencies: [], info: { code: 'USD', symbol: '$' },
  }),
}));

import Dashboard from '../pages/Dashboard';

describe('Dashboard first load (QA-1)', () => {
  it('states no plan, role or count until they have loaded', async () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    // Businesses have answered, but role and plan have not.
    expect(await screen.findByText('Loading your dashboard…')).toBeInTheDocument();
    const panel = document.getElementById('dash-tabpanel') as HTMLElement;
    expect(panel).toHaveAttribute('aria-busy', 'true');
    // Whatever the hidden panel holds ("Free Launch plan", "0"), none of it is on screen.
    const hiddenTexts = screen.queryAllByText(/Free Launch|Businesses/i).filter((el) => panel.contains(el));
    expect(hiddenTexts.length).toBeGreaterThan(0);
    for (const el of hiddenTexts) expect(el).not.toBeVisible();
    expect(screen.queryByText(/Administrator/)).toBeNull();

    await act(async () => { gate.release?.(); });

    await waitFor(() => expect(panel).toHaveAttribute('aria-busy', 'false'));
    expect(screen.queryByText('Loading your dashboard…')).toBeNull();
    expect(screen.getByText(/· Administrator/)).toBeInTheDocument();
  });
});
