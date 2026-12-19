import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PayOrdersTab from '../components/pay/PayOrdersTab';
import OrderPanel from '../components/pay/OrderPanel';
import type { OrderAccess, TeamOrder } from '../lib/pay/payManage';

const api = vi.hoisted(() => ({
  listOrders: vi.fn(),
  countNeedsAction: vi.fn(),
  findOrderByReference: vi.fn(),
  orderAccess: vi.fn(),
  orderDetail: vi.fn(),
  actOnOrder: vi.fn(),
  receiptLinks: vi.fn(),
  createPaymentRequest: vi.fn(),
}));
vi.mock('../lib/pay/payManage', async () => {
  const actual = await vi.importActual<typeof import('../lib/pay/payManage')>('../lib/pay/payManage');
  return { ...actual, ...api };
});
const pay = vi.hoisted(() => ({ payCurrencies: vi.fn() }));
vi.mock('../lib/pay/payOrders', async () => {
  const actual = await vi.importActual<typeof import('../lib/pay/payOrders')>('../lib/pay/payOrders');
  return { ...actual, ...pay };
});

const BIZ = '11111111-1111-4111-8111-111111111111';
const order = (over: Partial<TeamOrder> = {}): TeamOrder => ({
  id: '22222222-2222-4222-8222-222222222222', reference: 'NOP-7K2QX-M9D4T', source: 'customer',
  customer_name: 'Ada Obi', customer_email: 'ada@example.com', customer_phone: null, description: 'Logo deposit',
  customer_note: null, items: [], amount_minor: 4_500_000, currency: 'NGN', status: 'confirmation_submitted',
  status_note: null, created_at: '2026-12-19T10:00:00Z', status_changed_at: '2026-12-19T11:00:00Z', ...over,
});
const owner: OrderAccess = { owner: true, roles: [], admin: false, can_request: true };
const detail = {
  receipts: [{ id: 'r1', mime_type: 'image/jpeg', payer_name: 'Ada Obi', amount_minor: 4_500_000, paid_on: '2026-12-19', note: null, created_at: '2026-12-19T11:00:00Z' }],
  events: [{ id: 'e1', from_status: null, to_status: 'awaiting_payment', actor_role: 'customer', note: null, created_at: '2026-12-19T10:00:00Z' }],
  messages: [
    { id: 'm1', kind: 'order_started', channel: 'email', status: 'sent', attempts: 1, delivery: 'delivered', created_at: '2026-12-19T10:00:01Z', sent_at: '2026-12-19T10:00:02Z' },
    { id: 'm2', kind: 'payment_rejected', channel: 'email', status: 'queued', attempts: 1, delivery: null, created_at: '2026-12-19T12:00:00Z', sent_at: null },
    { id: 'm3', kind: 'cancelled', channel: 'email', status: 'sent', attempts: 1, delivery: 'bounced', created_at: '2026-12-19T13:00:00Z', sent_at: '2026-12-19T13:00:01Z' },
  ],
};

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  pay.payCurrencies.mockReset().mockResolvedValue(['NGN']);
  api.orderDetail.mockResolvedValue(detail);
});

describe('OrderPanel', () => {
  const mount = (o = order(), access = owner, onChanged = vi.fn()) =>
    render(<OrderPanel order={o} access={access} onClose={() => {}} onChanged={onChanged} />);

  it('warns that a receipt is not money, and shows the receipt', async () => {
    mount();
    expect(screen.getByText(/Screenshots can be edited/)).toBeInTheDocument();
    expect(await screen.findByText(/Paid from/)).toBeInTheDocument();
  });

  it('will not confirm until the person says they checked the account', async () => {
    api.actOnOrder.mockResolvedValue({ ok: true, status: 'payment_verified' });
    const onChanged = vi.fn();
    mount(order(), owner, onChanged);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm payment received' }));
    const form = screen.getByRole('form', { name: 'Confirm payment received' });
    fireEvent.submit(form);
    expect(await screen.findByText('Check your bank or wallet first.')).toBeInTheDocument();
    expect(api.actOnOrder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.submit(form);
    await waitFor(() => expect(api.actOnOrder).toHaveBeenCalledWith(expect.objectContaining({
      action: 'verify', expectedStatus: 'confirmation_submitted', checked: true,
    })));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('asks for a reason before saying the payment was not found', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Payment not found' }));
    fireEvent.submit(screen.getByRole('form', { name: 'Payment not found' }));
    expect(await screen.findByText(/Tell the customer why/)).toBeInTheDocument();
    expect(api.actOnOrder).not.toHaveBeenCalled();
  });

  it('shows support staff the order but no money buttons', async () => {
    mount(order(), { owner: false, roles: ['support'], admin: false, can_request: false });
    await screen.findByText(/Paid from/);
    expect(screen.queryByRole('button', { name: 'Confirm payment received' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).toBeNull();
  });

  it('opens a receipt through a short-lived link', async () => {
    const win = { opener: {}, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    api.receiptLinks.mockResolvedValue({ links: [{ id: 'r1', mime_type: 'image/jpeg', url: 'https://signed.example/r1' }] });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /View/ }));
    await waitFor(() => expect(win.location.href).toBe('https://signed.example/r1'));
    expect(win.opener).toBeNull();
    open.mockRestore();
  });

  it('shows the business what was sent to the customer, and whether it arrived', async () => {
    mount();
    await screen.findByText('Messages to the customer');
    expect(screen.getByText(/Order link · Email ·/)).toBeTruthy();
    expect(screen.getByText('Delivered')).toBeTruthy();
    expect(screen.getByText('Retrying')).toBeTruthy();
    expect(screen.getByText(/Bounced — the address may be wrong/)).toBeTruthy();
  });

  it('still opens the order when there are no messages to show', async () => {
    api.orderDetail.mockResolvedValue({ ...detail, messages: [] });
    mount();
    await screen.findByText(/Paid from/);
    expect(screen.queryByText('Messages to the customer')).toBeNull();
  });

  it('reloads the history when the same order changes status (found live 12-19)', async () => {
    const { rerender } = mount();
    await screen.findByText(/Paid from/);
    const calls = api.orderDetail.mock.calls.length;
    rerender(<OrderPanel order={order({ status: 'payment_rejected' })} access={owner} onClose={() => {}} onChanged={vi.fn()} />);
    await waitFor(() => expect(api.orderDetail.mock.calls.length).toBe(calls + 1));
    expect(screen.getByText(/Paid from/)).toBeTruthy(); // kept on screen, no flash back to loading
  });
});

describe('PayOrdersTab', () => {
  it('lists orders needing a check first and opens the one a notification names', async () => {
    api.orderAccess.mockResolvedValue(owner);
    api.listOrders.mockResolvedValue([order()]);
    api.countNeedsAction.mockResolvedValue(1);
    api.findOrderByReference.mockResolvedValue(order());
    render(
      <MemoryRouter>
        <PayOrdersTab businesses={[{ id: BIZ, name: 'Ada Stores' }]} initialBusinessId={BIZ} initialReference="nop-7k2qx-m9d4t" />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('button', { name: /Needs checking \(1\)/ })).toBeInTheDocument();
    await waitFor(() => expect(api.findOrderByReference).toHaveBeenCalledWith(BIZ, 'NOP-7K2QX-M9D4T'));
    expect(await screen.findByRole('button', { name: 'Confirm payment received' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Payment request/ })).toBeInTheDocument();
  });

  it('tells the owner to add payment details when none are on', async () => {
    pay.payCurrencies.mockResolvedValue([]);
    api.orderAccess.mockResolvedValue(owner);
    api.listOrders.mockResolvedValue([]);
    api.countNeedsAction.mockResolvedValue(0);
    render(<MemoryRouter><PayOrdersTab businesses={[{ id: BIZ, name: 'Ada Stores' }]} /></MemoryRouter>);
    expect(await screen.findByText(/no payment method switched on/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Payment request/ })).toBeNull();
  });
});
