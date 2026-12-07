import { describe, it, vi, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';

/**
 * Owners cannot publish their own adverts (founder decision 2026-12-07).
 *
 * The database enforces it: migration 20261207090000 stores an owner's
 * "active" as "pending" and sends a changed approved advert back to review.
 * The form must match, so an owner is never offered a status the database
 * will silently undo, and is told that review happens.
 */

const state: { advert: Record<string, unknown> | null } = { advert: null };

vi.mock('../lib/supabase', () => {
  const chain = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c: any = {
      select: vi.fn(() => c),
      update: vi.fn(() => c),
      insert: vi.fn(() => c),
      eq: vi.fn(() => c),
      limit: vi.fn(() => c),
      maybeSingle: vi.fn(async () => ({ data: state.advert, error: null })),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      then: (resolve?: any) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return c;
  };
  return { supabase: { from: vi.fn(() => chain()) } };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'owner-1' }, loading: false }),
}));

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import AdvertForm from '../components/dashboard/AdvertForm';

const statusOptions = () =>
  Array.from(document.querySelectorAll('select option')).map((o) => (o as HTMLOptionElement).value);

beforeEach(() => { state.advert = null; });

describe('AdvertForm review rule', () => {
  it('offers an owner no way to make a new campaign active', () => {
    render(<AdvertForm editingId={null} onSuccess={vi.fn()} onCancel={vi.fn()} />);
    expect(statusOptions()).not.toContain('active');
    expect(screen.getByText(/reviews new and changed campaigns before they go live/i)).toBeInTheDocument();
  });

  it('keeps an already approved campaign shown as active for its owner', async () => {
    state.advert = { id: 'a1', title: 'Board', status: 'active' };
    render(<AdvertForm editingId="a1" onSuccess={vi.fn()} onCancel={vi.fn()} />);
    await waitFor(() => expect(statusOptions()).toContain('active'));
  });

  it('lets an admin approve', () => {
    render(<AdvertForm editingId={null} asAdmin onSuccess={vi.fn()} onCancel={vi.fn()} />);
    expect(statusOptions()).toContain('active');
  });

  it('is enforced by the database, not only the form', () => {
    const sql = readFileSync('supabase/migrations/20261207090000_advert_status_requires_review.sql', 'utf8');
    expect(sql).toMatch(/BEFORE INSERT OR UPDATE ON public\.advertisements/);
    expect(sql).toMatch(/NEW\.status := 'pending'/);
    expect(sql).toMatch(/public\.is_admin\(\)/);
  });
});
