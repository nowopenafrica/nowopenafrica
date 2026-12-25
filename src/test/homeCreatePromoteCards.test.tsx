import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { CurrencyProvider } from '../contexts/CurrencyContext';
import ListingExplorer from '../components/home/ListingExplorer';
import { designCategory, drawShowcase, showcaseable } from '../lib/create/showcase';
import { BANK_DESIGNS } from '../lib/create/templateBankData';
import type { Advertisement, MediaService } from '../types';

/*
 * MEASURED 2026-12-25 on www.nowopenafrica.com:
 *
 *  - Ad Placements showed 30 cards, all with one stock picture of an audio
 *    waveform. The read took the newest 30 placements and none has a photo;
 *    59 placements with photos of the real site sat further down.
 *  - Creative Services showed 18 invented studios with 4.4 to 4.9 ratings,
 *    under a line saying NowOpen never invents businesses or ratings. The
 *    rows are flagged is_sample; this page did not filter on it.
 */
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const HOME = strip(readFileSync('src/pages/Home.tsx', 'utf8'));

const board = (over: Record<string, unknown>) => ({
  id: 'a1', title: 'Airport Road board', type: 'Billboard', status: 'open',
  location: 'Abuja, Nigeria', description: 'd', ...over,
} as unknown as Advertisement);

const mount = (props: Partial<React.ComponentProps<typeof ListingExplorer>>) => render(
  <MemoryRouter>
    <CurrencyProvider>
      <ListingExplorer businesses={[]} adverts={[]} mediaServices={[]} pageSize={16} {...props} />
    </CurrencyProvider>
  </MemoryRouter>,
);
const grid = () => document.getElementById('explorer-grid')!;

describe('homepage reads', () => {
  it('never reads sample creative services, in the cards or the count', () => {
    const reads = HOME.match(/(?:from|q)\('media_services'\)[^\n]*/g) ?? [];
    expect(reads.length).toBeGreaterThan(0);
    for (const r of reads) expect(r).toContain(".eq('is_sample', false)");
  });

  it('asks for placements that have a photo, not only the newest', () => {
    expect(HOME).toMatch(/from\('advertisements'\)[\s\S]{0,200}\.not\('image_url', 'is', null\)/);
  });
});

describe('placement cards', () => {
  it('shows no picture for a placement without one, rather than a stock one', () => {
    mount({ adverts: [board({ image_url: null })] });
    fireEvent.click(screen.getByRole('tab', { name: 'Ad Placements' }));
    expect(within(grid()).getByText('Airport Road board')).toBeInTheDocument();
    expect(grid().querySelector('img')).toBeNull();
  });

  it('shows the photo of the site when there is one', () => {
    mount({ adverts: [board({ image_url: 'https://res.cloudinary.com/x/board.jpg' })] });
    fireEvent.click(screen.getByRole('tab', { name: 'Ad Placements' }));
    expect(within(grid()).getByAltText('Airport Road board')).toHaveAttribute('src', 'https://res.cloudinary.com/x/board.jpg');
  });

  it('does not put a shop\'s "Open" badge on a billboard', () => {
    mount({ adverts: [board({})] });
    fireEvent.click(screen.getByRole('tab', { name: 'Ad Placements' }));
    expect(within(grid()).queryByText(/^open/i)).not.toBeInTheDocument();
  });
});

describe('Create cards', () => {
  const designs = drawShowcase(BANK_DESIGNS, 12);

  it('shows real Create designs that open in Studio', () => {
    mount({ designs });
    fireEvent.click(screen.getByRole('tab', { name: 'Create Designs' }));
    const links = within(grid()).getAllByRole('link');
    expect(links).toHaveLength(12);
    expect(links[0]).toHaveAttribute('href', `/media/studio?bank=${designs[0].id}`);
  });

  it('hides Creative Services while no real provider is listed', () => {
    mount({ designs });
    expect(screen.queryByRole('tab', { name: 'Creative Services' })).not.toBeInTheDocument();
  });

  it('shows a rating on a service only when somebody reviewed it', () => {
    const service = { id: 's1', title: 'Real Studio', service_type: 'Branding', rating: 4.8, review_count: 0 };
    mount({ mediaServices: [service as unknown as MediaService] });
    fireEvent.click(screen.getByRole('tab', { name: 'Creative Services' }));
    expect(within(grid()).queryByText('4.8')).not.toBeInTheDocument();
  });

  it('draws distinct, showable designs, each with a plain category', () => {
    const drawn = drawShowcase(BANK_DESIGNS, 60);
    expect(new Set(drawn.map((d) => d.id)).size).toBe(60);
    expect(drawn.every(showcaseable)).toBe(true);
    for (const d of BANK_DESIGNS) expect(designCategory(d)).not.toMatch(/^\d\d|·|\(|continued|core set/i);
  });
});
