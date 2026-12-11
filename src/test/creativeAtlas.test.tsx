import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const insert = vi.fn(async () => ({ data: null, error: null }));
let signedIn = true;

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: signedIn ? { id: 'u1' } : null, loading: false }),
}));
// Live rows the page reads: null = the read fails (show the bundle).
let liveRows: { slug: string; name: string; description: string; aka: string[] }[] | null = null;
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const result = table === 'creative_atlas_nodes'
        ? (liveRows ? { data: liveRows, error: null } : { data: null, error: { message: 'offline' } })
        : { data: [], error: null };
      const c: Record<string, unknown> = {
        insert,
        select: () => c, eq: () => c, limit: () => c,
        then: (f: (v: unknown) => unknown, r?: (e: unknown) => unknown) => Promise.resolve(result).then(f, r),
      };
      return c;
    },
  },
}));
vi.mock('../lib/telemetry', () => ({ track: () => {} }));

import CreativeAtlas from '../pages/CreativeAtlas';
import { FAMILIES, typeBySlug } from '../lib/atlas/atlas';
import { buildForm } from '../lib/atlas/form';
import { classify } from '../lib/atlas/classify';
import { resetLive } from '../lib/atlas/live';
import { TYPES } from '../lib/atlas/atlas';

function at(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/media/atlas" element={<CreativeAtlas />} />
        <Route path="/media/atlas/type/:slug" element={<CreativeAtlas />} />
        <Route path="/media/atlas/:family" element={<CreativeAtlas />} />
        <Route path="/media/atlas/:family/:category" element={<CreativeAtlas />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => { insert.mockClear(); signedIn = true; liveRows = null; resetLive(); window.scrollTo = vi.fn() as never; });
afterEach(cleanup);

describe('step 1: what do you want to create', () => {
  it('shows every family from the data, and the search', () => {
    at('/media/atlas');
    expect(screen.getByRole('heading', { level: 1, name: 'What do you want to create?' })).toBeInTheDocument();
    for (const f of FAMILIES) expect(screen.getByRole('link', { name: new RegExp(f.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Describe what you need' })).toBeInTheDocument();
  });

  it('autocompletes from the catalogue', () => {
    at('/media/atlas');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'billboard' } });
    const list = screen.getByRole('listbox');
    expect(within(list).getAllByRole('option').length).toBeGreaterThan(0);
    expect(within(list).getByText('Static billboard artwork')).toBeInTheDocument();
  });

  it('reads a described request and links to the type with its industry', () => {
    at('/media/atlas?q=a%20flyer%20for%20my%20restaurant');
    expect(screen.getByText('We read this as')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Promotional flyer/ });
    expect(link.getAttribute('href')).toBe('/media/atlas/type/promotional-flyer?industry=hospitality');
  });

  it('asks one question when the request is ambiguous', () => {
    at('/media/atlas?q=banner');
    const read = classify('banner');
    expect(read.status).toBe('ambiguous');
    expect(screen.getByRole('heading', { level: 2, name: read.question })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /banner/i }).length).toBeGreaterThan(1);
  });

  it('suggests a set, never an order, for a request across channels', () => {
    at('/media/atlas?q=' + encodeURIComponent('restaurant opening on the streets and online'));
    expect(screen.getByText('This sounds like more than one piece')).toBeInTheDocument();
    expect(screen.getByText(/nothing is ordered/)).toBeInTheDocument();
  });

  it('records a request it cannot place, only for a signed-in person', () => {
    at('/media/atlas?q=zzqx%20blorp');
    expect(screen.getByText('We could not place that yet')).toBeInTheDocument();
    expect(insert).toHaveBeenCalledWith({ query: 'zzqx blorp' });
    cleanup(); insert.mockClear(); signedIn = false;
    at('/media/atlas?q=zzqx%20blorp');
    expect(insert).not.toHaveBeenCalled();
  });
});

describe('steps 2 and 3: family and category', () => {
  it('lists the categories of a family, then the types of a category', () => {
    const print = FAMILIES.find((f) => f.slug === 'print')!;
    at('/media/atlas/print');
    expect(screen.getByRole('heading', { level: 1, name: print.name })).toBeInTheDocument();
    for (const c of print.categories) expect(screen.getByRole('link', { name: new RegExp(`^${c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })).toBeInTheDocument();
    cleanup();

    const cat = print.categories[0];
    at(`/media/atlas/print/${cat.slug}`);
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent(print.short);
    const first = cat.subcategories[0].types[0];
    expect(screen.getByRole('link', { name: new RegExp(first.name) })).toHaveAttribute('href', `/media/atlas/type/${first.slug}`);
  });

  it('says so for a page that does not exist', () => {
    at('/media/atlas/nonsense');
    expect(screen.getByText('Not in the Atlas')).toBeInTheDocument();
    cleanup();
    at('/media/atlas/type/nonsense');
    expect(screen.getByText('Not in the Atlas')).toBeInTheDocument();
  });
});

describe('steps 4 to 7: one creative type', () => {
  it('shows sizes with their trust label, templates and the ways to make it', () => {
    at('/media/atlas/type/business-card');
    for (const h of ['Where will it be used?', 'Tell us what it needs', 'Templates', 'How do you want to make it?']) {
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(h.replace('?', '\\?')) })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('radio').length).toBe(typeBySlug('business-card')!.specs.length);
    expect(screen.getByText('Standard size')).toBeInTheDocument();
    expect(screen.queryByText('There are no templates for this yet. Use one of the options below.')).toBeNull();
    expect(screen.getByRole('link', { name: /Open the design editor/ }).getAttribute('href')).toMatch(/^\/media\/studio\?w=\d+&h=\d+$/);
    expect(screen.getByRole('link', { name: /Have it made and produced|Have a designer make it/ }).getAttribute('href'))
      .toBe('/media/services?search=Business%20card');
  });

  it('flags local outdoor sizes for confirmation', () => {
    at('/media/atlas/type/static-billboard');
    expect(screen.getAllByText(/confirm with supplier/).length).toBeGreaterThan(0);
  });

  it('says plainly when a type has no templates', () => {
    at('/media/atlas/type/youtube-thumbnail');
    expect(screen.getByText('There are no templates for this yet. Use one of the options below.')).toBeInTheDocument();
  });

  it('asks only this type’s questions, blocks a brief with required fields missing, then writes it', () => {
    const card = typeBySlug('business-card')!;
    at('/media/atlas/type/business-card');
    const keys = buildForm(card).flatMap((s) => s.fields.map((f) => f.key));
    expect(document.getElementById('atlas-business_name')).not.toBeNull();
    // quantity is conditional on printing
    expect(document.getElementById('atlas-quantity')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    if (keys.includes('quantity')) expect(document.getElementById('atlas-quantity')).not.toBeNull();

    const required = buildForm(card).flatMap((s) => s.fields).filter((f) => f.required);
    fireEvent.click(screen.getByRole('button', { name: 'Write my brief' }));
    if (required.length) expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    for (const f of required) {
      const el = document.getElementById(`atlas-${f.key}`) as HTMLInputElement | HTMLSelectElement;
      const value = el.tagName === 'SELECT' ? (el as HTMLSelectElement).options[1].value : f.kind === 'email' ? 'a@b.co' : f.kind === 'phone' ? '+234 803 000 0000' : f.kind === 'number' ? '100' : 'Mama Put Kitchen';
      fireEvent.change(el, { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Write my brief' }));
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
    const brief = screen.getByRole('heading', { name: 'Your brief' }).closest('section')!;
    expect(brief.querySelector('pre')!.textContent!.split('\n')[0]).toBe('Business card');
    expect(brief).toHaveTextContent('Mama Put Kitchen');
  });

  it('carries the industry from the request into the form', () => {
    at('/media/atlas/type/promotional-flyer?industry=hospitality');
    expect(screen.getByText('For food, hospitality & tourism')).toBeInTheDocument();
  });
});

describe('admin edits reach visitors', () => {
  const rows = () => TYPES.map((t) => ({ slug: t.slug, name: t.name, description: t.description, aka: t.aka }));

  it('hides a type an admin unpublished, from its page, its category and search', async () => {
    liveRows = rows().filter((r) => r.slug !== 'business-card');
    at('/media/atlas/type/business-card');
    expect(await screen.findByText('Not in the Atlas')).toBeInTheDocument();
    cleanup(); resetLive();
    at('/media/atlas');
    await screen.findByText(new RegExp(`browse ${TYPES.length - 1} kinds`));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'business card' } });
    expect(within(screen.getByRole('listbox')).queryByText('Business card')).toBeNull();
  });

  it('shows the wording an admin edited', async () => {
    liveRows = rows().map((r) => (r.slug === 'business-card' ? { ...r, name: 'Business card (edited)', description: 'Edited description for the card.' } : r));
    at('/media/atlas/type/business-card');
    expect(await screen.findByRole('heading', { level: 1, name: 'Business card (edited)' })).toBeInTheDocument();
    expect(screen.getByText('Edited description for the card.')).toBeInTheDocument();
  });

  it('shows the whole bundle when the live read fails', async () => {
    liveRows = null;
    at('/media/atlas');
    expect(await screen.findByText(new RegExp(`browse ${TYPES.length} kinds`))).toBeInTheDocument();
  });
});
