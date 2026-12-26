import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

/** The "Open Digital Website" page: what a visitor gets in each kind of read. */

const BUSINESS = {
  id: '33333333-3333-4333-8333-333333333333', username: 'zanzibar-coffee', name: 'Zanzibar Coffee',
  category: 'Café & Bakery', description: 'We roast coffee in Lagos and serve it all day.', location: 'Lagos, Nigeria',
  phone: '09000000000', user_id: null as string | null, verified: false, is_listable: true, created_at: '2026-01-01T00:00:00Z',
};

let answers: Record<string, { data: unknown; error: unknown }> = {};

vi.mock('../lib/supabase', () => {
  const chain = (table: string): any => {
    const settle = () => Promise.resolve(answers[table] ?? { data: [], error: null });
    const c: any = new Proxy({}, {
      get: (_t, key) => {
        if (key === 'then') return (ok: any, no: any) => settle().then(ok, no);
        if (key === 'single' || key === 'maybeSingle') return settle;
        return () => c;
      },
    });
    return c;
  };
  return {
    supabase: {
      from: (t: string) => chain(t),
      rpc: () => Promise.resolve({ data: null, error: null }),
      auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
    },
  };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, session: null, loading: false, signOut: vi.fn() }),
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

import BusinessWebsite from '../pages/BusinessWebsite';

function open(path = '/zanzibar-coffee/website') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/:username/website" element={<BusinessWebsite />} />
        <Route path="/:username" element={<p>The profile page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => { answers = { businesses: { data: BUSINESS, error: null } }; });

afterEach(() => vi.unstubAllGlobals());

describe('the digital website', () => {
  it.each([[1600, 900, true], [900, 900, false]])('knows a %ix%i cover\'s layout before it first draws', async (w, h, banner) => {
    vi.stubGlobal('Image', class { naturalWidth = w; naturalHeight = h; onload?: () => void; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
    answers.businesses = { data: { ...BUSINESS, image_url: 'https://example.com/c.jpg' }, error: null };
    const { container } = open();
    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('#top')!.innerHTML.includes('aspect-[21/9]')).toBe(banner);
  });

  it('leads with the business, not with NowOpen, and links back to the profile', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Zanzibar Coffee' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to profile/i })).toHaveAttribute('href', '/zanzibar-coffee');
  });

  it('says so when nobody manages the listing, and stops saying it once somebody does', async () => {
    const first = open();
    await screen.findByRole('heading', { level: 1 });
    expect(first.container.textContent).toMatch(/not yet managed by the owner/i);
    first.unmount();

    answers.businesses = { data: { ...BUSINESS, user_id: 'u1' }, error: null };
    const second = open();
    await screen.findByRole('heading', { level: 1 });
    expect(second.container.textContent).not.toMatch(/not yet managed by the owner/i);
  });

  it('shows no rating, reviews or opening hours that were never given', async () => {
    const { container } = open();
    await screen.findByRole('heading', { level: 1 });
    expect(container.textContent).not.toMatch(/ from \d+ review/);
    expect(container.textContent).not.toMatch(/open now/i);
    expect(container.querySelector('#reviews')).toBeNull();
  });

  it('sets a typed price list out with its lowest price', async () => {
    answers.business_services = {
      data: [{ id: 's1', name: 'Tasting', description: 'SMALL\n₦30k\n2 people\n\nLARGE\n₦90k\n6 people', content_status: 'owner_confirmed' }],
      error: null,
    };
    open();
    expect(await screen.findByText(/from ₦30k/)).toBeInTheDocument();
  });

  it('keeps the business on screen when only its content fails, and says that part failed', async () => {
    answers.business_services = { data: null, error: { message: 'Failed to fetch' } };
    const { container } = open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Zanzibar Coffee' })).toBeInTheDocument();
    expect(container.textContent).toMatch(/could not/i);
  });

  it('offers a retry on a failed read instead of claiming the business does not exist', async () => {
    answers.businesses = { data: null, error: { message: 'Failed to fetch' } };
    open();
    const again = await screen.findByRole('button', { name: /try again/i });
    answers.businesses = { data: BUSINESS, error: null };
    fireEvent.click(again);
    expect(await screen.findByRole('heading', { level: 1, name: 'Zanzibar Coffee' })).toBeInTheDocument();
  });

  it('hands an unknown name to the profile page, which owns the 404', async () => {
    answers.businesses = { data: null, error: null };
    open();
    expect(await screen.findByText('The profile page')).toBeInTheDocument();
  });
});
