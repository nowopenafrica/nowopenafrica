import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as unknown as MediaQueryList;
}

const state = vi.hoisted(() => ({
  updates: [] as { table: string; values: unknown }[],
  settings: {
    id: true, daily_unit_target: 12, recycle_after_days: 30, reserve_alert_days: 14,
    pillar_mix: { business: 35, advertise: 20, create: 20, africa: 15, community: 10 },
  } as Record<string, unknown>,
  slots: [{ id: 's1', channel: 'facebook', time_lagos: '13:00', weekdays: [1, 2, 3, 4, 5, 6, 7], formats: ['post', 'reel'], active: false }],
}));

vi.mock('../../lib/supabase', () => {
  const chain = (table: string, data: unknown): Record<string, unknown> => {
    const c: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'in', 'order', 'limit', 'maybeSingle', 'insert', 'delete']) c[k] = vi.fn(() => c);
    c.update = vi.fn((values: unknown) => { state.updates.push({ table, values }); return c; });
    c.then = (f?: (v: unknown) => unknown, r?: (e: unknown) => unknown) => Promise.resolve({ data, error: null }).then(f, r);
    return c;
  };
  return {
    supabase: {
      from: (name: string) => chain(name, name === 'brand_social_settings' ? state.settings
        : name === 'brand_social_slots' ? state.slots
        : name === 'brand_social_channels' ? [{ id: 'facebook', label: 'Facebook', active: true, publish_route: 'meta_direct' }]
        : []),
    },
  };
});
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import MediaEngineSettings from './MediaEngineSettings';

beforeEach(() => { state.updates = []; });

describe('MediaEngineSettings', () => {
  it('refuses a pillar mix that does not add up to 100', async () => {
    render(<MediaEngineSettings />);
    const business = await screen.findByLabelText(/^business/i);
    fireEvent.change(business, { target: { value: '40' } });
    expect(screen.getByText('The mix must add up to 100')).toBeTruthy();
    const save = screen.getByRole('button', { name: /save settings/i }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(state.updates.filter((u) => u.table === 'brand_social_settings')).toHaveLength(0);
  });

  it('saves a mix that adds up to 100', async () => {
    render(<MediaEngineSettings />);
    fireEvent.change(await screen.findByLabelText(/^business/i), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText(/^community/i), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: /save settings/i }));
    await waitFor(() => expect(state.updates).toContainEqual({ table: 'brand_social_settings', values: expect.objectContaining({
      pillar_mix: { business: 30, advertise: 20, create: 20, africa: 15, community: 15 },
    }) }));
  });

  it('says the daily target does not itself change how many posts go out', async () => {
    render(<MediaEngineSettings />);
    expect(await screen.findByText(/the times switched on below decide how many posts go out/i)).toBeTruthy();
  });

  it('switches a time on', async () => {
    render(<MediaEngineSettings />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /facebook 13:00/i }));
    await waitFor(() => expect(state.updates).toContainEqual({ table: 'brand_social_slots', values: { active: true } }));
  });
});
