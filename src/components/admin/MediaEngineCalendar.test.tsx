import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
    for (const k of ['select', 'eq', 'or', 'in', 'order', 'limit', 'like', 'not', 'gte', 'lt', 'is', 'update']) c[k] = vi.fn(() => c);
    c.then = (f?: (v: unknown) => unknown, r?: (e: unknown) => unknown) => Promise.resolve({ data, error: null }).then(f, r);
    return c;
  };
  return {
    supabase: {
      from: (name: string) => chain(
        name === 'brand_social_variants' ? state.rows
          : name === 'brand_social_channels' ? [{ id: 'facebook', label: 'Facebook', active: true, publish_route: 'meta_direct' }]
          : []),
      rpc: state.rpc,
    },
  };
});
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import MediaEngineCalendar from './MediaEngineCalendar';

const variant = (over: Record<string, unknown> = {}) => ({
  id: 'v1', channel: 'facebook', format: 'post', dispatch_status: 'pending', planned_at: '2026-12-14T12:00:00Z', published_at: null,
  brand_social_content: { id: 'c1', code: 'NOA-SOC-0900', pillar: 'education', planned_at: null, evergreen: false, no_recycle: false },
  ...over,
});

const dataTransfer = () => {
  const store: Record<string, string> = {};
  return { setData: (k: string, v: string) => { store[k] = v; }, getData: (k: string) => store[k] ?? '', effectAllowed: 'move', dropEffect: 'move' };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T08:00:00Z')); // Monday 14 Dec, 09:00 Lagos
  state.rpc.mockClear();
  state.rows = [variant()];
});
afterEach(() => { vi.useRealTimers(); });

describe('MediaEngineCalendar', () => {
  it('moves a post dropped on Tue 15 Dec at 10:00 Lagos to 09:00 UTC', async () => {
    render(<MediaEngineCalendar onOpen={() => {}} />);
    const chip = await screen.findByRole('button', { name: /NOA-SOC-0900/ });
    const dt = dataTransfer();
    fireEvent.dragStart(chip, { dataTransfer: dt });
    const cell = screen.getByLabelText('Facebook, Tue 15 Dec');
    fireEvent.dragOver(cell, { dataTransfer: dt });
    fireEvent.drop(cell, { dataTransfer: dt });
    const time = await screen.findByLabelText(/time \(lagos\)/i);
    expect((time as HTMLInputElement).value).toBe('13:00');
    fireEvent.change(time, { target: { value: '10:00' } });
    fireEvent.click(screen.getByRole('button', { name: /move here/i }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('brand_social_variant_action',
      { p_variant: 'v1', p_action: 'reschedule', p_planned_at: '2026-12-15T09:00:00.000Z' }));
  });

  it('does not let a failed post be dragged (the Failed tab warns first)', async () => {
    state.rows = [variant({ dispatch_status: 'failed' })];
    render(<MediaEngineCalendar onOpen={() => {}} />);
    const chip = await screen.findByRole('button', { name: /NOA-SOC-0900/ });
    expect(chip.getAttribute('draggable')).toBe('false');
  });

  it('does not let a sent post be dragged', async () => {
    state.rows = [variant({ dispatch_status: 'sent', published_at: '2026-12-14T12:00:00Z' })];
    render(<MediaEngineCalendar onOpen={() => {}} />);
    const chip = await screen.findByRole('button', { name: /NOA-SOC-0900/ });
    expect(chip.getAttribute('draggable')).toBe('false');
  });

  it('opens the post in the editor from its details', async () => {
    const onOpen = vi.fn();
    render(<MediaEngineCalendar onOpen={onOpen} />);
    fireEvent.click(await screen.findByRole('button', { name: /NOA-SOC-0900/ }));
    fireEvent.click(await screen.findByRole('button', { name: /open in editor/i }));
    expect(onOpen).toHaveBeenCalledWith('c1');
  });
});
