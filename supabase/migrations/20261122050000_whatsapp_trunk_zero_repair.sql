/*
  # Repair WhatsApp numbers saved with the local 0 after the country code

  FOUND 2026-11-22: a New chat saved "23408…" (+234 then the local trunk 0),
  a number that does not exist, so the message could never be delivered.
  `normalizePhone` now drops that 0 for countries whose numbers never
  continue with 0 after the code. This fixes rows saved before the change.

  Côte d'Ivoire (+225), Senegal (+221) and Cameroon (+237) are excluded:
  their national numbers can begin with 0. Only rows with nothing hanging
  off them are renamed, and only when the corrected number is not already
  a contact; anything else is left for an admin rather than merged blindly.
*/

with fix as (
  select t.phone as old_phone,
         m[1] || substr(t.phone, length(m[1]) + 2) as new_phone
  from public.whatsapp_threads t,
       regexp_match(t.phone, '^(234|233|254|255|256|250|251|260|263|212|27|20|44)0') as m
  where m is not null
)
update public.whatsapp_threads t
set phone = f.new_phone
from fix f
where t.phone = f.old_phone
  and f.new_phone ~ '^[1-9][0-9]{7,14}$'
  and not exists (select 1 from public.whatsapp_threads x where x.phone = f.new_phone)
  and not exists (select 1 from public.whatsapp_outbound o where o.phone = f.old_phone)
  and not exists (select 1 from public.whatsapp_thread_notes n where n.phone = f.old_phone)
  and not exists (select 1 from public.whatsapp_broadcast_recipients r where r.phone = f.old_phone);

with fix as (
  select f.id, m[1] || substr(f.wa_id, length(m[1]) + 2) as new_wa
  from public.business_contact_findings f,
       regexp_match(f.wa_id, '^(234|233|254|255|256|250|251|260|263|212|27|20|44)0') as m
  where m is not null
)
update public.business_contact_findings f
set wa_id = x.new_wa, value = '+' || x.new_wa
from fix x
where f.id = x.id
  and x.new_wa ~ '^[1-9][0-9]{7,14}$'
  and not exists (
    select 1 from public.business_contact_findings d
    where d.business_id = f.business_id and d.kind = f.kind and d.value = '+' || x.new_wa
  );
