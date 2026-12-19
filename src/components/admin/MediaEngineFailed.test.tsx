import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as unknown as MediaQueryList;
}

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  rpc: vi.fn(async () => ({ data: null, error: null })),
}));

vi.mock('../../lib/supabase', () => {
  const chain = (data: unknown): Record<string, unknown> => {
    const c: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'or', 'in', 'order', 'limit', 'like', 'not', 'gte']) c[k] = vi.fn(() => c);
    c.then = (f?: (v: unknown) => unknown, r?: (e: unknown) => unknown) => Promise.resolve({ data, error: null }).then(f, r);
    return c;
  };
  return {
    supabase: {
      from: (name: string) => chain(name === 'brand_social_variants' ? state.rows : []),
      rpc: state.rpc,
    },
  };
});
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import MediaEngineFailed from './MediaEngineFailed';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'v1', channel: 'facebook', format: 'post', dispatch_status: 'failed', attempts: 1, planned_at: null,
  last_error: 'Facebook said no.', updated_at: '2026-12-13T10:00:00Z', next_attempt_at: null,
  brand_social_content: { code: 'NOA-SOC-0001', planned_at: '2026-12-13T09:00:00Z', caption: 'Hello' },
  ...over,
});

beforeEach(() => { state.rpc.mockClear(); state.rows = []; });

describe('MediaEngineFailed', () => {
  it('warns before retrying an uncertain post and does not retry until confirmed', async () => {
    state.rows = [row({ last_error: 'UNCERTAIN: the publishing run ended mid-post.' })];
    render(<MediaEngineFailed />);
    fireEvent.click(await screen.findByRole('button', { name: /retry/i }));
    expect(await screen.findByText(/did it already post/i)).toBeTruthy();
    expect(state.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /retry anyway/i }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('brand_social_variant_action', { p_variant: 'v1', p_action: 'retry', p_planned_at: null }));
  });

  it('retries an ordinary failure straight away', async () => {
    state.rows = [row()];
    render(<MediaEngineFailed />);
    fireEvent.click(await screen.findByRole('button', { name: /retry/i }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('brand_social_variant_action', { p_variant: 'v1', p_action: 'retry', p_planned_at: null }));
  });

  it('reschedules at a Lagos time, stored as UTC', async () => {
    state.rows = [row({ dispatch_status: 'missed', last_error: 'MISSED: its time passed.' })];
    render(<MediaEngineFailed />);
    fireEvent.click(await screen.findByRole('button', { name: /reschedule/i }));
    fireEvent.change(screen.getByLabelText(/new time/i), { target: { value: '2026-12-20T08:30' } });
    fireEvent.click(screen.getByRole('button', { name: /save time/i }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('brand_social_variant_action', { p_variant: 'v1', p_action: 'reschedule', p_planned_at: '2026-12-20T07:30:00.000Z' }));
  });
});
