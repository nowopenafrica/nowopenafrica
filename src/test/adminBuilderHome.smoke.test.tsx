import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
const q = vi.hoisted(() => ({
  findBusinesses: vi.fn(), queueBusinesses: vi.fn(), queueSession: vi.fn(), unqueue: vi.fn(), pauseBatch: vi.fn(), loadOverview: vi.fn(), loadReview: vi.fn(),
}));
const media = vi.hoisted(() => ({ publishItem: vi.fn(), signedPictures: vi.fn(async () => ({})), addFile: vi.fn() }));
vi.mock('../lib/builderQueue', async (o) => ({ ...(await o<typeof import('../lib/builderQueue')>()), ...q }));
vi.mock('../lib/builderMaterials', () => media);

import AdminBuilderHome from '../pages/AdminBuilderHome';

const row = (p: object) => ({
  session_id: 's1', business_id: 'b1', name: 'Mama Put', category: 'Restaurant', location: 'Lagos', batch_id: 'x', state: 'done', note: null, next_at: null,
  reading: false, drafted_at: '2026-12-25', finished_at: null, claimed: false, sources: 1, failed: 0, pending: 2, approved: 0, ...p,
});
const overview = (rows: object[]) => ({ daily_limit: 30, started_today: 4, batches: [{ id: 'x', name: 'Lekki food', paused: false, created_at: '' }], rows });
const open = (show = '') => render(<MemoryRouter initialEntries={[`/admin/builder${show}`]}><AdminBuilderHome /></MemoryRouter>);
const item = (id: string, value: string) => ({ id, kind: 'field', field: 'phone', value: { value }, source_ids: ['src'], origin: 'found' });

beforeEach(() => {
  vi.clearAllMocks();
  q.loadOverview.mockResolvedValue(overview([row({})]));
  q.findBusinesses.mockResolvedValue({ total: 2, rows: [
    { id: 'b1', name: 'Mama Put', category: 'Restaurant', location: 'Lagos', website: 'https://a.ng', instagram: null, missing: ['phone'] },
    { id: 'b2', name: 'Bola Cakes', category: 'Bakery', location: 'Ibadan', website: null, instagram: 'bola', missing: [] }] });
  q.queueBusinesses.mockResolvedValue({ batch: 'x', queued: 1, materials: 0, skipped: [{ name: 'Bola Cakes', reason: 'claimed, or a claim is waiting' }] });
  media.publishItem.mockResolvedValue({ ok: true });
});

describe('AdminBuilderHome', () => {
  it('queues exactly the chosen businesses and says what was left out', async () => {
    open();
    await userEvent.click(await screen.findByRole('checkbox', { name: /Mama Put/ }));
    await userEvent.type(screen.getByLabelText('Name this batch'), 'Lekki food');
    await userEvent.click(screen.getByRole('button', { name: 'Draft 1 page' }));
    expect(q.queueBusinesses).toHaveBeenCalledWith(['b1'], 'Lekki food');
    expect(await screen.findByText(/Left out: Bola Cakes \(claimed/)).toBeInTheDocument();
    expect(await screen.findByRole('article', { name: 'Lekki food' })).toBeInTheDocument();
  });

  it('shows why a business failed and retries only that one', async () => {
    q.loadOverview.mockResolvedValue(overview([row({ state: 'failed', drafted_at: null, pending: 0, note: 'The site asks automatic readers to stay away.' }), row({ session_id: 's2', name: 'Bola Cakes' })]));
    open('?show=progress');
    expect(await screen.findByText(/stay away/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry Mama Put' }));
    await waitFor(() => expect(q.queueSession).toHaveBeenCalledTimes(1));
    expect(q.queueSession).toHaveBeenCalledWith('s1');
  });

  it('does not queue a business whose upload failed', async () => {
    media.addFile.mockRejectedValue(new Error('a.jpg could not be opened.'));
    q.loadOverview.mockResolvedValue(overview([row({ state: 'materials', sources: 0, pending: 0, drafted_at: null })]));
    open('?show=progress');
    await userEvent.click(await screen.findByRole('button', { name: 'Add files for Mama Put' }));
    await userEvent.upload(screen.getByLabelText('Files for one business'), new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText(/could not be opened/)).toBeInTheDocument();
    expect(media.addFile.mock.calls[0][0]).toBe('s1');
    expect(q.queueSession).not.toHaveBeenCalled();
  });

  it('publishes nothing until a business is ticked, then only what is on screen for it', async () => {
    const rows = [row({}), row({ session_id: 's2', business_id: 'b2', name: 'Bola Cakes' }), row({ session_id: 's3', name: 'Claimed Co', claimed: true })];
    q.loadOverview.mockResolvedValue(overview(rows));
    q.loadReview.mockImplementation(async (r: { session_id: string }[]) => r.map((x) => ({ row: x, sources: [{ id: 'src', label: 'a.ng' }], ready: [item(`${x.session_id}-1`, `0803 ${x.session_id}`)], rest: 1, otherName: false })));
    open('?show=review');
    const card = await screen.findByRole('article', { name: 'Bola Cakes' });
    expect(within(card).getByText('0803 s2')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Claimed Co' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Approve and publish/ })).toBeNull();
    await userEvent.click(within(card).getByRole('checkbox'));
    expect(screen.getByText('1 detail for 1 business')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Approve and publish/ }));
    expect(await screen.findByText('1 detail published.')).toBeInTheDocument();
    expect(media.publishItem.mock.calls.map((c) => [c[0].id, c[1]])).toEqual([['s2-1', 'b2']]);
  });
});
