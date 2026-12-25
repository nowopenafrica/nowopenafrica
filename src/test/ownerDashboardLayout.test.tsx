import { describe, it, vi, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

/**
 * Premium refinement 10.10 and 10.11, 2026-12-07.
 *
 * My Businesses showed eight icon-only actions with delete beside edit; the
 * Edit form was 2,120px under one heading, with Save off screen and ~240
 * category chips always open. Pinned here: the everyday jobs are labelled,
 * the rest are one "More" away, deletion is last, and the form is sectioned
 * with the chip wall folded.
 */
vi.mock('../lib/supabase', () => {
  const chain = (table: string) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c: any = {
      select: vi.fn(() => c), eq: vi.fn(() => c), ilike: vi.fn(() => c), order: vi.fn(() => c),
      limit: vi.fn(() => c), insert: vi.fn(() => c),
      maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      then: (onF?: any) => Promise.resolve({
        data: table === 'businesses'
          ? [{ id: 'b1', name: 'Mama Put Kitchen', category: 'Restaurant', status: 'open', location: 'Ibadan', verified: true }]
          : [],
        error: null,
      }).then(onF),
    };
    return c;
  };
  return {
    supabase: {
      from: vi.fn((t: string) => chain(t)),
      rpc: vi.fn(async () => ({ data: null, error: null })),
      storage: { from: vi.fn(() => ({ upload: vi.fn(), getPublicUrl: vi.fn(() => ({ data: { publicUrl: '' } })) })) },
    },
  };
});
// One stable user object: BusinessList refetches whenever `user` changes
// identity, so a fresh object per render loops forever.
vi.mock('../contexts/AuthContext', () => {
  const auth = { user: { id: 'owner-1', email: 'owner@example.com' }, loading: false };
  return { useAuth: () => auth };
});

import BusinessList from '../components/dashboard/BusinessList';
import BusinessForm from '../components/dashboard/BusinessForm';

describe('My Businesses actions (10.10)', () => {
  const handlers = () => ({
    onEdit: vi.fn(), onManageContent: vi.fn(), onManageUpdates: vi.fn(), onManageTrust: vi.fn(),
    onManageOffers: vi.fn(), onManageTeam: vi.fn(), onGoLive: vi.fn(),
  });

  it('labels the three everyday jobs and keeps the rest in More', async () => {
    const h = handlers();
    render(<BusinessList {...h} />, { wrapper: MemoryRouter });
    const edit = await screen.findByRole('button', { name: 'Edit Mama Put Kitchen' });
    expect(edit).toHaveTextContent('Edit');
    expect(screen.getByRole('button', { name: 'Manage content for Mama Put Kitchen' })).toHaveTextContent('Content');
    expect(screen.getByRole('button', { name: 'Post an update for Mama Put Kitchen' })).toHaveTextContent('Post update');
    expect(screen.getByRole('link', { name: 'AI assistant for Mama Put Kitchen' })).toHaveAttribute('href', expect.stringMatching(/^\/dashboard\/assistant\/.+/));
    // Deletion is not a top-level button any more.
    expect(screen.queryByRole('button', { name: /Request deletion/ })).toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens More with deletion last, behind a divider, and runs the chosen action', async () => {
    const h = handlers();
    render(<BusinessList {...h} />, { wrapper: MemoryRouter });
    const more = await screen.findByRole('button', { name: 'More actions for Mama Put Kitchen' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');

    const menu = screen.getByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Trust & verification', 'Offers', 'Team & roles', 'Go live', 'Request deletion',
    ]);
    expect(items[4].previousElementSibling).toHaveAttribute('role', 'separator');

    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Manage offers for Mama Put Kitchen' }));
    expect(h.onManageOffers).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on Escape and returns focus to More', async () => {
    render(<BusinessList {...handlers()} />, { wrapper: MemoryRouter });
    const more = await screen.findByRole('button', { name: 'More actions for Mama Put Kitchen' });
    await userEvent.click(more);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(more).toHaveFocus();
  });

  it('asks for confirmation before filing a deletion request', async () => {
    render(<BusinessList {...handlers()} />, { wrapper: MemoryRouter });
    await userEvent.click(await screen.findByRole('button', { name: 'More actions for Mama Put Kitchen' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Request deletion of Mama Put Kitchen' }));
    expect(screen.getByText(/this sends a request, it doesn't delete immediately/)).toBeInTheDocument();
  });
});

describe('Edit Business form layout (10.11)', () => {
  const renderForm = () => render(
    <MemoryRouter>
      <BusinessForm editingId={null} onSuccess={vi.fn()} onCancel={vi.fn()} />
    </MemoryRouter>,
  );

  it('has four section headings', () => {
    renderForm();
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'About the business', 'Category, location and booking tools', 'Contact, status and hours', 'Photos',
    ]);
  });

  it('keeps Save in a sticky bar', () => {
    renderForm();
    const bar = screen.getByRole('button', { name: 'Save Business' }).parentElement as HTMLElement;
    expect(bar.className).toMatch(/\bsticky\b/);
  });

  it('folds the secondary-category chips until asked', async () => {
    renderForm();
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'Restaurant');
    const toggle = screen.getByRole('button', { name: /Choose secondary categories/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('bf-secondary-list')).toBeNull();

    await userEvent.click(toggle);
    const list = document.getElementById('bf-secondary-list') as HTMLElement;
    expect(list).not.toBeNull();
    const chip = within(list).getAllByRole('button')[0];
    const name = chip.textContent?.trim() ?? '';
    await userEvent.click(chip);

    // A chosen category stays visible, and removable, after the list is folded again.
    await userEvent.click(screen.getByRole('button', { name: /Hide the category list/ }));
    expect(document.getElementById('bf-secondary-list')).toBeNull();
    expect(screen.getByRole('button', { name: `Remove ${name}` })).toBeInTheDocument();
  });
});
