import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

/** The owner's "Customise" panel: who gets it, what it writes, and what a refusal looks like. */

const BUSINESS = {
  id: '33333333-3333-4333-8333-333333333333', username: 'zanzibar-coffee', name: 'Zanzibar Coffee',
  category: 'Consulting', description: 'We advise in Lagos.', about: 'A long story about the firm.', location: 'Lagos, Nigeria',
  phone: '09000000000', user_id: 'owner-1', is_listable: true, created_at: '2026-01-01T00:00:00Z',
  brand_color: null, website_sections: null,
};

let viewer: { id: string } | null = null;
let business: Record<string, unknown> = BUSINESS;
let accepted = true;
let written: Record<string, unknown>[] = [];

vi.mock('../lib/supabase', () => {
  const chain = (table: string): any => {
    let updating = false;
    const settle = () => Promise.resolve(updating
      ? { data: accepted ? { id: 'x' } : null, error: null }
      : table === 'businesses' ? { data: business, error: null }
        : table === 'business_services' ? { data: [{ id: 's1', name: 'Advice', content_status: 'owner_confirmed' }], error: null }
          : { data: [], error: null });
    const c: any = new Proxy({}, {
      get: (_t, key) => {
        if (key === 'then') return (ok: any, no: any) => settle().then(ok, no);
        if (key === 'single' || key === 'maybeSingle') return settle;
        if (key === 'update') return (body: Record<string, unknown>) => { updating = true; written.push(body); return c; };
        return () => c;
      },
    });
    return c;
  };
  return { supabase: { from: (t: string) => chain(t), rpc: () => Promise.resolve({ data: null, error: null }) } };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: viewer, session: null, loading: false, signOut: vi.fn() }),
}));

vi.mock('../contexts/CurrencyContext', () => ({
  useCurrency: () => ({
    currency: 'NGN',
    setCurrency: vi.fn(),
    format: (n: number) => `₦${n}`,
    convert: (n: number) => n,
    rate: 1,
  }),
}));

vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

import toast from 'react-hot-toast';
import BusinessWebsite from '../pages/BusinessWebsite';

const open = async () => {
  const view = render(
    <MemoryRouter initialEntries={['/zanzibar-coffee/website']}>
      <Routes><Route path="/:username/website" element={<BusinessWebsite />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
  return view;
};
const sectionIds = (c: HTMLElement) => [...c.querySelectorAll('section[id]')].map((s) => s.id);
const openPanel = async () => {
  const view = await open();
  fireEvent.click(screen.getByRole('button', { name: /customise/i }));
  return view;
};

beforeEach(() => {
  viewer = { id: 'owner-1' }; business = BUSINESS; accepted = true; written = [];
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(toast.error).mockClear();
});

describe('customising the digital website', () => {
  it.each([
    ['a visitor', null, BUSINESS],
    ['another account', { id: 'someone-else' }, BUSINESS],
    ['anyone on an unclaimed listing', { id: 'owner-1' }, { ...BUSINESS, user_id: null }],
    ['an owner before the database can store it', { id: 'owner-1' }, { ...BUSINESS, brand_color: undefined, website_sections: undefined }],
  ])('is not offered to %s', async (_who, user, row) => {
    viewer = user;
    business = JSON.parse(JSON.stringify(row));
    await open();
    expect(screen.queryByRole('button', { name: /customise/i })).toBeNull();
  });

  it('shows a colour and an order at once, and saves only what changed', async () => {
    const { container } = await openPanel();
    expect(sectionIds(container)).toEqual(['services', 'about', 'contact']);

    fireEvent.click(screen.getByRole('button', { name: 'Purple' }));
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--bp')).toBe('#6a2c8f');
    fireEvent.click(screen.getByRole('button', { name: 'Move About up' }));
    expect(sectionIds(container)).toEqual(['about', 'services', 'contact']);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull());
    expect(Object.keys(written[0]).sort()).toEqual(['brand_color', 'website_sections']);
    expect(written[0].brand_color).toBe('#6a2c8f');
    expect(sectionIds(container)).toEqual(['about', 'services', 'contact']);
  });

  it('says a refused save was not saved, and keeps the choices on screen', async () => {
    accepted = false;
    await openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Green' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Green' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('puts the page back when the owner cancels', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container } = await openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Move About up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(ask).toHaveBeenCalled();
    expect(sectionIds(container)).toEqual(['services', 'about', 'contact']);
    expect(written).toEqual([]);
    ask.mockRestore();
  });
});
