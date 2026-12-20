import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/* Two published video templates (one with its still) and one draft, as the database would say. */
const rows = vi.hoisted(() => ({
  data: [
    { slug: 'opening-day-story', status: 'published', thumbnail_url: 'https://example.test/thumb/opening-day-story.webp' },
    { slug: 'flash-sale-story', status: 'published', thumbnail_url: null },
    { slug: 'product-spotlight', status: 'draft', thumbnail_url: null },
  ] as Record<string, unknown>[],
}));
vi.mock('../../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ limit: async () => ({ data: rows.data, error: null }) }) }) },
}));

import TemplateLibraryPanel from './TemplateLibraryPanel';
import { BANK_DESIGNS } from '../../lib/create/templateBankData';

afterEach(cleanup);

const setup = (initialTab: 'design' | 'video' = 'design') => {
  const onDesign = vi.fn(); const onVideo = vi.fn(); const onClose = vi.fn();
  render(<TemplateLibraryPanel initialTab={initialTab} onDesign={onDesign} onVideo={onVideo} onClose={onClose} designHint="design hint" videoHint="video hint" />);
  return { onDesign, onVideo, onClose };
};

describe('TemplateLibraryPanel', () => {
  it('lists the ready-made designs with the real count, and hands the picked one back', () => {
    const { onDesign } = setup();
    expect(screen.getByRole('tab', { name: /Designs/ }).textContent).toContain(BANK_DESIGNS.length.toLocaleString());
    expect(screen.getByText('design hint')).toBeTruthy();
    const first = document.querySelector('[data-library-design]') as HTMLElement;
    fireEvent.click(first);
    expect(onDesign).toHaveBeenCalledWith(BANK_DESIGNS.find((d) => d.id === first.dataset.libraryDesign));
  });

  it('searches the designs', () => {
    setup();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'launch poster for my skincare brand' } });
    expect((document.querySelector('[data-library-design]') as HTMLElement).dataset.libraryDesign).toBe('promo-velune-poster');
  });

  it('shows only the video templates the database lets this visitor see, drafts marked, stills where published', async () => {
    const { onVideo } = setup('video');
    await waitFor(() => expect(document.querySelectorAll('[data-library-video]').length).toBe(3));
    expect(screen.getByRole('tab', { name: /Video/ }).textContent).toContain('3');
    expect(screen.getByText('Draft')).toBeTruthy();
    const opening = document.querySelector('[data-library-video=opening-day-story]') as HTMLElement;
    expect(opening.querySelector('img')?.getAttribute('src')).toBe('https://example.test/thumb/opening-day-story.webp');
    expect(document.querySelector('[data-library-video=flash-sale-story] img')).toBeNull();
    fireEvent.click(opening);
    expect(onVideo.mock.calls[0][0].id).toBe('opening-day-story');
  });

  it('says so when no video template is published', async () => {
    rows.data = [];
    setup('video');
    expect(await screen.findByText('No video templates are published yet.')).toBeTruthy();
  });
});
