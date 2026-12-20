import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';

/*
 * The Design templates / Video templates switch on Create (founder, 12-20),
 * on the real /media page. The video shelf is stubbed to report how many
 * templates this visitor may see; everything else is the page as served.
 */
const videos = vi.hoisted(() => ({ n: 0 }));
vi.mock('../components/create/MotionTemplatesSection', () => ({
  default: ({ onCount }: { onCount?: (n: number) => void }) => {
    useEffect(() => { onCount?.(videos.n); }, [onCount]);
    return videos.n ? <section data-create-section="video-templates">video shelf</section> : null;
  },
}));
/* The catalogue the page reads; a test may swap in a thinner one. */
const catalogue = vi.hoisted(() => ({ list: null as null | unknown[] }));
vi.mock('../hooks/useDesignCatalogue', async () => {
  const mod = await import('../lib/designTemplates');
  return { useDesignCatalogue: () => ({ templates: catalogue.list ?? mod.DESIGN_TEMPLATES, ready: true }) };
});
vi.mock('../contexts/CurrencyContext', () => ({
  useCurrency: () => ({ format: (n: number) => `$${n}` }),
}));
vi.mock('../lib/telemetry', () => ({ track: () => {} }));
/* This file covers the template path production runs today; the engine's default view has its own test (EngineFeatured.test.tsx). */
vi.mock('../lib/create/flags', () => ({ CONCEPTS_ON: false }));
vi.mock('../lib/create/services', () => ({
  loadServices: async () => [],
  loadCategories: async () => [],
}));
vi.mock('../lib/supabase', () => {
  const rows: Record<string, unknown[]> = {
    media_services: [{
      id: 's1', title: 'Test Studio Shoot', service_type: 'Photography', description: 'A test listing',
      pricing: 100, rating: null, review_count: 0, created_at: '2026-10-01T00:00:00Z',
    }],
  };
  const chain = (table: string): any => {
    const result = { data: rows[table] ?? [], error: null };
    const c: any = {
      select: () => c, eq: () => c, in: () => c, order: () => c, range: () => c, limit: () => c,
      maybeSingle: async () => ({ data: null, error: null }),
      then: (f?: any, r?: any) => Promise.resolve(result).then(f, r),
    };
    return c;
  };
  return { supabase: { from: (t: string) => chain(t), rpc: async () => ({ data: null, error: null }) } };
});

import Media from '../pages/Media';
import { BANK_DESIGNS } from '../lib/create/templateBankData';

let path = '';
function Where() { const l = useLocation(); path = l.pathname + l.search; return null; }
const page = (at = '/media') => render(
  <MemoryRouter initialEntries={[at]}><Routes><Route path="/media" element={<><Media /><Where /></>} /></Routes></MemoryRouter>,
);
const shelf = (k: string) => document.querySelector(`[data-template-shelf=${k}]`) as HTMLElement;

afterEach(() => { cleanup(); videos.n = 0; });

describe('Design templates / Video templates switch', () => {
  it('is not offered when this visitor can see no video templates', async () => {
    page();
    await waitFor(() => expect(shelf('design')).toBeTruthy());
    expect(screen.queryByTestId('template-kind-toggle')).toBeNull();
    expect((shelf('design').getAttribute('data-narrow-hidden') === 'true')).toBe(false);
    expect((shelf('video').getAttribute('data-narrow-hidden') === 'true')).toBe(true);
  });

  it('switches shelves, with real counts, and keeps the choice in the address', async () => {
    videos.n = 3;
    page();
    const toggle = await screen.findByTestId('template-kind-toggle');
    const design = toggle.querySelector('[data-template-kind=design]') as HTMLElement;
    const video = toggle.querySelector('[data-template-kind=video]') as HTMLElement;
    expect(design.textContent).toContain(BANK_DESIGNS.length.toLocaleString());
    expect(video.textContent).toContain('3');
    expect(design.getAttribute('aria-checked')).toBe('true');
    expect((shelf('design').getAttribute('data-narrow-hidden') === 'true')).toBe(false);

    fireEvent.click(video);
    await waitFor(() => expect((shelf('video').getAttribute('data-narrow-hidden') === 'true')).toBe(false));
    expect((shelf('design').getAttribute('data-narrow-hidden') === 'true')).toBe(true);
    expect(video.getAttribute('aria-checked')).toBe('true');
    expect(path).toContain('templates=video');

    fireEvent.click(design);
    await waitFor(() => expect((shelf('design').getAttribute('data-narrow-hidden') === 'true')).toBe(false));
    expect(path).not.toContain('templates=video');
  });

  it('opens on video from a shared link, and a request switches back to designs', async () => {
    videos.n = 3;
    page('/media?templates=video');
    await waitFor(() => expect((shelf('video').getAttribute('data-narrow-hidden') === 'true')).toBe(false));
    const tile = document.querySelector('[data-bank-tile]') as HTMLElement;
    await act(async () => { fireEvent.click(tile); });
    await waitFor(() => expect((shelf('design').getAttribute('data-narrow-hidden') === 'true')).toBe(false));
    expect((shelf('video').getAttribute('data-narrow-hidden') === 'true')).toBe(true);
    expect(path).not.toContain('templates=video');
  });
});
