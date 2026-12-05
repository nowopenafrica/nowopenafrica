import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const insert = vi.fn(async () => ({ error: null }));
vi.mock('../lib/supabase', () => ({ supabase: { from: vi.fn(() => ({ insert })) } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../lib/telemetry', () => ({ track: vi.fn() }));

import AfricaTour from '../pages/AfricaTour';

const renderPage = () => render(<MemoryRouter><AfricaTour /></MemoryRouter>);

describe('/africa-tour', () => {
  it('says only what is true today: planning, Lagos first, route is a proposal', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: /54 nations/ })).toBeInTheDocument();
    expect(screen.getByText(/The tour is in planning\. Lagos is the first stop/)).toBeInTheDocument();
    expect(screen.getByText(/This is a plan, not a booked itinerary/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
  });

  it('sends nominations and owners into the existing queues, tagged with the tour source', () => {
    renderPage();
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/nominate?src=africa-tour');
    expect(hrefs).toContain('/send-business?src=africa-tour');
  });

  it('opens a platform enquiry for invitations and sends it as kind platform', async () => {
    renderPage();
    fireEvent.click(screen.getAllByRole('button', { name: /Invite us to your city/ })[0]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/About: Africa Tour: invite NowOpen to my city/)).toBeInTheDocument();
  });
});
