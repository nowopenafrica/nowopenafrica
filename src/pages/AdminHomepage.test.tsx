import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { HomepageItemRow, SelectionRow } from '../lib/homepageAdmin';

const rpc = vi.fn();
const invoke = vi.fn();
let items: HomepageItemRow[] = [];
let selection: SelectionRow | null = null;
let runs: { id: number; ran_at: string; ok: boolean; result: null; error: string | null; duration_ms: number }[] = [];

// A thenable query builder: every chained call returns itself, awaiting gives the table's rows.
function from(table: string) {
  const result = table === 'homepage_items' ? { data: items, error: null }
    : table === 'homepage_engine_runs' ? { data: runs, error: null }
    : table === 'homepage_item_stats' ? { data: [{ item_id: 'a', views: 60, clicks: 3 }], error: null }
    : { data: selection, error: null };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'limit', 'eq', 'ilike', 'gte', 'range']) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve(result);
  q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad);
  return q;
}

vi.mock('../lib/supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (t: string) => from(t), functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));
vi.mock('../lib/seo', () => ({ applySeo: () => {} }));

import AdminHomepage from './AdminHomepage';

const RULES = {
  auto_select: true, playlist_size: 8, refresh_minutes: 30, min_score: 20, max_per_business: 1, max_per_category: 2,
  max_sponsored_share: 0.3, mix: { business: 25, campaign: 20, product: 15, opportunity: 15, creative: 10, announcement: 10, editorial: 5 },
  weights: {},
};

const row = (over: Partial<HomepageItemRow>): HomepageItemRow => ({
  id: 'i', family: 'business', source_kind: 'business', source_id: null, business_id: 'b1', template: 'split_discovery',
  media_kind: 'image', media_url: 'https://cdn.example.org/a.jpg', poster_url: null, media_provider: null, media_meta: {},
  logo_url: null, headline: 'H', body: null, cta_label: 'View business', cta_url: '/business/b1', category: null, location: 'Lagos',
  sponsored: false, sponsor_label: null, origin: 'engine', status: 'approved', auto_managed: true, eligible: true,
  ineligible_reason: null, starts_at: null, ends_at: null, pinned_position: null, priority: 0, editorial_weight: 0,
  score: 52, score_reasons: { media: 20, verification: 10, exposure: -4 }, times_selected: 3, last_selected_at: null, review_note: null,
  created_at: '2026-12-12T10:00:00Z', updated_at: '2026-12-12T10:00:00Z', ...over,
});

const renderPage = () => render(<MemoryRouter><AdminHomepage /></MemoryRouter>);

describe('/admin/homepage', () => {
  beforeEach(() => {
    rpc.mockReset();
    invoke.mockReset();
    runs = [{ id: 1, ran_at: new Date(Date.now() - 4 * 60000).toISOString(), ok: true, result: null, error: null, duration_ms: 50 }];
    rpc.mockImplementation((fn: string) => Promise.resolve(fn === 'homepage_rules' ? { data: RULES, error: null } : { data: null, error: null }));
    items = [
      row({ id: 'a', headline: "Dee's Collection" }),
      row({ id: 'b', headline: 'Wedding Memories', family: 'product' }),
      row({ id: 'c', headline: 'Ramadan offer', origin: 'admin', status: 'pending', auto_managed: false }),
      row({ id: 'd', headline: 'Old stock shot', eligible: false, ineligible_reason: 'stock_media' }),
    ];
    selection = {
      id: 's1', item_ids: ['a', 'b'], built_by: 'manual', reason: null,
      created_at: new Date().toISOString(), checked_at: new Date().toISOString(),
      entries: [
        { item_id: 'a', family: 'business', score: 52, pinned: null, why: 'family share' },
        { item_id: 'b', family: 'product', score: 40, pinned: null, why: 'filled by score' },
      ],
      mix_target: { business: 2, product: 1 }, mix_actual: { business: 1, product: 1 },
    };
  });

  it('shows what is on the homepage, in order, with why', async () => {
    renderPage();
    expect(await screen.findByText("Dee's Collection")).toBeInTheDocument();
    expect(screen.getByText(/Business · score 52 · family share · 60 views · 3 clicks · 5\.0% \(14 days\)/)).toBeInTheDocument();
    expect(screen.getByText(/Product · score 40 · filled by score/)).toBeInTheDocument();
    expect(screen.getByText('2 aimed · 1 got')).toBeInTheDocument();
    expect(screen.getByText(/Scheduled every 30 minutes\. Last run 4 min ago/)).toBeInTheDocument();
  });

  it('counts the library from real rows', async () => {
    renderPage();
    await screen.findByText("Dee's Collection");
    const tile = (name: RegExp) => screen.getByText(name).parentElement as HTMLElement;
    expect(within(tile(/^Approved and eligible$/i)).getByText('2')).toBeInTheDocument();
    expect(within(tile(/^Waiting for review$/i)).getByText('1')).toBeInTheDocument();
    expect(within(tile(/^Approved but blocked$/i)).getByText('1')).toBeInTheDocument();
  });

  it('approves a waiting slide through the database function', async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(
      fn === 'homepage_rules' ? { data: RULES, error: null } : fn === 'homepage_set_status' ? { data: 'approved', error: null } : { data: null, error: null }));
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: /library/i }));
    expect(screen.getByText('Ramadan offer')).toBeInTheDocument(); // opens on "waiting for review"
    fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('homepage_set_status', { p_id: 'c', p_action: 'approve', p_note: null }));
    expect(await screen.findByText(/Now approved/)).toBeInTheDocument();
  });

  it('says in plain words why an approved slide is blocked', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: /library/i }));
    fireEvent.click(screen.getByRole('button', { name: /approved but blocked/i }));
    expect(screen.getByText('Stock photos cannot be used on the homepage.')).toBeInTheDocument();
  });

  it('refuses a sponsored slide without a label before calling the database', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /add a slide/i }));
    fireEvent.change(screen.getByLabelText(/^headline/i), { target: { value: 'Big sale' } });
    fireEvent.click(screen.getByLabelText(/paid or sponsored/i));
    fireEvent.click(screen.getByRole('button', { name: /save for review/i }));
    expect(await screen.findByText(/needs a sponsor label, for example/i)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('homepage_save_item', expect.anything());
  });

  it('saves a new slide for review with the recognised media', async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(
      fn === 'homepage_rules' ? { data: RULES, error: null } : fn === 'homepage_save_item' ? { data: 'new-id', error: null } : { data: null, error: null }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /add a slide/i }));
    fireEvent.change(screen.getByLabelText(/^headline/i), { target: { value: 'Watch the launch' } });
    invoke.mockResolvedValue({ data: {
      ok: true, media_kind: 'embed', media_provider: 'youtube', media_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      poster_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', title: 'Launch film',
      credit: { author: 'NowOpen Africa', author_url: null, provider: 'YouTube' }, aspect: '16:9', width: 200, height: 113,
      duration_s: null, content_type: null, bytes: null, notes: [],
    }, error: null });
    fireEvent.change(screen.getByLabelText(/^image or video$/i), { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    fireEvent.click(screen.getByRole('button', { name: /read link/i }));
    expect(await screen.findByText(/muted youtube embed \(16:9\)/i)).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith('homepage-ingest', { body: { url: 'https://youtu.be/dQw4w9WgXcQ' } });
    expect(screen.getByText(/Credit: NowOpen Africa on YouTube/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /use its title/i }));
    expect(screen.getByLabelText(/^headline/i)).toHaveValue('Launch film');
    fireEvent.change(screen.getByLabelText(/^headline/i), { target: { value: 'Watch the launch' } });
    fireEvent.click(screen.getByRole('button', { name: /save for review/i }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('homepage_save_item', { p: expect.objectContaining({
      headline: 'Watch the launch', media_kind: 'embed', media_provider: 'youtube', template: 'cinematic_video', origin: 'admin',
      media_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', poster_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
      source_url: 'https://youtu.be/dQw4w9WgXcQ',
      media_meta: expect.objectContaining({ aspect: '16:9', source_title: 'Launch film', credit: expect.objectContaining({ provider: 'YouTube' }) }),
    }) }));
    expect(rpc).not.toHaveBeenCalledWith('homepage_set_status', expect.anything());
  });

  it('drafts a slide from a brand page, needs the rights box, and only saves it for review', async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve(
      fn === 'homepage_rules' ? { data: RULES, error: null } : fn === 'homepage_save_item' ? { data: 'brand-id', error: null } : { data: null, error: null }));
    invoke.mockResolvedValue({ data: {
      ok: true, page_url: 'https://acme.example/', domain: 'acme.example',
      name: { value: 'Acme Shoes', source: 'open_graph' }, description: { value: 'Handmade in Lagos.', source: 'meta' },
      images: [{ value: 'https://acme.example/a.jpg', source: 'open_graph' }, { value: 'https://acme.example/b.jpg', source: 'twitter' }],
      logo: { value: 'https://acme.example/logo.png', source: 'structured_data' }, video: null,
      location: { value: 'Lagos, NG', source: 'structured_data' }, theme_color: null, same_as: [], notes: [],
    }, error: null });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /add a slide/i }));
    fireEvent.change(screen.getByPlaceholderText('https://brand.com'), { target: { value: 'https://acme.example/' } });
    fireEvent.click(screen.getByRole('button', { name: /read site/i }));
    expect(await screen.findByText(/Name from its share card/)).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith('homepage-ingest', { body: { url: 'https://acme.example/', action: 'brand' } });
    expect(screen.getByLabelText(/^headline/i)).toHaveValue('Acme Shoes');
    expect(screen.queryByRole('button', { name: /save and approve/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /save for review/i }));
    expect(await screen.findByText(/Confirm the brand has agreed/)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('homepage_save_item', expect.anything());
    fireEvent.click(screen.getAllByRole('button', { pressed: false })[0]); // the second image
    fireEvent.click(screen.getByRole('checkbox', { name: /brand has agreed/i }));
    fireEvent.click(screen.getByRole('button', { name: /save for review/i }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('homepage_save_item', { p: expect.objectContaining({
      headline: 'Acme Shoes', body: 'Handmade in Lagos.', origin: 'external_url', source_kind: 'external_url',
      media_url: 'https://acme.example/b.jpg', media_kind: 'image', logo_url: 'https://acme.example/logo.png', location: 'Lagos, NG',
      cta_url: 'https://acme.example/', source_url: 'https://acme.example/', sponsored: false,
      media_meta: expect.objectContaining({ brand_page: 'https://acme.example/', rights_confirmed_at: expect.any(String) }),
    }) }));
    expect(rpc).not.toHaveBeenCalledWith('homepage_set_status', expect.anything());
  });

  it('says why a brand site was not read', async () => {
    invoke.mockResolvedValue({ data: { ok: false, reason: 'This site’s robots.txt asks automated readers not to read that page, so NowOpen will not.' }, error: null });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /add a slide/i }));
    fireEvent.change(screen.getByPlaceholderText('https://brand.com'), { target: { value: 'https://acme.example/' } });
    fireEvent.click(screen.getByRole('button', { name: /read site/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/robots\.txt asks/);
  });

  it('shows why a link was refused', async () => {
    invoke.mockResolvedValue({ data: { ok: false, reason: 'The owner of this YouTube video does not allow it to be embedded on other sites.' }, error: null });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /add a slide/i }));
    fireEvent.change(screen.getByLabelText(/^image or video$/i), { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    fireEvent.click(screen.getByRole('button', { name: /read link/i }));
    expect(await screen.findByText(/does not allow it to be embedded/)).toBeInTheDocument();
  });

  it('will not save a mix that does not add up to 100', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('tab', { name: /rules/i }));
    const business = screen.getByText('Business', { selector: 'span' }).parentElement!.querySelector('input')!;
    fireEvent.change(business, { target: { value: '30' } });
    expect(screen.getByText(/Total 105/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save rules/i })).toBeDisabled();
  });

  it('says the page is for admins when the database refuses', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Admins only' } });
    renderPage();
    expect(await screen.findByText(/is for NowOpen admins/)).toBeInTheDocument();
  });
});
