import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import type { AdminData } from '../lib/atlas/admin';
import type { NodeRow } from '../lib/atlas/health';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin-1' }, loading: false }) }));
vi.mock('../lib/supabase', () => ({ supabase: {} }));

const n = (over: Partial<NodeRow>): NodeRow => ({
  id: 'x', key: 'print', slug: 'print', level: 1, parent_id: null, name: 'Print', description: 'Print design and production work.',
  aka: [], status: 'published', spec_rule: null, updated_at: '2026-12-11T00:00:00Z', ...over,
});

let data: AdminData;
const updateNode = vi.fn();
const reviewSuggestion = vi.fn();
const setTemplateType = vi.fn();

vi.mock('../lib/atlas/admin', async () => {
  const real = await vi.importActual<typeof import('../lib/atlas/admin')>('../lib/atlas/admin');
  return {
    ...real,
    loadAdminData: async () => data,
    updateNode: (...a: unknown[]) => updateNode(...a),
    reviewSuggestion: (...a: unknown[]) => reviewSuggestion(...a),
    setTemplateType: (...a: unknown[]) => setTemplateType(...a),
  };
});

import AdminAtlas from '../pages/AdminAtlas';

beforeEach(() => {
  data = {
    nodes: [
      n({ id: 'f', key: 'print', level: 1 }),
      n({ id: 'card', key: 'print.stationery.cards.business-card', slug: 'business-card', level: 4, parent_id: 's', name: 'Business card', description: 'A small card with your name and contacts.', aka: ['visiting card'] }),
      n({ id: 'thin', key: 'print.stationery.cards.thin-type', slug: 'thin-type', level: 4, parent_id: 's', name: 'Thin type', description: 'short', aka: [], status: 'draft' }),
    ],
    specNodeIds: ['card'],
    exampleNodeIds: ['card'],
    templates: [{ key: 'up-1', label: 'Uploaded card', status: 'published', format: 'business-card', atlas_type_key: null }],
    misses: [
      { query: 'drone light show', created_at: '2026-12-10T10:00:00Z' },
      { query: 'Drone light show', created_at: '2026-12-11T10:00:00Z' },
    ],
    suggestions: [{
      id: 'sg1', source: 'ai', proposal: { name: 'Drone show graphics' }, reason: 'Searched twice',
      status: 'pending', created_at: '2026-12-11T10:00:00Z', reviewed_at: null, review_note: null,
    }],
  };
  updateNode.mockReset(); reviewSuggestion.mockReset(); setTemplateType.mockReset();
});
afterEach(cleanup);

const page = () => render(<MemoryRouter><AdminAtlas /></MemoryRouter>);
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

describe('Atlas admin', () => {
  it('shows health from the live rows, and says what is not measured', async () => {
    page();
    expect(await screen.findByText('Below the minimum standard')).toBeInTheDocument();
    expect(screen.getByText('Thin type')).toBeInTheDocument();
    expect(screen.getByText(/missing description, synonyms, request examples, specifications/)).toBeInTheDocument();
    expect(screen.getAllByText('Not measured')).toHaveLength(2);
    expect(screen.getByText('Templates not linked to a type').nextElementSibling).toHaveTextContent('1');
  });

  it('edits and unpublishes a type, sending only what changed', async () => {
    updateNode.mockImplementation(async (id: string, patch: object) => ({ ...data.nodes.find((x) => x.id === id)!, ...patch }));
    page();
    await screen.findByText('Below the minimum standard');
    tab('Types');
    fireEvent.click(screen.getByRole('button', { name: /Business card/ }));
    const editor = screen.getByRole('region', { name: 'Edit Business card' });
    fireEvent.change(within(editor).getByLabelText('Status'), { target: { value: 'draft' } });
    fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateNode).toHaveBeenCalledWith('card', { status: 'draft' }, 'admin-1'));
  });

  it('shows an error when the database refuses an edit', async () => {
    updateNode.mockRejectedValue(new Error('Not saved: the database refused the change (admins only).'));
    page();
    await screen.findByText('Below the minimum standard');
    tab('Types');
    fireEvent.click(screen.getByRole('button', { name: /Business card/ }));
    const editor = screen.getByRole('region', { name: 'Edit Business card' });
    fireEvent.change(within(editor).getByLabelText('Name'), { target: { value: 'Card' } });
    fireEvent.click(within(editor).getByRole('button', { name: 'Save' }));
    expect(await within(editor).findByRole('alert')).toHaveTextContent('refused');
  });

  it('previews a CSV import before writing anything', async () => {
    page();
    await screen.findByText('Below the minimum standard');
    tab('Types');
    const file = new File(['key,name\nprint.stationery.cards.thin-type,Thin card\nnope,X\n'], 'edit.csv', { type: 'text/csv' });
    fireEvent.change(screen.getByLabelText(/Import CSV/), { target: { files: [file] } });
    const preview = await screen.findByRole('region', { name: 'Import preview' });
    expect(preview).toHaveTextContent('1 change');
    expect(preview).toHaveTextContent('no node with key "nope"');
    expect(updateNode).not.toHaveBeenCalled();
  });

  it('reviews a suggestion', async () => {
    reviewSuggestion.mockImplementation(async () => ({ ...data.suggestions[0], status: 'approved', reviewed_at: '2026-12-11T11:00:00Z', review_note: 'ok' }));
    page();
    await screen.findByText('Below the minimum standard');
    tab('Suggestions');
    fireEvent.change(screen.getByPlaceholderText('Note (optional)'), { target: { value: 'ok' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(reviewSuggestion).toHaveBeenCalledWith('sg1', 'approved', 'ok', 'admin-1'));
    expect(await screen.findByText('No suggestions are waiting.')).toBeInTheDocument();
  });

  it('groups unplaced searches', async () => {
    page();
    await screen.findByText('Below the minimum standard');
    tab('Unplaced searches');
    const row = screen.getByText('drone light show').closest('tr')!;
    expect(row).toHaveTextContent('2');
  });

  it('links an uploaded template to a type, suggesting types that fit its canvas', async () => {
    setTemplateType.mockResolvedValue(undefined);
    data.nodes.push(n({ id: 'dc', key: 'print.stationery.cards.business-card-x', level: 4 }));
    page();
    await screen.findByText('Below the minimum standard');
    tab('Templates');
    const select = screen.getByLabelText('Creative type for Uploaded card') as HTMLSelectElement;
    const fits = select.querySelector('optgroup[label="Fits this canvas"]')!;
    expect(within(fits as HTMLElement).getByText('Business card')).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'print.stationery.cards.business-card' } });
    await waitFor(() => expect(setTemplateType).toHaveBeenCalledWith('up-1', 'print.stationery.cards.business-card'));
  });
});
