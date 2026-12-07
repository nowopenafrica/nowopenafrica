import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const health = vi.fn();
const search = vi.fn();

vi.mock('../../lib/studio/stockAssets', async () => {
  const actual = await vi.importActual<typeof import('../../lib/studio/stockAssets')>('../../lib/studio/stockAssets');
  return { ...actual, stockHealth: () => health(), searchStock: (q: unknown) => search(q) };
});

import StockAssetBrowser from './StockAssetBrowser';

const ON = { configured: true, searchEnabled: true, enabledKinds: ['photo', 'vector', 'psd', 'icon', 'video'], showPremium: false, insertEnabled: false };

const asset = (id: string, premium = false) => ({
  provider: 'magnific', id, kind: 'photo', title: `Asset ${id}`, previewUrl: `https://img.example/${id}.jpg`,
  previewWidth: 600, previewHeight: 400, motionPreviewUrl: null, pageUrl: `https://www.freepik.com/${id}`,
  premium, creatorName: 'Ada', creatorUrl: null, licenceUrl: null, durationSeconds: null,
});

beforeEach(() => {
  health.mockReset();
  search.mockReset();
});

describe('StockAssetBrowser', () => {
  it('says plainly when search is not set up, and searches nothing', async () => {
    health.mockResolvedValue({ ...ON, configured: false, searchEnabled: false });
    render(<StockAssetBrowser onClose={() => {}} />);
    expect(await screen.findByText(/not set up on this site yet/)).toBeTruthy();
    expect(search).not.toHaveBeenCalled();
  });

  it('searches free content only, shows results, and offers no add button', async () => {
    health.mockResolvedValue(ON);
    search.mockResolvedValue({ ok: true, assets: [asset('1'), asset('2', true)], page: 1, lastPage: 1, total: 2 });
    render(<StockAssetBrowser onClose={() => {}} />);
    expect(await screen.findByText(/Preview only for now/)).toBeTruthy();
    // Premium is not offered when the admin hides it.
    expect(screen.queryByText('Include premium')).toBeNull();

    fireEvent.change(screen.getByLabelText('Search stock assets'), { target: { value: 'lagos market' } });
    fireEvent.submit(screen.getByLabelText('Search stock assets').closest('form')!);

    await waitFor(() => expect(search).toHaveBeenCalledWith(expect.objectContaining({ kind: 'photo', term: 'lagos market', licence: 'free' })));
    expect(await screen.findByLabelText('Asset 1, free. Show details')).toBeTruthy();
    expect(screen.getByLabelText('Asset 2, premium. Show details')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /add/i })).toBeNull();

    fireEvent.click(screen.getByLabelText('Asset 1, free. Show details'));
    expect(screen.getByText('Image by Ada on Freepik')).toBeTruthy();
    expect(screen.getByText('Open on Freepik').closest('a')!.getAttribute('rel')).toContain('noopener');
  });

  it('explains a provider failure', async () => {
    health.mockResolvedValue(ON);
    search.mockResolvedValue({ ok: false, reason: 'rate_limited' });
    render(<StockAssetBrowser onClose={() => {}} />);
    fireEvent.click(await screen.findByText('Lagos street food'));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Too many searches in a minute. Wait a moment and try again.');
  });

  it('does not send an empty video search', async () => {
    health.mockResolvedValue(ON);
    render(<StockAssetBrowser onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Videos' }));
    fireEvent.submit(screen.getByLabelText('Search stock assets').closest('form')!);
    expect(await screen.findByText('Type what the video should show.')).toBeTruthy();
    expect(search).not.toHaveBeenCalled();
  });
});
