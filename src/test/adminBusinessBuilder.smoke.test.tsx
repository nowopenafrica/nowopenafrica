import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
const lib = vi.hoisted(() => ({
  openBuilder: vi.fn(), loadBuilder: vi.fn(), startReading: vi.fn(), makeCollection: vi.fn(), keepPicture: vi.fn(), updateItem: vi.fn(), rejectItem: vi.fn(), rewriteField: vi.fn(),
}));
const media = vi.hoisted(() => ({
  publishItem: vi.fn(), unpublishItem: vi.fn(), signedPictures: vi.fn(async () => ({})), addFile: vi.fn(), addLink: vi.fn(), addNote: vi.fn(), removeSource: vi.fn(),
}));
vi.mock('../lib/businessBuilder', async (orig) => ({ ...(await orig<typeof import('../lib/businessBuilder')>()), ...lib }));
vi.mock('../lib/builderMaterials', () => media);

import AdminBusinessBuilder from '../pages/AdminBusinessBuilder';
import type { BuilderData, BuilderItem } from '../lib/businessBuilder';

const item = (p: Partial<BuilderItem>): BuilderItem => ({
  id: 'i1', kind: 'field', field: 'tagline', value: { value: 'Food like home' }, origin: 'found', source_ids: ['s1'], evidence: 'Food like home',
  confidence: 90, needs_choice: false, note: '', alternatives: [], status: 'pending', edited: false, typed: false, base: null, applied: null, ...p,
});
const data = (items: BuilderItem[]): BuilderData => ({
  business: { id: 'b1', name: 'Mama Put', tagline: 'Old line' },
  session: { id: 'se', business_id: 'b1', owner_id: null, supplied_by_business: false, message: null, reading_until: null, drafted_at: '2026-12-25' },
  sources: [{ id: 's1', session_id: 'se', width: null, height: null, thumb: null, keep_both: false, derived_from: null, kind: 'image', label: 'flyer.jpg', storage_path: 'a', read_path: 'b', url: null, input_text: null, status: 'read', error: null, model: null, reading: null }],
  items, counts: { services: 0, products: 0, projects: 0, gallery: 0 }, page: { services: [], products: [], projects: [], gallery: [] },
});
const open = () => render(
  <MemoryRouter initialEntries={['/admin/builder/b1']}>
    <Routes><Route path="/admin/builder/:businessId" element={<AdminBusinessBuilder />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  vi.clearAllMocks();
  lib.openBuilder.mockResolvedValue('se');
  media.publishItem.mockResolvedValue({ ok: true });
});

describe('AdminBusinessBuilder', () => {
  it('says why a claimed listing cannot open, and shows no controls', async () => {
    lib.openBuilder.mockRejectedValue(new Error('This listing is claimed or has a claim waiting.'));
    open();
    expect(await screen.findByText(/claimed or has a claim waiting/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows where a detail came from and what approving replaces, then approves only that item', async () => {
    lib.loadBuilder.mockResolvedValue(data([item({}), item({ id: 'i2', field: 'description', origin: 'written', evidence: '', value: { value: 'A kitchen.' } })]));
    open();
    const card = await screen.findByRole('article', { name: 'Tagline' });
    expect(within(card).getByText('Found in your materials')).toBeInTheDocument();
    expect(within(card).getByText(/flyer.jpg/)).toBeInTheDocument();
    expect(within(card).getByText('Old line')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Short description' })).getByText('Written by AI')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: /Approve/ }));
    await waitFor(() => expect(media.publishItem).toHaveBeenCalledTimes(1));
    expect(media.publishItem.mock.calls[0][0].id).toBe('i1');
  });

  it('will not approve until the admin has chosen between two values', async () => {
    lib.loadBuilder.mockResolvedValue(data([item({ needs_choice: true, note: 'Your materials disagree.', alternatives: [{ value: 'Taste of Lagos', source_id: 's1' }] })]));
    open();
    const card = await screen.findByRole('article', { name: 'Tagline' });
    expect(within(card).getByRole('button', { name: /Approve/ })).toBeDisabled();
    await userEvent.click(within(card).getByRole('button', { name: /Taste of Lagos/ }));
    expect(lib.updateItem).toHaveBeenCalledWith('i1', { value: 'Taste of Lagos' }, undefined);
  });

  it('tells the admin when the page changed since the draft', async () => {
    lib.loadBuilder.mockResolvedValue(data([item({})]));
    media.publishItem.mockResolvedValue({ ok: false, reason: 'changed' });
    open();
    await userEvent.click(within(await screen.findByRole('article', { name: 'Tagline' })).getByRole('button', { name: /Approve/ }));
    expect(await screen.findByText(/changed on the page after the draft/)).toBeInTheDocument();
  });

  it('counts synced Instagram posts instead of drawing empty picture boxes', async () => {
    const d = data([]);
    d.page.gallery = [{ id: 'g1', image_url: 'https://www.instagram.com/reel/abc/', caption: null }, { id: 'g2', image_url: 'https://x.supabase.co/a.webp', caption: 'Shop' }];
    lib.loadBuilder.mockResolvedValue(d);
    open();
    expect(await screen.findByText(/1 Instagram post on the live page/)).toBeInTheDocument();
    expect(screen.getByAltText('Shop')).toBeInTheDocument();
  });

  const photo = (id: string, extra: object = {}) => ({
    ...data([]).sources[0], id, label: `${id}.jpg`, width: 1200, height: 800,
    reading: { text: '', image: { role: 'portfolio', subject: `cake ${id}`, confidence: 1 }, namesBusiness: null, dropped: [] }, ...extra,
  });

  it('makes a collection from chosen pictures, cover first, and needs a name', async () => {
    lib.loadBuilder.mockResolvedValue({ ...data([]), sources: [photo('a'), photo('b'), photo('c')] });
    open();
    await userEvent.click(await screen.findByRole('button', { name: /Portfolio/ }));
    await userEvent.click(screen.getByRole('button', { name: /New collection/ }));
    await userEvent.click(screen.getByRole('button', { name: 'cake b' }));
    await userEvent.click(screen.getByRole('button', { name: 'cake a' }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Collection name'), 'Wedding cakes');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(lib.makeCollection).toHaveBeenCalledWith('se', 'Wedding cakes', ['b', 'a']);
  });

  it('says when a picture repeats another, and lets the admin keep both', async () => {
    const thumb = '0a'.repeat(768);
    lib.loadBuilder.mockResolvedValue({ ...data([]), sources: [photo('big', { thumb, width: 2400, height: 1600 }), photo('small', { thumb })] });
    open();
    expect(await screen.findByText(/Same picture as big.jpg/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use both' }));
    expect(lib.keepPicture).toHaveBeenCalledWith('small', true);
  });
});
