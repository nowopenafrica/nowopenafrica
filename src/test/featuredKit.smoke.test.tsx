import { describe, it, vi, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const BIZ = '08d254cf-cace-465e-a05f-d9ce1aa74e65';
const REEL = 'https://abc.supabase.co/storage/v1/object/public/social-media/brand/spotlight-reels/p.mp4';
const STILL = 'https://abc.supabase.co/storage/v1/object/public/social-media/brand/spotlight-reels/p.jpg';

const state = vi.hoisted(() => ({ kit: [] as unknown[], rpcError: false, business: null as unknown }));

vi.mock('../lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(async () => ({ data: state.business, error: null }));
  return {
    supabase: {
      from: vi.fn(() => chain),
      rpc: vi.fn(async () => (state.rpcError ? { data: null, error: { message: 'missing' } } : { data: state.kit, error: null })),
    },
  };
});

vi.mock('../lib/telemetry', () => ({ track: vi.fn() }));

import FeaturedKit from '../pages/FeaturedKit';

function renderAt(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/featured/${id}`]}>
      <Routes>
        <Route path="/featured/:id" element={<FeaturedKit />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FeaturedKit page', () => {
  beforeEach(() => {
    state.kit = [];
    state.rpcError = false;
    state.business = { id: BIZ, name: 'Temple Muse', username: 'temple-muse' };
  });

  it('shows the video, save links, captions and the tag', async () => {
    state.kit = [{ project_id: 'p1', title: 'Temple Muse', instagram_handle: 'templemuse', approved_at: '2026-12-01', reel_url: REEL, still_url: STILL }];
    renderAt(BIZ);
    expect(await screen.findByRole('heading', { name: 'Temple Muse is featured' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Save the video/ })).toHaveAttribute('href', `${REEL}?download=temple-muse-nowopen-spotlight-story.mp4`);
    expect(screen.getByRole('link', { name: /Save the photo/ })).toBeInTheDocument();
    expect(screen.getAllByText(/@nowopenafrica/).length).toBeGreaterThan(0);
    expect(screen.getByText('https://www.nowopenafrica.com/temple-muse')).toBeInTheDocument();
  });

  it('says plainly when no Spotlight is ready', async () => {
    renderAt(BIZ);
    expect(await screen.findByRole('heading', { name: /Spotlight isn't ready yet/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Save the video/ })).toBeNull();
  });

  it('reports a failed read instead of saying there is nothing', async () => {
    state.rpcError = true;
    renderAt(BIZ);
    expect(await screen.findByText(/could not load your Spotlight/i)).toBeInTheDocument();
  });

  it('handles a malformed id without querying', async () => {
    renderAt('not-a-uuid');
    expect(await screen.findByRole('heading', { name: /couldn't find that business/ })).toBeInTheDocument();
  });
});
