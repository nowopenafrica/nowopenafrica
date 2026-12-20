import { afterEach, describe, expect, it, vi } from 'vitest';
import { videoRequestOf } from '../../lib/create/templateDemand';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import catalogueJson from '../../vendor/motion-templates/manifest/catalogue.json';
import type { MotionCatalogue } from '../../lib/create/motionTemplates';

const catalogue = catalogueJson as unknown as MotionCatalogue;
const db = vi.hoisted(() => ({ result: { data: [] as unknown[] | null, error: null as null | { code?: string; message: string } } }));

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => {
      const c: any = { select: () => c, limit: () => Promise.resolve(db.result) };
      return c;
    },
  },
}));
/* The template code draws on a canvas jsdom does not have; the cards are what is tested here. */
vi.mock('../../lib/create/motionKit', () => ({ loadMotionKit: () => new Promise(() => {}) }));

import MotionTemplatesSection from './MotionTemplatesSection';

const at = () => render(<MemoryRouter><MotionTemplatesSection /></MemoryRouter>);
afterEach(() => { cleanup(); db.result = { data: [], error: null }; });

describe('video templates on the Create page', () => {
  it('renders nothing when no row is readable', async () => {
    const { container } = at();
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector('[data-create-section="video-templates"]')).toBeNull();
  });

  it('shows exactly the published rows a customer can read, without a status badge', async () => {
    const pub = catalogue.templates.slice(0, 3);
    db.result = { data: pub.map((t) => ({ slug: t.id, status: 'published' })), error: null };
    at();
    await waitFor(() => expect(screen.getAllByTestId('motion-card')).toHaveLength(3));
    /* Shuffled on every visit, so the same set rather than the same order. */
    expect(screen.getAllByTestId('motion-card').map((c) => c.getAttribute('data-template')).sort()).toEqual(pub.map((t) => t.id).sort());
    expect(screen.queryByTestId('motion-unpublished-note')).toBeNull();
    expect(screen.getByRole('button', { name: /Popular\s*3/ })).toBeTruthy();
  });

  it('tells an admin how many templates customers cannot see yet', async () => {
    const rows = catalogue.templates.slice(0, 4).map((t, i) => ({ slug: t.id, status: i === 0 ? 'published' : 'draft' }));
    db.result = { data: rows, error: null };
    at();
    await waitFor(() => expect(screen.getByTestId('motion-unpublished-note').textContent).toContain('3 templates customers cannot see yet'));
  });

  it('filters by request and by exact kind, with counts taken from the rows shown', async () => {
    const fam = 'Launch campaigns';
    const picked = catalogue.templates.filter((t) => t.group.startsWith(`${fam}: `)).slice(0, 2)
      .concat(catalogue.templates.filter((t) => videoRequestOf(t.group) !== 'launches').slice(0, 1));
    db.result = { data: picked.map((t) => ({ slug: t.id, status: 'published' })), error: null };
    at();
    await waitFor(() => expect(screen.getAllByTestId('motion-card')).toHaveLength(3));
    /* Launch campaigns sit under the "Launches & ads" request. */
    fireEvent.click(screen.getByRole('button', { name: /Launches & ads\s*2/ }));
    expect(screen.getAllByTestId('motion-card')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Popular\s*3/ }));
    expect(screen.getAllByTestId('motion-card')).toHaveLength(3);
    const sub = picked[0].group.slice(fam.length + 2);
    fireEvent.change(screen.getByLabelText('Every kind of video templates'), { target: { value: `${fam}::${sub}` } });
    expect(screen.getAllByTestId('motion-card').length).toBe(picked.filter((t) => t.group === picked[0].group).length);
  });
});
