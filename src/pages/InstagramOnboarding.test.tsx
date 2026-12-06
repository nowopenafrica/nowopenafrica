import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.fn();
const invoke = vi.fn();
vi.mock('../lib/supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a), functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));
vi.mock('../lib/seo', () => ({ applySeo: () => {} }));

import InstagramOnboarding from './InstagramOnboarding';

const renderPage = () => render(<MemoryRouter><InstagramOnboarding /></MemoryRouter>);
const type = (v: string) => fireEvent.change(screen.getByLabelText(/business name, brand or instagram handle/i), { target: { value: v } });

describe('/instagram search', () => {
  beforeEach(() => { rpc.mockReset(); invoke.mockReset(); });

  it('shows NowOpen matches for a business name as you type', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'b1', name: 'Mega Chicken', username: 'megachicken', location: 'Lagos', claim_status: null, instagram: null, matched: 'name', matched_text: null }], error: null });
    renderPage();
    type('mega chicken');
    expect(await screen.findByText('Mega Chicken')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('search_business_suggestions', { p_q: 'mega chicken', p_limit: 8 });
    expect(screen.getByRole('link', { name: /open the listing/i })).toHaveAttribute('href', '/business/megachicken');
    expect(invoke).not.toHaveBeenCalled(); // typing never spends Instagram quota
  });

  it('checks Instagram on Search and says what happens to each account', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    invoke.mockResolvedValue({ data: { ok: true, checked: ['tastyhub', 'tastyhubng'], accounts: [
      { handle: 'tastyhub', name: 'Tasty Hub', biography: 'Lagos kitchen', followersCount: 1200, status: 'queued', listing: null },
      { handle: 'tastyhubng', name: 'Tasty Hub NG', biography: '', followersCount: 50, status: 'listed', listing: { id: 'x', name: 'Tasty Hub NG', username: 'tastyhubng' } },
    ] }, error: null });
    renderPage();
    type('Tasty Hub');
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('instagram-intake', { body: { action: 'find', q: 'Tasty Hub' } }));
    expect(await screen.findByText(/within about 15 minutes/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /on nowopen: open it/i })).toHaveAttribute('href', '/business/tastyhubng');
    expect(screen.getAllByRole('button', { name: /add it now/i })).toHaveLength(1);
  });

  it('files an account straight away with "add it now"', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    invoke
      .mockResolvedValueOnce({ data: { ok: true, checked: ['tastyhub'], accounts: [{ handle: 'tastyhub', name: 'Tasty Hub', biography: '', status: 'queued', listing: null }] }, error: null })
      .mockResolvedValueOnce({ data: { ok: true, reason: 'Sent for review.' }, error: null });
    renderPage();
    type('@tastyhub');
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /add it now/i }));
    expect(await screen.findByText('Sent for review.')).toBeInTheDocument();
    expect(invoke).toHaveBeenLastCalledWith('instagram-intake', { body: { handle: 'tastyhub' } });
  });

  it('does not guess Instagram usernames from a phone number', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    renderPage();
    type('0801 234 5678');
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(invoke).not.toHaveBeenCalled();
  });
});
