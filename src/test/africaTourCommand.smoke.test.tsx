import { describe, it, vi, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const today = new Date().toISOString();
const tables: Record<string, unknown[]> = {};
let failWith: { message: string } | null = null;

vi.mock('../lib/supabase', () => {
  const q = (table: string) => {
    const result = () => ({ data: failWith ? null : tables[table] ?? [], error: failWith });
    const chain: any = {
      select: vi.fn(() => chain), order: vi.fn(() => chain), eq: vi.fn(() => chain),
      update: vi.fn(() => chain), insert: vi.fn(() => chain), upsert: vi.fn(() => chain),
      single: vi.fn(async () => ({ data: null, error: null })),
      then: (f?: any, r?: any) => Promise.resolve(result()).then(f, r),
    };
    return chain;
  };
  return { supabase: { from: vi.fn((t: string) => q(t)) } };
});

import AfricaTourCommand from '../components/admin/AfricaTourCommand';

beforeEach(() => {
  failWith = null;
  tables.tour_countries = [
    { id: 'ng', iso2: 'NG', name: 'Nigeria', capital: 'Abuja', au_region: 'west', tour_phase: 'west', status: 'researching', priority: 1, notes: '' },
    { id: 'gh', iso2: 'GH', name: 'Ghana', capital: 'Accra', au_region: 'west', tour_phase: 'west', status: 'planned', priority: null, notes: '' },
    { id: 'ke', iso2: 'KE', name: 'Kenya', capital: 'Nairobi', au_region: 'east', tour_phase: 'east', status: 'planned', priority: null, notes: '' },
  ];
  tables.tour_country_checks = [
    { country_id: 'ng', gate: 'visa_immigration', result: 'not_applicable', summary: 'Home passport', source_name: '', source_url: '', checked_at: today },
  ];
  tables.tour_cities = [
    { id: 'lagos', country_id: 'ng', name: 'Lagos', is_pilot: true, status: 'researching', planned_start: null, planned_end: null, notes: 'Operational pilot' },
  ];
  tables.tour_visits = [
    { id: 'v1', city_id: 'lagos', title: 'Nike Art Gallery', kind: 'creative', business_id: null, area: 'Lekki', status: 'prospect',
      scheduled_at: null, contact_name: '', filming_consent: 'unknown', listing_consent: 'unknown', consent_recorded_at: null, source: 'brief', notes: '' },
  ];
});

describe('AfricaTourCommand', () => {
  it('shows counts from the rows and the pilot', async () => {
    render(<AfricaTourCommand />);
    expect(await screen.findByText('Countries tracked')).toBeInTheDocument();
    expect(screen.getByText(/Pilot: Lagos, Nigeria/)).toBeInTheDocument();
    expect(screen.getByText(/1 visits in the plan, 1 still uncontacted/)).toBeInTheDocument();
    expect(screen.getByText(/Country gates clear: 1 of 10/)).toBeInTheDocument();
  });

  it('lists countries with gate readiness and opens the ten gates', async () => {
    render(<AfricaTourCommand />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Countries' }));
    expect(screen.getByText('3 of 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Nigeria/ }));
    expect(screen.getAllByRole('button', { name: 'Save' })).toHaveLength(10);
  });

  it('shows the pilot city visits', async () => {
    render(<AfricaTourCommand />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Cities & visits' }));
    expect(screen.getByText('Nike Art Gallery')).toBeInTheDocument();
  });

  it('says plainly when the tables cannot be read', async () => {
    failWith = { message: 'relation "tour_countries" does not exist' };
    render(<AfricaTourCommand />);
    expect(await screen.findByText('The tour tables could not be read.')).toBeInTheDocument();
  });
});
