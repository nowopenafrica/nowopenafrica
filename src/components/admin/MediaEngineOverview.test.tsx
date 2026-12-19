import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as unknown as MediaQueryList;
}

const state = vi.hoisted(() => ({
  settings: { id: true, direct_publish_enabled: true, direct_publish_last_tick: new Date().toISOString(), stopped_at: null, stop_reason: null, reserve_alert_days: 14, planner_last_result: null } as Record<string, unknown>,
  rpc: vi.fn(async () => ({ data: null, error: null })),
}));

vi.mock('../../lib/supabase', () => {
  const chain = (data: unknown, count = 0): Record<string, unknown> => {
    const c: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'or', 'in', 'order', 'limit', 'like', 'not', 'gte', 'lt']) c[k] = vi.fn(() => c);
    c.maybeSingle = vi.fn(() => Promise.resolve({ data, error: null }));
    c.then = (f?: (v: unknown) => unknown, r?: (e: unknown) => unknown) => Promise.resolve({ data, error: null, count }).then(f, r);
    return c;
  };
  return {
    supabase: {
      from: (name: string) => {
        if (name === 'brand_social_settings') return chain(state.settings);
        if (name === 'brand_social_channels') return chain([{ id: 'facebook', label: 'Facebook', active: true, publish_route: 'meta_direct' }]);
        return chain([]);
      },
      rpc: state.rpc,
    },
  };
});
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import MediaEngineOverview from './MediaEngineOverview';

beforeEach(() => { state.rpc.mockClear(); });

describe('MediaEngineOverview', () => {
  it('needs a reason before stopping, then stops with it', async () => {
    render(<MediaEngineOverview />);
    fireEvent.click(await screen.findByRole('button', { name: /stop all publishing/i }));
    const confirm = await screen.findByRole('button', { name: /^stop publishing$/i });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/why/i), { target: { value: 'Wrong price in the reels' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('brand_social_emergency_stop', { p_stop: true, p_reason: 'Wrong price in the reels' }));
  });

  it('says so when the settings cannot be read, instead of loading forever', async () => {
    const saved = state.settings;
    state.settings = null as unknown as Record<string, unknown>;
    render(<MediaEngineOverview />);
    expect(await screen.findByText(/could not read the publishing settings/i)).toBeTruthy();
    state.settings = saved;
  });

  it('marks a channel whose filled days are under the reserve', async () => {
    const saved = state.settings;
    state.settings = { ...saved, planner_last_result: { coverage: { facebook: 10 } } };
    render(<MediaEngineOverview />);
    expect(await screen.findByText(/10 of 90 days filled, under the 14-day reserve/i)).toBeTruthy();
    state.settings = saved;
  });

  it('says when a cloud channel has no times switched on', async () => {
    render(<MediaEngineOverview />);
    expect(await screen.findByText(/no times switched on/i)).toBeTruthy();
  });

  it('shows who stopped it and offers to resume', async () => {
    state.settings = { ...state.settings, direct_publish_enabled: false, stopped_at: '2026-12-13T10:00:00Z', stop_reason: 'Checking captions' };
    render(<MediaEngineOverview />);
    expect(await screen.findByText(/Checking captions/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /resume publishing/i }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('brand_social_emergency_stop', { p_stop: false, p_reason: null }));
  });
});
