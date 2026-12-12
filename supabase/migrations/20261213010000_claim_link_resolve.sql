-- The claim link in an invitation opens the business's own profile.
--
-- claimreach-send links to /claim?ref=<token>, where the token is the
-- message's idempotency key (as /unsubscribe uses it). Until now the site had
-- no /claim route, so the link fell through to the /:username catch-all and
-- showed "not found".
--
-- This function turns a token into the public path of the business it was
-- sent about, and records that the link was opened. It is callable without an
-- account: the recipient has not signed up yet.
--
-- What it reveals: only the public path of a listing that is already public
-- (is_listable). A token holds a uuid, so it cannot be guessed. An unknown
-- token, or a listing that is no longer public, returns NULL and records
-- nothing.
--
-- What it records: the message moves to 'clicked', but only forward. A message
-- that has already moved further ('replied', 'claim_started', 'claimed', ...)
-- or has stopped ('opted_out', 'declined', 'failed', ...) is left alone, so a
-- second click can never undo an opt-out or a claim.

create or replace function public.claimreach_resolve_claim_link(p_ref text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row  public.claimreach_outreach;
  v_path text;
begin
  if p_ref is null or length(p_ref) = 0 or length(p_ref) > 300 then
    return null;
  end if;

  select * into v_row
    from public.claimreach_outreach
   where idempotency_key = p_ref
   limit 1;

  if v_row.id is null then
    return null;
  end if;

  select case
           when coalesce(b.username, '') <> '' then '/business/' || b.username
           else '/businesses/' || b.id::text
         end
    into v_path
    from public.businesses b
   where b.id = v_row.business_id
     and b.is_listable;

  if v_path is null then
    return null;
  end if;

  update public.claimreach_outreach
     set status = 'clicked', status_at = now()
   where id = v_row.id
     and status in ('queued', 'scheduled', 'sent', 'delivered', 'opened');

  return v_path;
end $$;

revoke all on function public.claimreach_resolve_claim_link(text) from public;
grant execute on function public.claimreach_resolve_claim_link(text) to anon, authenticated;
