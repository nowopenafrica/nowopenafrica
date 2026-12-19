import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ loadWhatsAppAlert: vi.fn(), turnOnWhatsAppAlert: vi.fn(), turnOffWhatsAppAlert: vi.fn() }));
vi.mock('../lib/pay/payWhatsApp', async () => ({ ...(await vi.importActual<object>('../lib/pay/payWhatsApp')), ...api }));

import WhatsAppAlertsCard from '../components/pay/WhatsAppAlertsCard';
import { WhatsAppAlertError, phoneProblem, showPhone } from '../lib/pay/payWhatsApp';

const off = { on: false, phone: null, stopped: false, switch: false, suggested: '+234 803 000 0000' };

beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));

describe('WhatsAppAlertsCard', () => {
  it('says plainly when NowOpen is not sending yet, and offers the listing number', async () => {
    api.loadWhatsAppAlert.mockResolvedValue(off);
    render(<WhatsAppAlertsCard businessId="b1" />);
    expect(await screen.findByText(/hasn't started sending WhatsApp alerts yet/)).toBeTruthy();
    expect((screen.getByLabelText('Your WhatsApp number') as HTMLInputElement).value).toBe('+234 803 000 0000');
  });

  it('refuses a number without a country code before calling the server', async () => {
    api.loadWhatsAppAlert.mockResolvedValue({ ...off, suggested: null });
    render(<WhatsAppAlertsCard businessId="b1" />);
    fireEvent.change(await screen.findByLabelText('Your WhatsApp number'), { target: { value: '0803 000 0000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Turn on WhatsApp alerts' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/country code/);
    expect(api.turnOnWhatsAppAlert).not.toHaveBeenCalled();
  });

  it('turns alerts on, then shows the number and a way to turn them off', async () => {
    api.loadWhatsAppAlert.mockResolvedValueOnce(off)
      .mockResolvedValueOnce({ ...off, on: true, phone: '2348030000000', switch: true });
    api.turnOnWhatsAppAlert.mockResolvedValue(undefined);
    render(<WhatsAppAlertsCard businessId="b1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on WhatsApp alerts' }));
    await waitFor(() => expect(api.turnOnWhatsAppAlert).toHaveBeenCalledWith('b1', '+234 803 000 0000'));
    expect(await screen.findByText(/On, to/)).toBeTruthy();
    api.turnOffWhatsAppAlert.mockResolvedValue(undefined);
    api.loadWhatsAppAlert.mockResolvedValueOnce(off);
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(api.turnOffWhatsAppAlert).toHaveBeenCalledWith('b1'));
  });

  it('explains a STOP and lets them restart', async () => {
    api.loadWhatsAppAlert.mockResolvedValue({ ...off, on: true, phone: '2348030000000', stopped: true, switch: true });
    render(<WhatsAppAlertsCard businessId="b1" />);
    expect(await screen.findByText(/You replied STOP/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn on WhatsApp alerts' })).toBeTruthy();
  });

  it('shows nothing to someone outside the money team', async () => {
    api.loadWhatsAppAlert.mockRejectedValue(new WhatsAppAlertError('Only the owner…', true));
    const { container } = render(<WhatsAppAlertsCard businessId="b1" />);
    await waitFor(() => expect(container.innerHTML).toBe(''));
  });

  it('phone helpers', () => {
    expect(phoneProblem('+254 712 345 678')).toBeNull();
    expect(phoneProblem('0712345678')).toMatch(/country code/);
    expect(showPhone('2348030000000')).toBe('+234 803 000 0000');
  });
});
