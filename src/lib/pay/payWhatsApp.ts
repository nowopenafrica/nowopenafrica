/**
 * NowOpen Pay WhatsApp alerts (phase G): each owner, manager or finance
 * member turns them on for themselves, with their own number. Separate from
 * WhatsApp marketing consent.
 */
import { supabase } from '../supabase';

export interface WhatsAppAlertStatus {
  on: boolean;
  phone: string | null;
  /** They replied STOP after turning alerts on. */
  stopped: boolean;
  /** NowOpen's switch: while off, nothing is sent (email and in-app still are). */
  switch: boolean;
  /** The listing's own number, offered to the owner as a starting point. */
  suggested: string | null;
}

export class WhatsAppAlertError extends Error {
  constructor(message: string, readonly forbidden = false) { super(message); }
}

function fail(error: { code?: string; message?: string }): never {
  if (error.code === '42501') throw new WhatsAppAlertError(error.message ?? 'Not allowed.', true);
  if (error.code === '22023') throw new WhatsAppAlertError(error.message ?? 'Check the number.');
  throw new WhatsAppAlertError('Could not save that. Try again.');
}

/** "+234 803 000 0000" style, for display only. */
export function showPhone(digits: string | null): string {
  if (!digits) return '';
  return `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`.trim();
}

/** Same rule as the database: country code required, 8–15 digits, no leading 0. */
export function phoneProblem(input: string): string | null {
  const d = input.replace(/\D/g, '');
  if (!d) return 'Enter your WhatsApp number.';
  if (d.startsWith('0') || !/^[1-9]\d{7,14}$/.test(d)) {
    return 'Enter the WhatsApp number with its country code, for example +234 803 000 0000.';
  }
  return null;
}

export async function loadWhatsAppAlert(businessId: string): Promise<WhatsAppAlertStatus> {
  const { data, error } = await supabase.rpc('pay_whatsapp_alert_status', { p_business: businessId });
  if (error) fail(error);
  return data as WhatsAppAlertStatus;
}

export async function turnOnWhatsAppAlert(businessId: string, phone: string): Promise<void> {
  const { error } = await supabase.rpc('pay_whatsapp_alert_set', { p_business: businessId, p_phone: phone });
  if (error) fail(error);
}

export async function turnOffWhatsAppAlert(businessId: string): Promise<void> {
  const { error } = await supabase.rpc('pay_whatsapp_alert_clear', { p_business: businessId });
  if (error) fail(error);
}
