import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  fetchTopUpOptions: vi.fn(), fetchMyTransfers: vi.fn(), startTransfer: vi.fn(), submitTransfer: vi.fn(),
  cancelTransfer: vi.fn(), fetchTransfer: vi.fn(), uploadTransferReceipt: vi.fn(),
}));
const topUp = vi.hoisted(() => ({ runTopUp: vi.fn(), announceBalanceChanged: vi.fn() }));
vi.mock('../lib/credits/bankTransfer', async () => ({ ...(await vi.importActual<object>('../lib/credits/bankTransfer')), ...api }));
vi.mock('../lib/credits/topUp', async () => ({ ...(await vi.importActual<object>('../lib/credits/topUp')), ...topUp }));
vi.mock('../lib/payments', async () => ({ ...(await vi.importActual<object>('../lib/payments')), paymentsLive: true }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import TopUpPanel from '../components/credits/TopUpPanel';
import {
  parseMajorToMinor, parseOptions, parseView, receiptProblem, type TopUpOptions, type TransferView,
} from '../lib/credits/bankTransfer';

const ngn = {
  code: 'NG', name: 'Nigeria', currency: 'NGN', mode: 'live' as const, paystack: true, transferBanks: ['OPay', 'Moniepoint'],
  packs: [
    { slug: 'pack.starter', name: 'Starter', credits: 100, bonus: 0, priceMinor: 500000, currency: 'NGN', featured: false },
    { slug: 'pack.growth', name: 'Growth', credits: 500, bonus: 50, priceMinor: 2000000, currency: 'NGN', featured: true },
  ],
};
const usd = {
  code: 'US', name: 'International', currency: 'USD', mode: 'live' as const, paystack: false, transferBanks: ['Grey'],
  packs: [{ slug: 'pack.usd.starter', name: 'Starter', credits: 100, bonus: 0, priceMinor: 300, currency: 'USD', featured: false }],
};
const view: TransferView = {
  reference: 'NOC-7K2QX-M4PZR', status: 'awaiting_transfer', packName: 'Growth', credits: 550, amountMinor: 2000000, currency: 'NGN',
  mode: 'live', payerName: null, paidOn: null, hasReceipt: false, submittedAt: null, rejectReason: null, createdAt: '2026-12-19T10:00:00Z',
  accounts: [{ id: 'a1', provider: 'OPay', currency: 'NGN', accountName: 'NowOpen Africa', accountNumber: '0000000000', bankName: null,
    routingNumber: null, swiftCode: null, accountType: null, bankAddress: null, instructions: 'Use your reference.' }],
};

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  Object.values(topUp).forEach((f) => f.mockReset());
  api.fetchMyTransfers.mockResolvedValue([]);
});

describe('TopUpPanel', () => {
  it('says top-ups are closed when no market is open', async () => {
    api.fetchTopUpOptions.mockResolvedValue({ signedIn: true, markets: [] } satisfies TopUpOptions);
    render(<TopUpPanel />);
    expect(await screen.findByText('Top-ups are not open yet.')).toBeTruthy();
  });

  it('offers Paystack and bank transfer for naira, with the featured pack chosen', async () => {
    api.fetchTopUpOptions.mockResolvedValue({ signedIn: true, markets: [ngn] });
    render(<TopUpPanel />);
    expect(await screen.findByRole('button', { name: /Card, bank app or USSD/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Bank transfer \(OPay, Moniepoint\)/ })).toBeTruthy();
    expect((screen.getAllByRole('radio')[1] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Card, bank app or USSD/ }));
    await waitFor(() => expect(topUp.runTopUp).toHaveBeenCalledWith('pack.growth'));
  });

  it('dollars offer bank transfer only (Grey), never Paystack', async () => {
    api.fetchTopUpOptions.mockResolvedValue({ signedIn: true, markets: [ngn, usd] });
    render(<TopUpPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pay in USD' }));
    expect(screen.queryByRole('button', { name: /Card, bank app or USSD/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Bank transfer \(Grey\)/ }));
    await waitFor(() => expect(api.startTransfer).toHaveBeenCalledWith('pack.usd.starter', 'US'));
  });

  it('starts a transfer, shows the reference and account, then sends the details with a receipt', async () => {
    api.fetchTopUpOptions.mockResolvedValue({ signedIn: true, markets: [ngn] });
    api.startTransfer.mockResolvedValue(view);
    api.uploadTransferReceipt.mockResolvedValue('u1/NOC-7K2QX-M4PZR-1.png');
    api.submitTransfer.mockResolvedValue({ ...view, status: 'submitted', payerName: 'Tunde Bello' });
    render(<TopUpPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Bank transfer/ }));
    expect(await screen.findByText('NOC-7K2QX-M4PZR')).toBeTruthy();
    expect(screen.getByText('0000000000')).toBeTruthy();
    expect(screen.getByText(/Send exactly/).textContent).toMatch(/20,000/);
    const send = screen.getByRole('button', { name: /I've sent/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Name on the account you paid from'), { target: { value: 'Tunde Bello' } });
    const file = new File(['x'], 'r.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Receipt or screenshot/), { target: { files: [file] } });
    fireEvent.click(send);
    await waitFor(() => expect(api.submitTransfer).toHaveBeenCalledWith('NOC-7K2QX-M4PZR', 'Tunde Bello', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 'u1/NOC-7K2QX-M4PZR-1.png'));
    expect(api.uploadTransferReceipt).toHaveBeenCalledWith('u1', 'NOC-7K2QX-M4PZR', file);
    expect(await screen.findByText(/We're checking our account/)).toBeTruthy();
  });

  it('shows a rejection reason and lets the buyer send again', async () => {
    api.fetchTopUpOptions.mockResolvedValue({ signedIn: true, markets: [ngn] });
    api.fetchMyTransfers.mockResolvedValue([{ reference: view.reference, status: 'rejected', amountMinor: 2000000, currency: 'NGN', credits: 550, createdAt: view.createdAt, rejectReason: 'No transfer yet' }]);
    api.fetchTransfer.mockResolvedValue({ ...view, status: 'rejected', rejectReason: 'No transfer yet' });
    render(<TopUpPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    expect(await screen.findByText(/couldn't match it yet: No transfer yet/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /I've sent/ })).toBeTruthy();
  });
});

describe('bank transfer helpers', () => {
  it('parses options and views from the database shape', () => {
    const o = parseOptions({ signed_in: true, markets: [{ code: 'NG', name: 'Nigeria', currency: 'NGN', mode: 'live', paystack: true, transfer_banks: ['OPay'], packs: [{ slug: 'p', name: 'P', credits: 100, bonus: 0, price_minor: 500000, currency: 'NGN', featured: true }] }] });
    expect(o.markets[0].transferBanks).toEqual(['OPay']);
    expect(o.markets[0].packs[0].priceMinor).toBe(500000);
    const v = parseView({ reference: 'NOC-AAAAA-BBBBB', status: 'submitted', amount_minor: '300', currency: 'USD', accounts: [{ id: 'x', provider: 'Grey', routing_number: '026073150' }] });
    expect(v.amountMinor).toBe(300);
    expect(v.accounts[0].routingNumber).toBe('026073150');
    expect(v.accounts[0].swiftCode).toBeNull();
  });

  it('checks receipts and typed amounts', () => {
    expect(receiptProblem({ type: 'image/png', size: 1000 })).toBeNull();
    expect(receiptProblem({ type: 'image/gif', size: 1000 })).toMatch(/JPG/);
    expect(receiptProblem({ type: 'application/pdf', size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
    expect(parseMajorToMinor('20,000')).toBe(2000000);
    expect(parseMajorToMinor('3.5')).toBe(350);
    expect(parseMajorToMinor('12.345')).toBeNull();
    expect(parseMajorToMinor('abc')).toBeNull();
  });
});

describe('migration 20261219080000 (static)', () => {
  const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/20261219080000_noc_bank_transfer.sql'), 'utf8')
    .replace(/--[^\n]*/g, '');

  it('never seeds a receiving account and keeps account numbers out of the audit log', () => {
    // The only insert is the admin save function's, from its parameters.
    expect(sql.match(/INSERT INTO public\.noc_receiving_accounts/gi)?.length).toBe(1);
    expect(sql).toMatch(/VALUES \(btrim\(p_provider\)/);
    expect(sql).toMatch(/to_jsonb\(a\) - 'account_number'/);
    expect(sql).toMatch(/'account_last4', right\(btrim\(p_account_number\), 4\)/);
  });

  it('credits only through an admin, at the exact price, as bought credits', () => {
    const fn = sql.slice(sql.indexOf('FUNCTION public.noc_admin_confirm_transfer'), sql.indexOf('FUNCTION public.noc_admin_reject_transfer'));
    expect(fn).toMatch(/IF NOT public\.is_admin\(\)/);
    expect(fn).toMatch(/p_received_minor <> o\.price_minor/);
    expect(fn).toMatch(/FOR UPDATE/);
    expect(fn).toMatch(/'purchased'/);
    const submit = sql.slice(sql.indexOf('FUNCTION public.noc_submit_transfer'), sql.indexOf('FUNCTION public.noc_cancel_transfer'));
    expect(submit).not.toMatch(/credit_apply/);
  });

  it('keeps the receipts bucket private, own folder only, and blocks anon', () => {
    expect(sql).toMatch(/'noc-transfer-receipts', 'noc-transfer-receipts', false/);
    expect(sql).toMatch(/\(storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.noc_accounts_for\(text\) FROM PUBLIC, anon, authenticated/);
  });

  it('adds the dollar market switched off with inactive packs', () => {
    expect(sql).toMatch(/\('US', 'International \(US dollars\)', 'USD', 3, [^)]*false, 'off'\)/);
    expect(sql.match(/'USD', 'US', false/g)?.length).toBe(4);
  });
});
