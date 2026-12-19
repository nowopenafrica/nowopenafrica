import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PaymentsManager from '../components/dashboard/PaymentsManager';
import type { PaySettings, PayMethod } from '../lib/pay/paySettings';

const api = vi.hoisted(() => ({
  loadPaySettings: vi.fn(),
  savePayMethod: vi.fn(),
  archivePayMethod: vi.fn(),
  revealPayAccount: vi.fn(),
}));

vi.mock('../lib/pay/paySettings', async () => {
  const actual = await vi.importActual<typeof import('../lib/pay/paySettings')>('../lib/pay/paySettings');
  return { ...actual, ...api };
});

const BIZ = '11111111-1111-4111-8111-111111111111';

const method: PayMethod = {
  id: 'm1', kind: 'bank_transfer', enabled: true, is_default: true, country: 'NG', currency: 'NGN',
  label: 'Main', details: { bank_name: 'GTBank', account_name: 'Ada Stores Ltd' }, account_last4: '6789',
  instructions: null, created_at: '2026-12-19T10:00:00Z', updated_at: '2026-12-19T10:00:00Z',
  details_changed_at: '2026-12-19T10:00:00Z', recently_changed: true,
};

const settings = (over: Partial<PaySettings> = {}): PaySettings => ({
  keyConfigured: true, canEdit: true, businessName: 'Ada Stores', methods: [], history: [], ...over,
});

const mount = () => render(<PaymentsManager businessId={BIZ} businessName="Ada Stores" onClose={() => {}} />);

describe('PaymentsManager', () => {
  beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

  it('shows the empty state and the add button for an owner', async () => {
    api.loadPaySettings.mockResolvedValue(settings());
    mount();
    expect(await screen.findByText('No payment methods yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add a payment method/ })).toBeInTheDocument();
  });

  it('says honestly when secure storage is not set up, and offers no add', async () => {
    api.loadPaySettings.mockResolvedValue(settings({ keyConfigured: false }));
    mount();
    expect(await screen.findByText(/not switched on yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add a payment method/ })).toBeNull();
  });

  it('gives non-owners a read-only view', async () => {
    api.loadPaySettings.mockResolvedValue(settings({ canEdit: false, methods: [method] }));
    mount();
    expect(await screen.findByText(/Only the business owner can change/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull();
    expect(screen.getByText('Main · GTBank · •••• 6789')).toBeInTheDocument();
  });

  it('shows a masked method with the recent-change notice', async () => {
    api.loadPaySettings.mockResolvedValue(settings({ methods: [method] }));
    mount();
    expect(await screen.findByText('Main · GTBank · •••• 6789')).toBeInTheDocument();
    expect(screen.getByText(/Changed recently/)).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('validates before sending: a 9-digit Nigerian number never reaches the server', async () => {
    api.loadPaySettings.mockResolvedValue(settings());
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Add a payment method/ }));
    fireEvent.click(screen.getByRole('button', { name: /Bank transfer/ }));
    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Zenith Bank' } });
    fireEvent.change(screen.getByLabelText('Account number'), { target: { value: '123456789' } });
    fireEvent.change(screen.getByLabelText('Account name'), { target: { value: 'Ada Stores Ltd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add payment method' }));
    expect(await screen.findByText(/10 digits/)).toBeInTheDocument();
    expect(api.savePayMethod).not.toHaveBeenCalled();
  });

  it('sends a valid bank account and reloads', async () => {
    api.loadPaySettings.mockResolvedValue(settings());
    api.savePayMethod.mockResolvedValue({ method, alerted: { email: 'accepted', inApp: 'sent' } });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Add a payment method/ }));
    fireEvent.click(screen.getByRole('button', { name: /Bank transfer/ }));
    fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Zenith Bank' } });
    fireEvent.change(screen.getByLabelText('Account number'), { target: { value: '0123456789' } });
    fireEvent.change(screen.getByLabelText('Account name'), { target: { value: 'Ada Stores Ltd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add payment method' }));
    await waitFor(() => expect(api.savePayMethod).toHaveBeenCalledTimes(1));
    expect(api.savePayMethod.mock.calls[0][0]).toBe(BIZ);
    expect(api.savePayMethod.mock.calls[0][1]).toMatchObject({ kind: 'bank_transfer', account_number: '0123456789', country: 'NG', currency: 'NGN' });
    await waitFor(() => expect(api.loadPaySettings).toHaveBeenCalledTimes(2));
  });

  it('shows a load error with a retry', async () => {
    api.loadPaySettings.mockRejectedValue(new Error('Sign in to manage payment settings.'));
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in to manage payment settings.');
  });
});
