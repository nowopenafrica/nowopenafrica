import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PayOrder from '../pages/PayOrder';
import MakePaymentModal from '../components/pay/MakePaymentModal';
import type { OrderView } from '../lib/pay/payOrders';

const api = vi.hoisted(() => ({ viewOrder: vi.fn(), startCustomerPayment: vi.fn(), sendReceipt: vi.fn() }));
vi.mock('../lib/pay/payOrders', async () => {
  const actual = await vi.importActual<typeof import('../lib/pay/payOrders')>('../lib/pay/payOrders');
  return { ...actual, ...api };
});
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const REF = 'NOP-7K2QX-M9D4T';

const view = (
  over: Partial<OrderView['order']> = {}, methods: OrderView['methods'] | null = null, extra: Partial<OrderView> = {},
): OrderView => ({
  receipts: [],
  can_send_receipt: ['awaiting_payment', 'payment_rejected', 'confirmation_submitted'].includes(over.status ?? 'awaiting_payment'),
  ...extra,
  order: {
    reference: REF, source: 'customer', customer_first_name: 'Ada', description: 'Logo deposit', items: [],
    amount_minor: 4_500_000, currency: 'NGN', status: 'awaiting_payment', status_note: null,
    created_at: '2026-12-19T10:00:00Z', status_changed_at: '2026-12-19T10:00:00Z', ...over,
  },
  business: { id: 'b1', name: 'Ada Stores', username: 'adastores', logo_url: null },
  methods: methods ?? [{
    id: 'm1', kind: 'bank_transfer', label: null, bank_name: 'GTBank', account_name: 'Ada Stores Ltd', account_type: null,
    branch: null, provider: null, url: null, account_number: '0123456789', instructions: 'Send a screenshot after paying',
    is_default: true, recently_changed: true,
  }],
});

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/pay" element={<PayOrder />} />
      <Route path="/pay/:reference" element={<PayOrder />} />
    </Routes>
  </MemoryRouter>,
);

describe('PayOrder page', () => {
  beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

  it('shows the amount, the account and the reference to use while the order is open', async () => {
    api.viewOrder.mockResolvedValue(view());
    at(`/pay/${REF}`);
    expect(await screen.findByText(/45,000\.00/)).toBeInTheDocument();
    expect(screen.getByText('0123456789')).toBeInTheDocument();
    expect(screen.getAllByText(REF).length).toBeGreaterThan(1);
    expect(screen.getByText(/changed these details in the last 48 hours/)).toBeInTheDocument();
    expect(screen.getByText('Waiting for your payment')).toBeInTheDocument();
    expect(screen.getByText(/NowOpen does not hold it/)).toBeInTheDocument();
    expect(api.viewOrder).toHaveBeenCalledWith(REF);
  });

  it('normalises a mistyped reference before asking', async () => {
    api.viewOrder.mockResolvedValue(view());
    at('/pay/nop-7k2qx-m9d4t');
    await screen.findByText(/45,000\.00/);
    expect(api.viewOrder).toHaveBeenCalledWith(REF);
  });

  it('says plainly when an order is cancelled and shows no account', async () => {
    api.viewOrder.mockResolvedValue(view({ status: 'cancelled' }, []));
    at(`/pay/${REF}`);
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
    expect(screen.getByText(/Do not pay for it/)).toBeInTheDocument();
    expect(screen.queryByText(/How to pay/)).toBeNull();
  });

  it('never calls a receipt sent "paid"', async () => {
    api.viewOrder.mockResolvedValue(view({ status: 'confirmation_submitted' }, []));
    at(`/pay/${REF}`);
    expect(await screen.findByText('Payment confirmation sent')).toBeInTheDocument();
    expect(screen.getByText(/not yet confirmation that the money arrived/)).toBeInTheDocument();
  });

  it('warns when an open order has nowhere to pay', async () => {
    api.viewOrder.mockResolvedValue(view({}, []));
    at(`/pay/${REF}`);
    expect(await screen.findByText(/no payment details on NowOpen at the moment/)).toBeInTheDocument();
  });

  it('turns a garbage reference into the lookup form without calling the server', async () => {
    at('/pay/hello');
    expect(await screen.findByText('Find your order')).toBeInTheDocument();
    expect(api.viewOrder).not.toHaveBeenCalled();
  });
});

describe('receipts on the order page', () => {
  beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

  it('asks for the file and payer name before uploading anything', async () => {
    api.viewOrder.mockResolvedValue(view());
    at(`/pay/${REF}`);
    fireEvent.click(await screen.findByRole('button', { name: /Send receipt/ }));
    expect(await screen.findByText('Choose the screenshot or PDF of your transfer.')).toBeInTheDocument();
    expect(screen.getByText('Enter the name on the account you paid from.')).toBeInTheDocument();
    expect(api.sendReceipt).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a photo or PDF', async () => {
    api.viewOrder.mockResolvedValue(view());
    at(`/pay/${REF}`);
    const input = await screen.findByLabelText('Receipt');
    fireEvent.change(input, { target: { files: [new File(['x'], 'r.docx', { type: 'application/msword' })] } });
    expect(screen.getByText(/Send a photo \(JPG, PNG, WebP\) or a PDF/)).toBeInTheDocument();
  });

  it('sends the receipt with the amount prefilled, then reloads the order', async () => {
    api.viewOrder.mockResolvedValue(view());
    api.sendReceipt.mockResolvedValue({ status: 'confirmation_submitted' });
    at(`/pay/${REF}`);
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], 'receipt.jpg', { type: 'image/jpeg' });
    fireEvent.change(await screen.findByLabelText('Receipt'), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText('Name on the account you paid from'), { target: { value: 'Ada Obi' } });
    expect(screen.getByLabelText('Amount you sent (NGN)')).toHaveValue('45000');
    fireEvent.click(screen.getByRole('button', { name: /Send receipt/ }));
    await waitFor(() => expect(api.sendReceipt).toHaveBeenCalledWith(REF, file, expect.objectContaining({ payerName: 'Ada Obi', amount: '45000' })));
    await waitFor(() => expect(api.viewOrder).toHaveBeenCalledTimes(2));
  });

  it('lists sent receipts and folds the form away once one is in', async () => {
    api.viewOrder.mockResolvedValue(view({ status: 'confirmation_submitted' }, [], {
      receipts: [{ id: 'r1', kind: 'image', payer_name: 'Ada Obi', amount_minor: 4_500_000, paid_on: '2026-12-19', created_at: '2026-12-19T11:00:00Z' }],
    }));
    at(`/pay/${REF}`);
    expect(await screen.findByText('Receipts you sent')).toBeInTheDocument();
    expect(screen.getByText(/From Ada Obi/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send another receipt/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Receipt')).toBeNull();
  });

  it('offers no receipt form once the business has confirmed', async () => {
    api.viewOrder.mockResolvedValue(view({ status: 'payment_verified' }, []));
    at(`/pay/${REF}`);
    await screen.findByText('Payment confirmed by the business');
    expect(screen.queryByText(/receipt/i)).toBeNull();
  });
});

describe('MakePaymentModal', () => {
  beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

  const mount = () => render(
    <MemoryRouter><MakePaymentModal businessId="b1" businessName="Ada Stores" currencies={['NGN']} onClose={() => {}} /></MemoryRouter>,
  );

  it('checks the form before calling the server', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Continue to payment details/ }));
    expect(await screen.findByText('Enter the amount you agreed, as a number.')).toBeInTheDocument();
    expect(screen.getByText('Say what the payment is for.')).toBeInTheDocument();
    expect(api.startCustomerPayment).not.toHaveBeenCalled();
  });

  it('starts the order with what the customer typed', async () => {
    api.startCustomerPayment.mockResolvedValue({ reference: REF });
    mount();
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '45,000' } });
    expect(screen.getByText(/You will pay .*45,000\.00/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("What it's for"), { target: { value: 'Logo deposit' } });
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ada Obi' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue to payment details/ }));
    await waitFor(() => expect(api.startCustomerPayment).toHaveBeenCalledWith(expect.objectContaining({
      businessId: 'b1', amount: '45,000', currency: 'NGN', description: 'Logo deposit',
      customer: { name: 'Ada Obi', email: 'ada@example.com', phone: '' },
    })));
  });
});
