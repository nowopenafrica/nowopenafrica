import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
const lib = vi.hoisted(() => ({
  openBuilder: vi.fn(), loadBuilder: vi.fn(), startReading: vi.fn(), makeCollection: vi.fn(), keepPicture: vi.fn(), updateItem: vi.fn(), rejectItem: vi.fn(), rewriteField: vi.fn(),
}));
const media = vi.hoisted(() => ({
  publishItem: vi.fn(), unpublishItem: vi.fn(), signedPictures: vi.fn(async () => ({})), addFile: vi.fn(), addLink: vi.fn(), addNote: vi.fn(), removeSource: vi.fn(), startOver: vi.fn(),
}));
vi.mock('../lib/businessBuilder', async (orig) => ({ ...(await orig<typeof import('../lib/businessBuilder')>()), ...lib }));
vi.mock('../lib/builderMaterials', () => media);

import BusinessAssistant from '../pages/BusinessAssistant';
import type { BuilderData, BuilderItem } from '../lib/businessBuilder';

const item = (p: Partial<BuilderItem>): BuilderItem => ({
  id: 'i1', kind: 'field', field: 'tagline', value: { value: 'Food like home' }, origin: 'found', source_ids: ['s1'], evidence: 'Food like home',
  confidence: 90, needs_choice: false, note: '', alternatives: [], status: 'pending', edited: false, typed: false, base: null, applied: null, ...p,
});
const data = (items: BuilderItem[]): BuilderData => ({
  business: { id: 'b1', name: 'Mama Put', tagline: 'Old line' },
  session: { id: 'se', business_id: 'b1', owner_id: 'u1', supplied_by_business: true, message: null, reading_until: null, drafted_at: '2026-12-25' },
  sources: [{ id: 's1', session_id: 'se', width: null, height: null, thumb: null, keep_both: false, derived_from: null, kind: 'image', label: 'flyer.jpg', storage_path: 'a', read_path: 'b', url: null, input_text: null, status: 'read', error: null, model: null, reading: null }],
  items, counts: { services: 0, products: 0, projects: 0, gallery: 0 }, page: { services: [], products: [], projects: [], gallery: [] },
});
const open = () => render(
  <MemoryRouter initialEntries={['/dashboard/assistant/b1']}>
    <Routes>
      <Route path="/dashboard/assistant/:businessId" element={<BusinessAssistant />} />
      <Route path="/admin/builder/:businessId" element={<p>The admin workspace</p>} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  vi.clearAllMocks();
  lib.openBuilder.mockResolvedValue('se');
  media.publishItem.mockResolvedValue({ ok: true });
});

describe('BusinessAssistant', () => {
  it('speaks to the owner and shows no admin-only wording or links', async () => {
    lib.loadBuilder.mockResolvedValue(data([item({ typed: true })]));
    const { container } = open();
    expect(await screen.findByRole('heading', { name: 'AI assistant for Mama Put' })).toBeInTheDocument();
    expect(screen.getByText('Edited by you')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your businesses' })).toHaveAttribute('href', '/dashboard?tab=businesses');
    expect(container.textContent).not.toMatch(/admin|Ask the business|The business gave us/i);
    expect(container.querySelector('a[href^="/admin"]')).toBeNull();
  });

  it('can improve words already on the page with no materials', async () => {
    lib.loadBuilder.mockResolvedValue({ ...data([]), sources: [] });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Improve tagline' }));
    expect(lib.rewriteField).toHaveBeenCalledWith('se', 'tagline');
    expect(screen.getByRole('button', { name: 'Write short description' })).toBeEnabled();
  });

  it('lists what to add next and takes the owner there', async () => {
    lib.loadBuilder.mockResolvedValue(data([]));
    open();
    const next = within(await screen.findByRole('region', { name: 'What to add next' }));
    await userEvent.click(next.getByRole('button', { name: 'Go to Logo' }));
    expect(screen.getByRole('heading', { name: 'Logo and cover' })).toBeInTheDocument();
  });

  it('asks before clearing the draft for a new update', async () => {
    lib.loadBuilder.mockResolvedValue(data([item({})]));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Start a new update' }));
    expect(media.startOver).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Clear and start' }));
    await waitFor(() => expect(media.startOver).toHaveBeenCalledWith('se'));
  });

  it('sends an admin on an unclaimed listing to the admin workspace', async () => {
    const d = data([]);
    d.session.owner_id = null;
    lib.loadBuilder.mockResolvedValue(d);
    open();
    expect(await screen.findByText('The admin workspace')).toBeInTheDocument();
  });

  it('tells someone who is not the owner why it will not open', async () => {
    lib.openBuilder.mockRejectedValue(new Error('Only the owner of this business can do that.'));
    open();
    expect(await screen.findByText(/Only the owner/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your dashboard' })).toBeInTheDocument();
  });
});
