import { readFileSync } from 'node:fs';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

/*
 * MEASURED 2026-12-25: 18 invented studios, flagged is_sample, still opened at
 * /media/<id> and were still submitted to search engines in the sitemap.
 */
const SAMPLE = { id: 'b5fc2044-0fc6-477a-aaf7-7e159faf9d66', title: 'Invented Studio', service_type: 'Branding', rating: 4.8, is_sample: true };

/** A table that honours eq(), so leaving the filter out returns the sample. */
vi.mock('../lib/supabase', () => {
  const from = (table: string) => {
    let rows: Record<string, unknown>[] = table === 'media_services' ? [SAMPLE] : [];
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q, neq: () => q,
      eq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] === v); return q; },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok),
    };
    return q;
  };
  return { supabase: { from } };
});
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../contexts/CurrencyContext', () => ({
  useCurrency: () => ({ format: String, formatUsd: String, currency: 'NGN' }),
}));

import MediaDetail from '../pages/MediaDetail';

describe('sample creative services', () => {
  it('have no public page, and ask search engines to drop the old one', async () => {
    render(
      <MemoryRouter initialEntries={[`/media/${SAMPLE.id}`]}>
        <Routes><Route path="/media/:id" element={<MediaDetail />} /></Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Media service not found')).toBeInTheDocument();
    expect(screen.queryByText('Invented Studio')).not.toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toMatch(/noindex/));
  });

  it('are not offered as similar services', () => {
    const src = readFileSync('src/pages/MediaDetail.tsx', 'utf8');
    expect(src).toMatch(/\.eq\('service_type', service\.service_type\)\s*\.eq\('is_sample', false\)/);
  });
});

describe('readers that bypass the page', () => {
  /* The chatbot and checkout may read with the service role, which skips row
     security, so each has to filter for itself. */
  it.each([
    ['chatbot', 'supabase/functions/chatbot/index.ts'],
    ['checkout', 'supabase/functions/_shared/payments/checkout.ts'],
  ])('%s leaves samples out in every read', (_name, file) => {
    const reads = readFileSync(file, 'utf8').split(/from\("media_services"\)/).slice(1);
    expect(reads.length).toBeGreaterThan(0);
    for (const r of reads) expect(r.slice(0, 220)).toContain('.eq("is_sample", false)');
  });

  it('the table itself hides samples from the public', () => {
    const sql = readFileSync('supabase/migrations/20261225234500_hide_sample_media_services.sql', 'utf8');
    expect(sql).toMatch(/alter policy "Public can view media services" on public\.media_services\s+using \(is_sample = false\)/);
  });
});

describe('the sitemap', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it('leaves sample services out and keeps real ones', async () => {
    vi.resetModules();
    process.env.VITE_SUPABASE_URL = 'https://fake.supabase.co';
    process.env.VITE_SUPABASE_ANON_KEY = 'anon-key';
    globalThis.fetch = vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      let rows = url.pathname.endsWith('/media_services') && !Number(url.searchParams.get('offset') ?? 0)
        ? [SAMPLE, { id: 'real-one', is_sample: false }] : [];
      if (url.searchParams.get('is_sample') === 'eq.false') rows = rows.filter((r) => !r.is_sample);
      return { ok: true, json: async () => rows } as unknown as Response;
    }) as unknown as typeof fetch;
    const handler = (await import('../../api/sitemap.xml.js')).default as (a: unknown, b: unknown) => Promise<void>;
    let body = '';
    const res = { status: () => res, setHeader: () => {}, send: (b: string) => { body = b; } };
    await handler({ method: 'GET' }, res);
    expect(body).toContain('/media/real-one');
    expect(body).not.toContain(SAMPLE.id);
  });
});
