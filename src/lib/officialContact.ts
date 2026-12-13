/**
 * NowOpen Africa's official WhatsApp number: +234 704 676 4907 (founder, 2026-12-13).
 *
 * One source for the whole platform. The digits live in the shared activation
 * module so the edge functions (campaign messages, the inbox) and the site
 * agree; everything on the site reads it from here.
 */
import { OFFICIAL_WHATSAPP } from '../../supabase/functions/_shared/activation';

export { OFFICIAL_WHATSAPP };

/** As people read it. */
export const OFFICIAL_WHATSAPP_DISPLAY = '+234 704 676 4907';

/** Opens a chat with NowOpen on WhatsApp, optionally with a message already written. */
export function officialWhatsAppLink(text?: string): string {
  return `https://wa.me/${OFFICIAL_WHATSAPP}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
