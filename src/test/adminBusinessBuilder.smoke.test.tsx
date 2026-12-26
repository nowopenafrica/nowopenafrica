import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
const lib = vi.hoisted(() => ({
  openBuilder: vi.fn(), loadBuilder: vi.fn(), startReading: vi.fn(), makeCollection: vi.fn(), keepPicture: vi.fn(), updateItem: vi.fn(), rejectItem: vi.fn(), rewriteField: vi.fn(),
  findLinkedMedia: vi.fn(), setSupplied: vi.fn(async () => {}),
}));
const media = vi.hoisted(() => ({
  publishItem: vi.fn(), unpublishItem: vi.fn(), signedPictures: vi.fn(async () => ({})), addFile: vi.fn(), addLink: vi.fn(), addNote: vi.fn(), removeSource: vi.fn(), addFromLink: vi.fn(), stillFrom: vi.fn(),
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

  const site = { ...data([]).sources[0], id: 'w', kind: 'website' as const, label: 'shop.example', url: 'https://shop.example/', storage_path: null, read_path: null };
  const pic = (n: string, extra: object = {}) => ({ kind: 'image' as const, url: `https://shop.example/${n}.jpg`, file: `https://shop.example/${n}.jpg`, thumb: null, alt: n, hint: null, pass: '', ...extra });

  it('takes only the ticked photos from a website, each to its place, and keeps a failed one ticked', async () => {
    lib.loadBuilder.mockResolvedValue({ ...data([]), sources: [site, { ...site, id: 'x', kind: 'image' as const, url: 'https://shop.example/old.jpg' }] });
    lib.findLinkedMedia.mockResolvedValue([pic('brand', { hint: 'logo' }), pic('front'), pic('skip'), pic('old')]);
    media.addFromLink.mockReset().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('The site does not let us copy this file.'));
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Get photos and videos from shop.example' }));
    const box = within(await screen.findByRole('dialog', { name: 'Photos and videos from shop.example' }));
    expect(await box.findByRole('button', { name: 'Photo: old' })).toBeDisabled();
    await userEvent.click(box.getByRole('button', { name: 'Photo: brand' }));
    expect(box.getByLabelText('Where brand goes')).toHaveValue('logo');
    await userEvent.click(box.getByRole('button', { name: 'Photo: front' }));
    await userEvent.selectOptions(box.getByLabelText('Where front goes'), 'cover');
    await userEvent.click(box.getByRole('button', { name: 'Add chosen' }));
    expect(await box.findByText(/does not let us copy/)).toBeInTheDocument();
    expect(media.addFromLink.mock.calls.map(([se, m]) => [se, m.url, m.place])).toEqual([['se', 'https://shop.example/brand.jpg', 'logo'], ['se', 'https://shop.example/front.jpg', 'cover']]);
    expect(box.getByRole('button', { name: 'Photo: front' })).toHaveAttribute('aria-pressed', 'true');
    expect(box.getByRole('button', { name: 'Photo: brand' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('offers Instagram posts as gallery links only until the business has agreed', async () => {
    lib.loadBuilder.mockResolvedValue({ ...data([]), sources: [{ ...site, kind: 'instagram' as const, label: '@shop', url: 'https://www.instagram.com/shop/' }] });
    lib.findLinkedMedia.mockResolvedValue([pic('cake', { kind: 'embed', url: 'https://www.instagram.com/p/AAAAAA/', file: null })]);
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Get photos and videos from @shop' }));
    const box = within(await screen.findByRole('dialog'));
    await userEvent.click(await box.findByRole('button', { name: 'Linked post: cake' }));
    expect(within(box.getByLabelText('Where cake goes')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Gallery video']);
    await userEvent.click(box.getByRole('checkbox', { name: /has agreed to NowOpen using/ }));
    expect(lib.setSupplied).toHaveBeenCalledWith('se', true);
  });

  it('adds a photo or video from its own link, to the chosen place', async () => {
    lib.loadBuilder.mockResolvedValue(data([]));
    media.addFromLink.mockReset().mockResolvedValue(null);
    open();
    await userEvent.type(await screen.findByLabelText('Any other link'), 'https://cdn.example/a.jpg');
    await userEvent.selectOptions(screen.getByLabelText('Where the photo or video goes'), 'product');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add' }).find((b) => b.closest('form')?.querySelector('[aria-label="Any other link"]'))!);
    expect(media.addFromLink).toHaveBeenCalledWith('se', { url: 'https://cdn.example/a.jpg', place: 'product' });
  });

  it('opens the picker on any other page, and never adds that page as the business\'s own website', async () => {
    lib.loadBuilder.mockResolvedValue(data([]));
    media.addLink.mockClear();
    media.addFromLink.mockReset().mockRejectedValueOnce(new Error('That link opens a page, not a photo or video. Open the picture on its own.'));
    lib.findLinkedMedia.mockReset().mockResolvedValue([pic('cake')]);
    open();
    await userEvent.type(await screen.findByLabelText('Any other link'), 'https://market.example/shop');
    await userEvent.selectOptions(screen.getByLabelText('Where the photo or video goes'), 'product');
    await userEvent.type(screen.getByLabelText('Any other link'), '{Enter}');
    const box = within(await screen.findByRole('dialog', { name: 'Photos and videos from market.example/shop' }));
    await userEvent.click(await box.findByRole('button', { name: 'Photo: cake' }));
    expect(box.getByLabelText('Where cake goes')).toHaveValue('product');
    expect(lib.findLinkedMedia).toHaveBeenCalledTimes(1);
    expect(lib.findLinkedMedia).toHaveBeenCalledWith('se', expect.objectContaining({ id: undefined, url: 'https://market.example/shop' }));
    expect(media.addLink).not.toHaveBeenCalled();
  });

  it('never offers a video as a logo or product', async () => {
    lib.loadBuilder.mockResolvedValue({ ...data([item({ kind: 'gallery', field: null, value: { image_source: 'v', caption: 'Tour' }, source_ids: ['v'] })]), sources: [{ ...site, id: 'v', kind: 'video' as const, label: 'tour.mp4', storage_path: 'se/v.mp4' }] });
    open();
    await userEvent.click(await screen.findByRole('button', { name: /^Gallery/ }));
    const places = within(await screen.findByLabelText(/Use video as/)).getAllByRole('option').map((o) => (o as HTMLOptionElement).value);
    expect(places).toEqual(['gallery', 'cover', 'project']);
    expect(screen.getByRole('button', { name: 'Make a picture from this moment' })).toBeInTheDocument();
  });

  it('offers the Instagram profile picture as the logo, though it shares the account link', async () => {
    const d = data([]);
    lib.loadBuilder.mockResolvedValue({ ...d, session: { ...d.session, supplied_by_business: true }, sources: [{ ...site, kind: 'instagram' as const, label: '@shop', url: 'https://www.instagram.com/shop/' }] });
    lib.findLinkedMedia.mockResolvedValue([pic('Profile picture', { url: 'https://www.instagram.com/shop/', hint: 'logo' })]);
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Get photos and videos from @shop' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Photo: Profile picture' }));
    expect(screen.getByLabelText('Where Profile picture goes')).toHaveValue('logo');
  });
});
