import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('../../lib/supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock('react-hot-toast', () => {
  const t = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
  return { default: t };
});

import AdminUserSupport from './AdminUserSupport';

const user = { id: '11111111-1111-1111-1111-111111111111', name: 'Ada', email: 'ada@example.com', phone: '+2348012345678', role: 'business' };

describe('AdminUserSupport', () => {
  beforeEach(() => invoke.mockReset());

  it('sends the reset link through the edge function', async () => {
    invoke.mockResolvedValue({ data: { ok: true, sentTo: 'ada@example.com' }, error: null });
    render(<AdminUserSupport user={user} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /email reset link/i }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('admin-user-support', { body: { action: 'send_reset_link', userId: user.id } }));
  });

  it('disables the reset link for a phone-only user', () => {
    render(<AdminUserSupport user={{ ...user, email: null }} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByRole('button', { name: /email reset link/i })).toBeDisabled();
  });

  it('asks before replacing the password, then shows it once', async () => {
    invoke.mockResolvedValue({ data: { ok: true, password: 'Abc23defGhj456', signedOut: true }, error: null });
    render(<AdminUserSupport user={user} onClose={() => {}} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /set temporary password/i }));
    expect(invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /yes, replace password/i }));
    expect(await screen.findByText('Abc23defGhj456')).toBeInTheDocument();
  });

  it('saves details and passes the saved profile back', async () => {
    invoke.mockResolvedValue({ data: { ok: true, changed: ['name'], profile: { name: 'Ada Obi' } }, error: null });
    const onSaved = vi.fn();
    render(<AdminUserSupport user={user} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada Obi' } });
    fireEvent.click(screen.getByRole('button', { name: /save details/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ name: 'Ada Obi' }));
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'update_details', name: 'Ada Obi', email: 'ada@example.com' });
  });
});
