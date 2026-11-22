/*
  # WhatsApp: record messages sent from an admin's phone

  When the official number cannot send (24-hour window closed, Meta 131042
  billing, any Meta failure), the inbox offers the same message as a wa.me
  link that opens WhatsApp on the admin's own device. That send happens
  outside Meta's API, so NowOpen never learns whether it was delivered.

  'opened_on_phone' records exactly that and nothing more: the message was
  handed to the admin's WhatsApp app. It is never shown as sent or
  delivered, and the webhook never touches it (it has no wamid).
*/

alter table public.whatsapp_outbound drop constraint if exists whatsapp_outbound_status_check;
alter table public.whatsapp_outbound add constraint whatsapp_outbound_status_check
  check (status in ('sending', 'sent', 'failed', 'refused', 'opened_on_phone'));

comment on column public.whatsapp_outbound.status is
  'sending/sent/failed: the official Cloud API. refused: our own gate said no. opened_on_phone: handed to an admin''s WhatsApp app via wa.me; delivery unknowable.';
