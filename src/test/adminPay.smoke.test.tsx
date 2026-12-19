import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({
  paySummary: vi.fn(),
  payAttention: vi.fn(),
  payBusinesses: vi.fn(),
  payOrders: vi.fn(),
  payMessages: vi.fn(),
  requeueMessage: vi.fn(),
  listTemplates: vi.fn(),
  saveTemplate: vi.fn(),
  resetTemplate: vi.fn(),
}));
vi.mock('../lib/pay/payAdmin', async () => ({ ...(await vi.importActual<object>('../lib/pay/payAdmin')), ...api }));
vi.mock('../lib/seo', () => ({ applySeo: () => () => {} }));

import AdminPay from '../pages/AdminPay';

const mount = () => render(<MemoryRouter><AdminPay /></MemoryRouter>);
const tab = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.paySummary.mockResolvedValue({
    businesses_on: 1,
    methods_by_country: [{ country: 'NG', currency: 'NGN', kind: 'bank_transfer', methods: 1, businesses: 1 }],
    orders_by_status: { cancelled: 2 },
    paid_by_currency: [],
    orders_30d: 2,
    messages: { sent: 10 },
  });
  api.payAttention.mockResolvedValue([
    { kind: 'message_failed', order_id: 'o1', reference: 'NOP-AAAAA-BBBBB', business_id: 'b1', business_name: 'Ada Stores',
      since: '2026-12-19T10:00:00Z', detail: { notification_id: 'n1', audience: 'customer', error: 'resend 422: Invalid to' } },
    { kind: 'details_changed_open_orders', order_id: null, reference: null, business_id: 'b1', business_name: 'Ada Stores',
      since: '2026-12-19T09:00:00Z', detail: { open_orders: 3 } },
  ]);
  api.payBusinesses.mockResolvedValue([{
    id: 'b1', name: 'Ada Stores', username: 'adastores', orders: 2, open_orders: 0, paid_orders: 0, last_order_at: null,
    methods: [{ id: 'm1', kind: 'bank_transfer', enabled: true, country: 'NG', currency: 'NGN', label: null, provider: 'Moniepoint MFB', account: '•••• 5827', details_changed_at: '2026-12-19T09:00:00Z' }],
  }]);
  api.listTemplates.mockResolvedValue([]);
});

describe('AdminPay', () => {
  it('shows the overview', async () => {
    mount();
    expect(await screen.findByText('Businesses taking payments')).toBeTruthy();
    expect(screen.getByText('Cancelled')).toBeTruthy();
  });

  it('lists what needs attention and asks before sending a failed message again', async () => {
    api.requeueMessage.mockResolvedValue(true);
    mount();
    tab('Needs attention');
    expect(await screen.findByText(/could not be sent: resend 422/)).toBeTruthy();
    expect(screen.getByText(/while 3 order\(s\) were open/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send again' }));
    expect(api.requeueMessage).not.toHaveBeenCalled();           // a confirmation first
    const dialogButtons = screen.getAllByRole('button', { name: 'Send again' });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    await waitFor(() => expect(api.requeueMessage).toHaveBeenCalledWith('n1'));
  });

  it('shows payment methods masked', async () => {
    mount();
    tab('Businesses');
    expect(await screen.findByText(/Moniepoint MFB •••• 5827/)).toBeTruthy();
  });

  it('says so when a read is refused, instead of showing an empty list', async () => {
    api.payAttention.mockRejectedValue(new Error('Admins only.'));
    mount();
    tab('Needs attention');
    expect((await screen.findByRole('alert')).textContent).toBe('Admins only.');
  });

  it('will not save wording with a placeholder the sender cannot fill', async () => {
    mount();
    tab('Email wording');
    const subject = await screen.findByLabelText('Subject', { selector: '#customer-payment_verified-subject' });
    fireEvent.change(subject, { target: { value: 'Paid {reference} call {phone}' } });
    expect(await screen.findByText('Unknown placeholder: {phone}')).toBeTruthy();
    const card = subject.closest('section')!;
    const save = [...card.querySelectorAll('button')].find((b) => b.textContent === 'Save')!;
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(subject, { target: { value: 'Paid: {reference}' } });
    expect(card.textContent).toContain('Example: Paid: NOP-7K2QX-M4PZR');
    api.saveTemplate.mockResolvedValue(null);
    fireEvent.click(save);
    await waitFor(() => expect(api.saveTemplate).toHaveBeenCalledWith(
      { audience: 'customer', kind: 'payment_verified', subject: 'Paid: {reference}', intro: '', enabled: true }));
  });
});
