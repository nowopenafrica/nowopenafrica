-- Business Activation: every channel (12 December 2026).
--
-- A campaign now chooses WHO it reaches (businesses not yet claimed, claimed
-- businesses through their owners, or both) and, per step, WHICH channels:
--
--   email     unclaimed: an email with a recorded source; claimed: the owner's sign-in email
--   inapp     claimed only: the bell on the owner's dashboard
--   whatsapp  only people WhatsApp lets NowOpen message: opted in (approved
--             template), or wrote to NowOpen in the last 24 hours (session message)
--   sms       a phone with a recorded source (unclaimed) or the owner's listing phone
--   social    Instagram, Facebook, LinkedIn cannot be messaged first through
--             their APIs: a task is queued for a person to send by hand
--
-- One opt-out on any channel stops every channel. WhatsApp and SMS each have
-- their own switch, off by default; in-app and hand-sent tasks need only the
-- main activation switch. Email still needs email_outreach_enabled.

insert into public.feature_flags (key, enabled, label, description, default_when_unreachable)
values
  ('activation_channel_whatsapp', false, 'Activation: WhatsApp',
   'Lets running activation campaigns message eligible businesses from the official WhatsApp number: people who opted in, or who wrote to NowOpen in the last 24 hours.',
   false),
  ('activation_channel_sms', false, 'Activation: SMS',
   'Lets running activation campaigns send SMS. Needs an SMS provider configured on the server.',
   false)
on conflict (key) do nothing;

alter table public.claimreach_outreach drop constraint if exists claimreach_outreach_channel_check;
alter table public.claimreach_outreach add constraint claimreach_outreach_channel_check
  check (channel in ('whatsapp', 'sms', 'email', 'social', 'inapp'));

-- A business reachable only by WhatsApp or in-app has no email to record here.
alter table public.activation_enrollments alter column contact drop not null;

alter table public.activation_events drop constraint if exists activation_events_kind_check;
alter table public.activation_events add constraint activation_events_kind_check check (kind in (
  'enrolled', 'sent', 'send_failed', 'delivered', 'bounced', 'complained',
  'opened', 'clicked', 'claim_link_opened', 'unsubscribed', 'stopped',
  'completed', 'claim_started', 'claimed', 'test_sent',
  'campaign_approved', 'campaign_started', 'campaign_paused', 'campaign_finished',
  'step_skipped', 'task_created', 'task_done', 'task_skipped',
  'whatsapp_opt_in', 'whatsapp_opt_out'));

/*
 * The contact view gains, at the end (a view can only grow at the end):
 *   owner_user_id, owner_email   claimed businesses: the owner's account
 *   sms_phone, sms_phone_source  a phone a campaign may text
 *   wa_phone, wa_status          WhatsApp: opted_in | window | not_opted_in | opted_out | none
 *   social_links, has_social     for hand-sent tasks
 *   any_suppressed               an opt-out on ANY channel for this business or one of its contacts
 */
create or replace view public.activation_contacts as
select
  b.id                      as business_id,
  b.name,
  b.username,
  b.category,
  b.location,
  b.source_name,
  b.claim_status,
  b.created_at,
  (coalesce(b.source_name, '') <> 'Wikidata')                           as owner_run,
  nullif(lower(btrim(b.email)), '')                                     as listing_email,
  em.email,
  em.email_source_url,
  em.email_seen_at,
  em.email_origin,
  coalesce(em.email_verified, false)                                    as email_verified,
  (coalesce(btrim(b.phone), '') <> '' or ph.found)                      as has_phone,
  (coalesce(btrim(b.whatsapp), '') <> '' or wa.found)                   as has_whatsapp,
  (coalesce(b.social_links::text, '') ilike '%instagram%')              as has_instagram,
  (coalesce(btrim(b.website), '') <> '')                                as has_website,
  coalesce(sup.suppressed, false)                                       as suppressed,
  case
    when b.claim_status = 'claimed' then 'claimed'
    when em.email is not null and coalesce(sup.suppressed, false) then 'suppressed'
    when em.email is not null then 'ready'
    when coalesce(btrim(b.email), '') <> '' or coalesce(btrim(b.phone), '') <> ''
      or coalesce(btrim(b.whatsapp), '') <> ''
      or coalesce(b.social_links::text, '') ilike '%instagram%'
      or ph.found or wa.found then 'unverified'
    else 'missing'
  end                                                                    as contact_status,
  -- appended 20261213030000
  ow.user_id                                                             as owner_user_id,
  ow.email                                                               as owner_email,
  case when b.claim_status = 'claimed'
       then coalesce(nullif(btrim(b.phone), ''), nullif(btrim(b.whatsapp), ''))
       else sp.phone end                                                 as sms_phone,
  case when b.claim_status = 'claimed'
       then case when coalesce(btrim(b.phone), '') <> '' or coalesce(btrim(b.whatsapp), '') <> ''
                 then 'owner' end
       else sp.source_url end                                            as sms_phone_source,
  case when wt.status in ('opted_in', 'window') then wt.phone end       as wa_phone,
  coalesce(wt.status,
           case when coalesce(btrim(b.whatsapp), '') <> '' or wa.found then 'not_opted_in' else 'none' end)
                                                                         as wa_status,
  b.social_links,
  (coalesce(b.social_links::text, '') ~* '(instagram|facebook|linkedin|tiktok|twitter|x\.com)')
                                                                         as has_social,
  coalesce(asup.suppressed, false)                                       as any_suppressed
from public.businesses b
left join lateral (
  select x.email, x.email_source_url, x.email_seen_at, x.email_origin, x.email_verified
    from (
      select lower(btrim(b.email)) as email, e.source_url as email_source_url,
             e.observed_at as email_seen_at, 'listing'::text as email_origin,
             (e.status in ('owner_confirmed', 'admin_verified')) as email_verified, 1 as pri
        from public.business_evidence e
       where e.business_id = b.id
         and e.field_name = 'email'
         and coalesce(btrim(b.email), '') <> ''
         and lower(btrim(e.field_value)) = lower(btrim(b.email))
         and e.status in ('owner_confirmed','admin_verified','source_confirmed','multiple_sources','single_source')
         and coalesce(btrim(e.source_url), '') <> ''
         and e.superseded_at is null
      union all
      select lower(btrim(f.value)), f.source_url, f.found_at, 'finding', false, 2
        from public.business_contact_findings f
       where f.business_id = b.id
         and f.kind = 'email'
         and coalesce(btrim(f.value), '') <> ''
         and coalesce(btrim(f.source_url), '') <> ''
    ) x
   order by x.pri, x.email_seen_at desc nulls last
   limit 1
) em on true
left join lateral (
  select true as found from public.business_contact_findings f
   where f.business_id = b.id and f.kind = 'phone' limit 1
) ph on true
left join lateral (
  select true as found from public.business_contact_findings f
   where f.business_id = b.id and f.kind = 'whatsapp' limit 1
) wa on true
left join lateral (
  select true as suppressed from public.claimreach_suppressions s
   where (s.business_id = b.id or (em.email is not null and lower(s.contact) = em.email))
     and (s.channel is null or s.channel in ('email', 'any'))
     and (s.expires_at is null or s.expires_at > now())
   limit 1
) sup on true
left join lateral (
  select u.id as user_id, nullif(lower(btrim(u.email)), '') as email
    from public.users u
   where b.claim_status = 'claimed' and u.id = b.user_id
) ow on true
left join lateral (
  select y.phone, y.source_url
    from (
      select btrim(b.phone) as phone, e.source_url, 1 as pri, e.observed_at as seen
        from public.business_evidence e
       where e.business_id = b.id
         and e.field_name = 'phone'
         and coalesce(btrim(b.phone), '') <> ''
         and right(regexp_replace(e.field_value, '\D', '', 'g'), 9) = right(regexp_replace(b.phone, '\D', '', 'g'), 9)
         and e.status in ('owner_confirmed','admin_verified','source_confirmed','multiple_sources','single_source')
         and coalesce(btrim(e.source_url), '') <> ''
         and e.superseded_at is null
      union all
      select btrim(f.value), f.source_url, 2, f.found_at
        from public.business_contact_findings f
       where f.business_id = b.id
         and f.kind = 'phone'
         and coalesce(btrim(f.value), '') <> ''
         and coalesce(btrim(f.source_url), '') <> ''
    ) y
   order by y.pri, y.seen desc nulls last
   limit 1
) sp on true
left join lateral (
  select t.phone,
         case when t.marketing_consent = 'opted_out' then 'opted_out'
              when t.marketing_consent = 'opted_in' then 'opted_in'
              when t.last_inbound_at > now() - interval '24 hours' then 'window'
              else 'not_opted_in' end as status
    from public.whatsapp_threads t
   where t.business_id = b.id
      or t.phone = nullif(regexp_replace(coalesce(b.whatsapp, ''), '\D', '', 'g'), '')
      or t.phone = nullif(regexp_replace(coalesce(b.phone, ''), '\D', '', 'g'), '')
   order by (t.business_id = b.id) desc nulls last, t.last_inbound_at desc nulls last
   limit 1
) wt on true
left join lateral (
  -- A person asking to stop, or a complaint, stops every channel. A bounced or
  -- wrong address only removes that address (activation_destinations).
  select true as suppressed from public.claimreach_suppressions s
   where (s.expires_at is null or s.expires_at > now())
     and s.reason in ('opt_out', 'removal', 'complaint', 'legal_request', 'admin_suppression')
     and (s.business_id = b.id
          or lower(s.contact) in (em.email, ow.email, wt.phone)
          or s.contact in (sp.phone, btrim(b.phone), btrim(b.whatsapp)))
   limit 1
) asup on true
where b.is_listable;

revoke all on public.activation_contacts from public, anon, authenticated;

-- ── Where a business can be reached, by channel ────────────────────────────

/* An address on the opt-out list for any reason (a bounce included) is never used again. */
create or replace function public.activation_contact_blocked(p_contact text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_contact is not null and exists (
    select 1 from public.claimreach_suppressions s
     where lower(s.contact) = lower(btrim(p_contact))
       and (s.expires_at is null or s.expires_at > now()))
$$;
revoke all on function public.activation_contact_blocked(text) from public, anon, authenticated;

/* The address on each channel a campaign may use for this business; absent keys are unreachable. */
create or replace function public.activation_destinations(c public.activation_contacts)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email text := case when c.claim_status = 'claimed' then c.owner_email else c.email end;
begin
  return jsonb_strip_nulls(jsonb_build_object(
    'email',    case when not public.activation_contact_blocked(v_email) then v_email end,
    'inapp',    case when c.claim_status = 'claimed' then c.owner_user_id::text end,
    'whatsapp', case when not public.activation_contact_blocked(c.wa_phone) then c.wa_phone end,
    'sms',      case when not public.activation_contact_blocked(c.sms_phone) then c.sms_phone end,
    'social',   case when c.has_social then 'profile' end));
end $$;
revoke all on function public.activation_destinations(public.activation_contacts) from public, anon, authenticated;

/* Every channel any step of a campaign uses. A step without channels is email (campaigns from before this migration). */
create or replace function public.activation_step_channels(p_step jsonb)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct ch), array['email'])
    from jsonb_array_elements_text(coalesce(p_step -> 'channels', '["email"]'::jsonb)) ch
$$;

create or replace function public.activation_campaign_channels(p_steps jsonb)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct ch), array['email'])
    from jsonb_array_elements(p_steps) s,
         unnest(public.activation_step_channels(s)) ch
$$;

create or replace function public.activation_reachable(c public.activation_contacts, p_channels text[])
returns boolean
language sql
stable
as $$
  select not c.any_suppressed
     and public.activation_destinations(c) ?| p_channels
$$;

create or replace function public.activation_audience_match(p_audience jsonb, c public.activation_contacts)
returns boolean
language sql
immutable
as $$
  select (case coalesce(p_audience->>'claim_state', 'unclaimed')
            when 'claimed' then c.claim_status = 'claimed'
            when 'all' then true
            else c.claim_status <> 'claimed' end)
     -- A claimed business has an owner, whatever its source.
     and (coalesce((p_audience->>'owner_run_only')::boolean, true) = false
          or c.owner_run or c.claim_status = 'claimed')
     and (jsonb_array_length(coalesce(p_audience->'categories', '[]'::jsonb)) = 0
          or c.category in (select jsonb_array_elements_text(p_audience->'categories')))
     and (jsonb_array_length(coalesce(p_audience->'locations', '[]'::jsonb)) = 0
          or exists (select 1 from jsonb_array_elements_text(p_audience->'locations') l
                      where c.location ilike '%' || l || '%'))
$$;

-- ── Campaign rules ──────────────────────────────────────────────────────────

/*
 * The guard now also checks that a campaign's messages fit who it reaches:
 * "Claim your business" never goes to an owner, owner messages never go to a
 * business nobody has claimed. A campaign for both uses the claim messages;
 * claimed businesses in it automatically get the owner version of each.
 */
create or replace function public.activation_campaign_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_state text := coalesce(new.audience->>'claim_state', 'unclaimed');
  s jsonb;
  ch text;
begin
  if v_state not in ('unclaimed', 'claimed', 'all') then
    raise exception 'Choose who the campaign reaches.' using errcode = '22023';
  end if;
  for s in select * from jsonb_array_elements(new.steps) loop
    if (s->>'template' like 'owner\_%') <> (v_state = 'claimed') then
      raise exception '%', case when v_state = 'claimed'
        then 'A campaign for claimed businesses uses owner messages only.'
        else 'Owner messages are only for campaigns that reach claimed businesses.' end
        using errcode = '22023';
    end if;
    if s ? 'channels' and (jsonb_typeof(s->'channels') <> 'array' or jsonb_array_length(s->'channels') = 0) then
      raise exception 'Every step needs at least one channel.' using errcode = '22023';
    end if;
    for ch in select jsonb_array_elements_text(coalesce(s->'channels', '["email"]'::jsonb)) loop
      if ch not in ('email', 'inapp', 'whatsapp', 'sms', 'social') then
        raise exception 'Unknown channel %.', ch using errcode = '22023';
      end if;
      if ch = 'inapp' and v_state = 'unclaimed' then
        raise exception 'In-app messages need an owner account: only for claimed businesses.' using errcode = '22023';
      end if;
    end loop;
  end loop;

  new.updated_at := now();
  if tg_op = 'UPDATE' then
    if (new.audience is distinct from old.audience
        or new.steps is distinct from old.steps
        or new.channel is distinct from old.channel)
       and old.status <> 'draft' then
      if old.status = 'running' then
        raise exception 'Pause the campaign before changing who it reaches or what it sends.'
          using errcode = '22023';
      end if;
      new.status := 'draft';
      new.approved_by := null;
      new.approved_at := null;
    end if;
    if new.approved_by is distinct from old.approved_by and new.approved_by is not null then
      new.approved_by := coalesce(auth.uid(), new.approved_by);
      new.approved_at := now();
    end if;
    if old.status = 'finished' and new.status <> 'finished' then
      raise exception 'A finished campaign cannot be restarted. Create a new one.'
        using errcode = '22023';
    end if;
  else
    new.status := 'draft';
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end $$;

-- Stopping a business also withdraws its hand-sent tasks nobody has done yet.
create or replace function public.activation_stop_business(p_business uuid, p_reason text, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  for r in
    update public.activation_enrollments
       set state = 'stopped', stop_reason = p_reason, updated_at = now()
     where business_id = p_business and state = 'active'
    returning id, campaign_id
  loop
    insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail)
    values (p_business, r.campaign_id, r.id, p_kind, jsonb_build_object('reason', p_reason));
  end loop;
  update public.claimreach_outreach
     set status = 'do_not_contact', status_at = now(), error = 'Withdrawn: ' || p_reason
   where business_id = p_business and channel = 'social' and status = 'queued';
end $$;
revoke all on function public.activation_stop_business(uuid, text, text) from public, anon, authenticated;

/*
 * A claim stops CLAIM invitations only. An owner campaign carries on: the
 * claim is exactly what it is for.
 */
create or replace function public.activation_on_claim()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  if tg_op = 'INSERT' then
    for r in
      update public.activation_enrollments e
         set state = 'stopped', stop_reason = 'claim_started', updated_at = now()
        from public.activation_campaigns ac
       where ac.id = e.campaign_id
         and e.business_id = new.business_id and e.state = 'active'
         and coalesce(ac.audience->>'claim_state', 'unclaimed') = 'unclaimed'
      returning e.id, e.campaign_id
    loop
      insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail)
      values (new.business_id, r.campaign_id, r.id, 'claim_started', jsonb_build_object('reason', 'claim_started'));
    end loop;
    update public.claimreach_outreach
       set status = 'claim_started', status_at = now()
     where business_id = new.business_id
       and status in ('sent', 'delivered', 'opened', 'clicked', 'replied');
  elsif new.status = 'approved' and old.status is distinct from 'approved' then
    insert into public.activation_events (business_id, kind, detail)
    values (new.business_id, 'claimed', jsonb_build_object('claim_id', new.id));
    update public.claimreach_outreach
       set status = 'claimed', status_at = now()
     where business_id = new.business_id
       and status in ('sent', 'delivered', 'opened', 'clicked', 'replied', 'claim_started');
  end if;
  return new;
end $$;

/*
 * An opt-out, removal request or complaint on ANY channel stops every active
 * enrollment it covers. A bounced or wrong address only removes that address:
 * the business may still be reachable another way, and the sender stops it
 * by itself if no way is left.
 */
create or replace function public.activation_on_suppression()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  if new.reason not in ('opt_out', 'removal', 'complaint', 'legal_request', 'admin_suppression') then
    return new;
  end if;
  for r in
    select distinct e.business_id
      from public.activation_enrollments e
     where e.state = 'active'
       and (e.business_id = new.business_id or lower(e.contact) = lower(btrim(new.contact)))
  loop
    perform public.activation_stop_business(r.business_id, new.reason,
      case when new.reason = 'opt_out' then 'unsubscribed' else 'stopped' end);
  end loop;
  return new;
end $$;

-- ── WhatsApp consent ────────────────────────────────────────────────────────

/*
 * Inbound messages: STOP opts out (unchanged), and the opt-in sentence that
 * NowOpen's "Chat with us on WhatsApp" links pre-type opts in. Only the
 * person's own message can opt them in. STOP always wins.
 */
create or replace function public.whatsapp_thread_from_inbound()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_preview text;
  v_stop boolean;
  v_optin boolean;
begin
  -- Only well-formed WhatsApp ids become threads; anything else stays a raw row.
  if new.from_phone !~ '^[1-9][0-9]{7,14}$' then
    return new;
  end if;

  v_preview := coalesce(left(new.body, 160), '[' || coalesce(new.message_type, 'message') || ']');
  -- The person's own word to stop marketing. Matched exactly, not by containment.
  v_stop := upper(btrim(coalesce(new.body, ''))) in ('STOP', 'UNSUBSCRIBE', 'STOP ALL', 'OPT OUT');
  v_optin := not v_stop and (
    upper(btrim(coalesce(new.body, ''))) in ('START', 'SUBSCRIBE')
    or lower(coalesce(new.body, '')) like '%send me updates about my business on whatsapp%');

  insert into public.whatsapp_threads as t
    (phone, display_name, business_id, last_inbound_at, last_message_preview, unread_count,
     marketing_consent, consent_at, consent_source)
  values
    (new.from_phone, new.sender_name, new.business_id, new.received_at, v_preview, 1,
     case when v_stop then 'opted_out' when v_optin then 'opted_in' else 'unknown' end,
     case when v_stop or v_optin then new.received_at end,
     case when v_stop then 'whatsapp_keyword' when v_optin then 'whatsapp_message' end)
  on conflict (phone) do update set
    display_name = coalesce(excluded.display_name, t.display_name),
    business_id = coalesce(t.business_id, excluded.business_id),
    last_inbound_at = greatest(coalesce(t.last_inbound_at, excluded.last_inbound_at), excluded.last_inbound_at),
    last_message_preview = case
      when t.last_inbound_at is null or excluded.last_inbound_at >= t.last_inbound_at
        then excluded.last_message_preview else t.last_message_preview end,
    unread_count = t.unread_count + 1,
    -- A new message reopens a resolved conversation; somebody needs to look.
    status = case when t.status = 'resolved' then 'open' else t.status end,
    marketing_consent = case when v_stop then 'opted_out' when v_optin then 'opted_in' else t.marketing_consent end,
    consent_at = case when v_stop or v_optin then excluded.consent_at else t.consent_at end,
    consent_source = case when v_stop then 'whatsapp_keyword' when v_optin then 'whatsapp_message' else t.consent_source end,
    updated_at = now();

  return new;
end;
$$;

/* A WhatsApp opt-out joins the opt-out list, so it stops email, SMS and every other channel too. */
create or replace function public.activation_whatsapp_consent_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.marketing_consent = 'opted_out'
     and (tg_op = 'INSERT' or old.marketing_consent is distinct from 'opted_out') then
    insert into public.claimreach_suppressions (business_id, contact, channel, reason, source, notes)
    values (new.business_id, new.phone, 'whatsapp', 'opt_out', 'whatsapp_stop',
            'Opted out on WhatsApp (' || coalesce(new.consent_source, 'unknown') || ').')
    on conflict do nothing;
    if new.business_id is not null then
      insert into public.activation_events (business_id, kind, channel, detail, actor)
      values (new.business_id, 'whatsapp_opt_out', 'whatsapp', jsonb_build_object('source', new.consent_source), null);
    end if;
  elsif new.marketing_consent = 'opted_in'
     and (tg_op = 'INSERT' or old.marketing_consent is distinct from 'opted_in')
     and new.business_id is not null then
    insert into public.activation_events (business_id, kind, channel, detail, actor)
    values (new.business_id, 'whatsapp_opt_in', 'whatsapp', jsonb_build_object('source', new.consent_source), null);
  end if;
  return new;
end $$;

drop trigger if exists trg_activation_whatsapp_consent on public.whatsapp_threads;
create trigger trg_activation_whatsapp_consent
  after insert or update of marketing_consent on public.whatsapp_threads
  for each row execute function public.activation_whatsapp_consent_changed();

/*
 * Owner dashboard: "Get updates on WhatsApp". Only the business's own owner
 * can call it, for their own business. A fresh, explicit opt-in by the person
 * lifts an earlier WhatsApp STOP for that same number; nothing else can.
 */
create or replace function public.activation_whatsapp_opt_in(p_business uuid, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.businesses;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  select * into b from public.businesses where id = p_business;
  if b.id is null or b.user_id is distinct from auth.uid() or b.claim_status <> 'claimed' then
    raise exception 'Only the owner of this business can do that.' using errcode = '42501';
  end if;
  if v_phone !~ '^[1-9][0-9]{7,14}$' then
    raise exception 'Enter the WhatsApp number with its country code, for example +234 803 000 0000.' using errcode = '22023';
  end if;

  delete from public.claimreach_suppressions
   where contact = v_phone and channel = 'whatsapp' and source = 'whatsapp_stop';

  insert into public.whatsapp_threads as t
    (phone, display_name, business_id, source, marketing_consent, consent_at, consent_source)
  values (v_phone, b.name, b.id, 'manual', 'opted_in', now(), 'owner_dashboard')
  on conflict (phone) do update set
    business_id = coalesce(t.business_id, excluded.business_id),
    display_name = coalesce(t.display_name, excluded.display_name),
    marketing_consent = 'opted_in', consent_at = now(), consent_source = 'owner_dashboard',
    updated_at = now();

  return jsonb_build_object('ok', true, 'phone', v_phone);
end $$;
revoke all on function public.activation_whatsapp_opt_in(uuid, text) from public, anon;
grant execute on function public.activation_whatsapp_opt_in(uuid, text) to authenticated;

create or replace function public.activation_whatsapp_opt_out(p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare b public.businesses;
begin
  select * into b from public.businesses where id = p_business;
  if b.id is null or b.user_id is distinct from auth.uid() then
    raise exception 'Only the owner of this business can do that.' using errcode = '42501';
  end if;
  update public.whatsapp_threads
     set marketing_consent = 'opted_out', consent_at = now(), consent_source = 'owner_dashboard', updated_at = now()
   where business_id = p_business and marketing_consent <> 'opted_out';
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.activation_whatsapp_opt_out(uuid) from public, anon;
grant execute on function public.activation_whatsapp_opt_out(uuid) to authenticated;

create or replace function public.activation_whatsapp_status(p_business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare b public.businesses; t public.whatsapp_threads;
begin
  select * into b from public.businesses where id = p_business;
  if b.id is null or b.user_id is distinct from auth.uid() then
    raise exception 'Only the owner of this business can do that.' using errcode = '42501';
  end if;
  select * into t from public.whatsapp_threads where business_id = p_business
   order by (marketing_consent = 'opted_in') desc, updated_at desc limit 1;
  return jsonb_build_object('phone', t.phone, 'consent', coalesce(t.marketing_consent, 'unknown'),
                            'suggested', coalesce(nullif(btrim(b.whatsapp), ''), nullif(btrim(b.phone), '')));
end $$;
revoke all on function public.activation_whatsapp_status(uuid) from public, anon;
grant execute on function public.activation_whatsapp_status(uuid) to authenticated;

-- ── Audience and enrollment (admin) ─────────────────────────────────────────

create or replace function public.activation_campaign_audience(p_campaign uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_aud   jsonb;
  v_chans text[];
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;
  select audience, public.activation_campaign_channels(steps) into v_aud, v_chans
    from public.activation_campaigns where id = p_campaign;
  if v_aud is null then
    raise exception 'No such campaign.' using errcode = 'P0002';
  end if;
  return (
    with m as (
      select c.*, public.activation_destinations(c) as dest
        from public.activation_contacts c
       where public.activation_audience_match(v_aud, c)
    )
    select jsonb_build_object(
      'channels', to_jsonb(v_chans),
      'matches', count(*),
      'claimed', count(*) filter (where claim_status = 'claimed'),
      'reachable', count(*) filter (where not any_suppressed and dest ?| v_chans),
      'ready_free', count(*) filter (where not any_suppressed and dest ?| v_chans
                       and not exists (select 1 from public.activation_enrollments e
                                        where e.business_id = m.business_id
                                          and (e.state = 'active' or e.campaign_id = p_campaign))),
      'unreachable', count(*) filter (where not any_suppressed and not (dest ?| v_chans)),
      'suppressed', count(*) filter (where any_suppressed),
      'by_channel', jsonb_build_object(
        'email',    count(*) filter (where not any_suppressed and dest ? 'email'),
        'inapp',    count(*) filter (where not any_suppressed and dest ? 'inapp'),
        'whatsapp', count(*) filter (where not any_suppressed and dest ? 'whatsapp'),
        'sms',      count(*) filter (where not any_suppressed and dest ? 'sms'),
        'social',   count(*) filter (where not any_suppressed and dest ? 'social')),
      'whatsapp', jsonb_build_object(
        'details',      count(*) filter (where wa_status <> 'none'),
        'opted_in',     count(*) filter (where wa_status = 'opted_in'),
        'window',       count(*) filter (where wa_status = 'window'),
        'not_opted_in', count(*) filter (where wa_status = 'not_opted_in'),
        'opted_out',    count(*) filter (where wa_status = 'opted_out')),
      'enrolled', (select count(*) from public.activation_enrollments e where e.campaign_id = p_campaign),
      'sample', (select coalesce(jsonb_agg(jsonb_build_object('business_id', s.business_id, 'name', s.name,
                   'location', s.location, 'claimed', s.claim_status = 'claimed',
                   'channels', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(s.dest) k
                                 where k = any (v_chans)))), '[]'::jsonb)
                   from (select * from m where not any_suppressed and dest ?| v_chans
                          order by (claim_status = 'claimed') desc, created_at desc limit 8) s)
    )
    from m
  );
end $$;
revoke all on function public.activation_campaign_audience(uuid) from public, anon;
grant execute on function public.activation_campaign_audience(uuid) to authenticated;

create or replace function public.activation_campaign_action(p_campaign uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c        public.activation_campaigns;
  v_added  integer := 0;
  v_kind   text;
  v_chans  text[];
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select * into c from public.activation_campaigns where id = p_campaign for update;
  if c.id is null then
    raise exception 'No such campaign.' using errcode = 'P0002';
  end if;
  v_chans := public.activation_campaign_channels(c.steps);

  if p_action = 'approve' then
    if c.status <> 'draft' then raise exception 'Only a draft can be approved.' using errcode = '22023'; end if;
    update public.activation_campaigns set status = 'approved', approved_by = auth.uid() where id = c.id;
    v_kind := 'campaign_approved';
  elsif p_action = 'start' then
    if c.status not in ('approved', 'paused') then
      raise exception 'Approve the campaign before starting it.' using errcode = '22023';
    end if;
    update public.activation_campaigns set status = 'running' where id = c.id;
    v_kind := 'campaign_started';
  elsif p_action = 'pause' then
    if c.status <> 'running' then raise exception 'Only a running campaign can be paused.' using errcode = '22023'; end if;
    update public.activation_campaigns set status = 'paused' where id = c.id;
    v_kind := 'campaign_paused';
  elsif p_action = 'finish' then
    update public.activation_campaigns set status = 'finished',
           approved_by = coalesce(c.approved_by, auth.uid()) where id = c.id;
    update public.activation_enrollments set state = 'stopped', stop_reason = 'campaign_finished', updated_at = now()
     where campaign_id = c.id and state = 'active';
    update public.claimreach_outreach set status = 'do_not_contact', status_at = now(), error = 'Withdrawn: campaign finished'
     where campaign_id = c.id and channel = 'social' and status = 'queued';
    v_kind := 'campaign_finished';
  elsif p_action = 'enroll' then
    if c.status not in ('running', 'paused', 'approved') then
      raise exception 'Approve the campaign before enrolling businesses.' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown action %.', p_action using errcode = '22023';
  end if;

  if p_action in ('start', 'enroll') then
    with cand as (
      select ac.business_id, public.activation_destinations(ac) as dest
        from public.activation_contacts ac
       where public.activation_audience_match(c.audience, ac)
         and public.activation_reachable(ac, v_chans)
    ), ins as (
      insert into public.activation_enrollments (campaign_id, business_id, contact, next_due_at)
      select c.id, cand.business_id,
             coalesce(cand.dest->>'email', cand.dest->>'whatsapp', cand.dest->>'sms'), now()
        from cand
      on conflict do nothing
      returning id, business_id
    ), ev as (
      insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, channel)
      select i.business_id, c.id, i.id, 'enrolled', null from ins i
      returning 1
    )
    select count(*) into v_added from ev;
  end if;

  if v_kind is not null then
    insert into public.activation_events (campaign_id, kind) values (c.id, v_kind);
  end if;

  return jsonb_build_object('ok', true, 'enrolled', v_added);
end $$;
revoke all on function public.activation_campaign_action(uuid, text) from public, anon;
grant execute on function public.activation_campaign_action(uuid, text) to authenticated;

-- ── Sending (service only) ──────────────────────────────────────────────────

/* Move an enrollment past its current step, timed from its first send. */
create or replace function public.activation_advance(p_enrollment uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  en      public.activation_enrollments;
  v_steps jsonb;
  v_next  integer;
  v_start timestamptz;
begin
  select * into en from public.activation_enrollments where id = p_enrollment for update;
  if en.id is null or en.state <> 'active' then return; end if;
  select steps into v_steps from public.activation_campaigns where id = en.campaign_id;
  v_start := coalesce(en.started_at, now());
  v_next := en.step + 1;
  if v_next >= jsonb_array_length(v_steps) then
    update public.activation_enrollments
       set step = v_next, attempts = 0, started_at = v_start, last_sent_at = now(),
           state = 'completed', stop_reason = 'finished', updated_at = now()
     where id = en.id;
    insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, actor)
    values (en.business_id, en.campaign_id, en.id, 'completed', null);
  else
    update public.activation_enrollments
       set step = v_next, attempts = 0, started_at = v_start, last_sent_at = now(),
           next_due_at = greatest(now() + interval '1 day',
                                  v_start + make_interval(days => (v_steps -> v_next ->> 'day')::int)),
           updated_at = now()
     where id = en.id;
  end if;
end $$;
revoke all on function public.activation_advance(uuid) from public, anon, authenticated;

/*
 * Reserve the next due step of every running campaign, on every channel the
 * step names that is switched on and that the business can be reached on.
 * One ledger row per channel. Hand-sent (social) rows are tasks: they wait in
 * the queue for a person and are not returned to the sender.
 */
drop function if exists public.activation_reserve(integer);
create or replace function public.activation_reserve(p_limit integer default 20)
returns table (
  out_outreach_id uuid, out_token text, out_enrollment_id uuid, out_campaign_id uuid,
  out_campaign_name text, out_business_id uuid, out_business_name text, out_category text,
  out_location text, out_path text, out_contact text, out_template text, out_step integer,
  out_channel text, out_claimed boolean, out_wa_mode text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  e        record;
  c        public.activation_contacts;
  v_local  timestamp := now() at time zone 'Africa/Lagos';
  v_left   integer := greatest(0, least(coalesce(p_limit, 20), 50));
  v_today  integer;
  v_kind   text;
  v_tpl    text;
  v_key    text;
  v_id     uuid;
  v_stop   text;
  v_dest   jsonb;
  v_ch     text;
  v_on     text[];
  v_made   integer;
  v_auto   integer;
begin
  if not exists (select 1 from public.feature_flags where key = 'activation_outreach' and enabled) then
    return;
  end if;
  if extract(hour from v_local) < 8 or extract(hour from v_local) >= 19 or extract(dow from v_local) = 0 then
    return;
  end if;

  -- Channels switched on right now. In-app and hand-sent tasks need only the main switch.
  v_on := array['inapp', 'social']
    || case when exists (select 1 from public.feature_flags where key = 'email_outreach_enabled' and enabled)
            then array['email'] else '{}'::text[] end
    || case when exists (select 1 from public.feature_flags where key = 'activation_channel_whatsapp' and enabled)
            then array['whatsapp'] else '{}'::text[] end
    || case when exists (select 1 from public.feature_flags where key = 'activation_channel_sms' and enabled)
            then array['sms'] else '{}'::text[] end;

  for e in
    select en.*, ac.name as campaign_name, ac.steps, ac.daily_cap, ac.audience,
           b.name as business_name, b.category, b.location, b.claim_status, b.is_listable,
           case when coalesce(b.username, '') <> '' then '/business/' || b.username
                else '/businesses/' || b.id::text end as path
      from public.activation_enrollments en
      join public.activation_campaigns ac on ac.id = en.campaign_id and ac.status = 'running'
      join public.businesses b on b.id = en.business_id
     where en.state = 'active'
       and en.next_due_at <= now()
     order by en.next_due_at, en.attempts desc   -- a retry goes before a first message due at the same time
     limit 200
     for update of en skip locked
  loop
    exit when v_left = 0;
    v_kind := coalesce(e.audience->>'claim_state', 'unclaimed');
    c := null;
    select * into c from public.activation_contacts where business_id = e.business_id;

    v_stop := null;
    if v_kind = 'unclaimed' and e.claim_status = 'claimed' then v_stop := 'claimed';
    elsif v_kind = 'claimed' and e.claim_status is distinct from 'claimed' then v_stop := 'not_owner';
    elsif not e.is_listable or c.business_id is null then v_stop := 'not_listed';
    elsif v_kind = 'unclaimed' and exists (select 1 from public.business_claims bc
                   where bc.business_id = e.business_id and bc.status = 'pending') then v_stop := 'claim_started';
    elsif c.any_suppressed then v_stop := 'suppressed';
    elsif e.step >= jsonb_array_length(e.steps) then v_stop := 'finished';
    elsif not (public.activation_destinations(c) ?| public.activation_campaign_channels(e.steps)) then
      v_stop := 'contact_lost';   -- no way left to reach them on this campaign's channels
    end if;

    if v_stop is not null then
      update public.activation_enrollments
         set state = case when v_stop = 'finished' then 'completed' else 'stopped' end,
             stop_reason = v_stop, updated_at = now()
       where id = e.id;
      insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail, actor)
      values (e.business_id, e.campaign_id, e.id,
              case when v_stop = 'finished' then 'completed' else 'stopped' end,
              jsonb_build_object('reason', v_stop), null);
      continue;
    end if;

    -- Another message to this business in the last 48 hours: try again later.
    -- A message that failed never reached them, and this step's own earlier
    -- attempt is what a retry is for, so neither counts.
    if exists (select 1 from public.claimreach_outreach o
                where o.business_id = e.business_id
                  and o.created_at > now() - interval '48 hours'
                  and o.status not in ('failed', 'do_not_contact')
                  and not (o.enrollment_id = e.id and o.step = e.step)) then
      update public.activation_enrollments set next_due_at = now() + interval '6 hours', updated_at = now()
       where id = e.id;
      continue;
    end if;

    -- The campaign's daily cap counts businesses, however many channels each
    -- step uses; a business already counted today (a retry) is not counted twice.
    select count(distinct business_id) into v_today from public.claimreach_outreach
     where campaign_id = e.campaign_id and created_at >= date_trunc('day', now());
    if v_today >= e.daily_cap and not exists (
         select 1 from public.claimreach_outreach o
          where o.campaign_id = e.campaign_id and o.business_id = e.business_id
            and o.created_at >= date_trunc('day', now())) then
      -- Wait for tomorrow rather than stay due: due rows over the cap would
      -- otherwise fill every run's window and starve retries and other campaigns.
      update public.activation_enrollments
         set next_due_at = date_trunc('day', now()) + interval '1 day', updated_at = now()
       where id = e.id;
      continue;
    end if;

    v_tpl  := e.steps -> e.step ->> 'template';
    v_dest := public.activation_destinations(c);
    v_made := 0;
    v_auto := 0;

    foreach v_ch in array public.activation_step_channels(e.steps -> e.step) loop
      continue when not (v_ch = any (v_on)) or not (v_dest ? v_ch);
      -- A retry never queues a second hand task for the same step.
      if v_ch = 'social' and exists (select 1 from public.claimreach_outreach o
                                      where o.enrollment_id = e.id and o.step = e.step and o.channel = 'social') then
        v_made := v_made + 1;
        continue;
      end if;
      v_key := 'act:' || e.id::text || ':' || e.step || ':' || e.attempts || ':' || v_ch;
      v_id := null;
      insert into public.claimreach_outreach
        (business_id, contact, channel, status, status_at, campaign_id, template_key,
         idempotency_key, enrollment_id, step)
      values (e.business_id,
              case v_ch when 'email' then lower(v_dest->>v_ch) when 'social' then e.path else v_dest->>v_ch end,
              v_ch, 'queued', now(), e.campaign_id, v_tpl, v_key, e.id, e.step)
      on conflict (idempotency_key) where idempotency_key is not null do nothing
      returning id into v_id;
      continue when v_id is null;   -- already reserved by another run
      v_made := v_made + 1;

      if v_ch = 'social' then
        insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, detail, actor)
        values (e.business_id, e.campaign_id, e.id, v_id, 'task_created', 'social',
                jsonb_build_object('step', e.step, 'template', v_tpl), null);
        continue;
      end if;

      v_auto := v_auto + 1;
      out_outreach_id := v_id; out_token := v_key; out_enrollment_id := e.id;
      out_campaign_id := e.campaign_id; out_campaign_name := e.campaign_name;
      out_business_id := e.business_id; out_business_name := e.business_name;
      out_category := e.category; out_location := e.location; out_path := e.path;
      out_contact := case v_ch when 'email' then lower(v_dest->>v_ch) else v_dest->>v_ch end;
      out_template := v_tpl; out_step := e.step; out_channel := v_ch;
      out_claimed := e.claim_status = 'claimed';
      out_wa_mode := case when v_ch = 'whatsapp'
                          then case when c.wa_status = 'opted_in' then 'template' else 'session' end end;
      return next;
    end loop;

    if v_made = 0 then
      -- Nothing this step can use right now (channel off, or no address on it): move on.
      insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail, actor)
      values (e.business_id, e.campaign_id, e.id, 'step_skipped',
              jsonb_build_object('step', e.step, 'channels', e.steps -> e.step -> 'channels'), null);
      perform public.activation_advance(e.id);
      continue;
    end if;

    v_left := v_left - 1;
    if v_auto = 0 then
      perform public.activation_advance(e.id);   -- only hand-sent tasks: they do not hold the sequence
    else
      -- Hold the enrollment while its messages are in flight.
      update public.activation_enrollments set next_due_at = now() + interval '1 hour', updated_at = now()
       where id = e.id;
    end if;
  end loop;
end $$;
revoke all on function public.activation_reserve(integer) from public, anon, authenticated;

/*
 * Report one send. When every automatic channel of the step has reported:
 * any success moves the business on; all failed means the step is retried an
 * hour later, at most three times.
 */
drop function if exists public.activation_report(uuid, boolean, text, text);
create or replace function public.activation_report(p_outreach uuid, p_ok boolean,
                                                    p_provider_id text default null,
                                                    p_error text default null,
                                                    p_delivered boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o   public.claimreach_outreach;
  en  public.activation_enrollments;
  v_prefix text;
begin
  select * into o from public.claimreach_outreach where id = p_outreach for update;
  if o.id is null or o.status <> 'queued' then
    return;
  end if;
  select * into en from public.activation_enrollments where id = o.enrollment_id for update;

  if p_ok then
    update public.claimreach_outreach
       set status = case when p_delivered then 'delivered' else 'sent' end,
           status_at = now(), provider_message_id = p_provider_id, error = null
     where id = o.id;
    insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, detail, actor)
    values (o.business_id, en.campaign_id, en.id, o.id, case when p_delivered then 'delivered' else 'sent' end, o.channel,
            jsonb_build_object('step', o.step, 'template', o.template_key), null);
  else
    update public.claimreach_outreach
       set status = 'failed', status_at = now(), error = left(coalesce(p_error, 'send failed'), 400)
     where id = o.id;
    insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, detail, actor)
    values (o.business_id, en.campaign_id, en.id, o.id, 'send_failed', o.channel,
            jsonb_build_object('error', left(coalesce(p_error, ''), 400)), null);
  end if;

  if en.id is null or en.state <> 'active' or en.step <> o.step then
    return;
  end if;
  v_prefix := 'act:' || en.id::text || ':' || en.step || ':' || en.attempts || ':';

  -- Another channel of this step is still in flight: wait for it.
  if exists (select 1 from public.claimreach_outreach x
              where x.enrollment_id = en.id and x.idempotency_key like v_prefix || '%'
                and x.channel <> 'social' and x.status = 'queued') then
    return;
  end if;

  if exists (select 1 from public.claimreach_outreach x
              where x.enrollment_id = en.id and x.idempotency_key like v_prefix || '%'
                and x.channel <> 'social' and x.status <> 'failed') then
    perform public.activation_advance(en.id);
  elsif en.attempts + 1 >= 3 then
    update public.activation_enrollments
       set attempts = en.attempts + 1, state = 'stopped', stop_reason = 'send_failed', updated_at = now()
     where id = en.id;
    insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail, actor)
    values (o.business_id, en.campaign_id, en.id, 'stopped', jsonb_build_object('reason', 'send_failed'), null);
  else
    update public.activation_enrollments
       set attempts = en.attempts + 1, next_due_at = now() + interval '1 hour', updated_at = now()
     where id = en.id;
  end if;
end $$;
revoke all on function public.activation_report(uuid, boolean, text, text, boolean) from public, anon, authenticated;

-- ── Hand-sent tasks (staff) ─────────────────────────────────────────────────

create or replace function public.activation_tasks(p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(t order by t.created_at), '[]'::jsonb)
      from (
        select o.id, o.idempotency_key as token, o.template_key as template, o.step, o.created_at,
               o.business_id, b.name as business_name, b.username, b.category, b.location,
               b.social_links, (b.claim_status = 'claimed') as claimed, ac.name as campaign,
               o.contact as path
          from public.claimreach_outreach o
          join public.businesses b on b.id = o.business_id
          left join public.activation_campaigns ac on ac.id = o.campaign_id
         where o.channel = 'social' and o.status = 'queued'
         order by o.created_at
         limit greatest(1, least(coalesce(p_limit, 100), 500))
      ) t
  );
end $$;
revoke all on function public.activation_tasks(integer) from public, anon;
grant execute on function public.activation_tasks(integer) to authenticated;

/* A person sent it (recorded as sent by a person, never as delivered) or decided not to. */
create or replace function public.activation_task_done(p_outreach uuid, p_sent boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare o public.claimreach_outreach;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;
  select * into o from public.claimreach_outreach where id = p_outreach for update;
  if o.id is null or o.channel <> 'social' or o.status <> 'queued' then
    raise exception 'This task is no longer waiting.' using errcode = '22023';
  end if;
  update public.claimreach_outreach
     set status = case when p_sent then 'sent' else 'failed' end, status_at = now(),
         provider_message_id = case when p_sent then 'by_hand:' || auth.uid()::text end,
         error = case when p_sent then nullif(left(btrim(coalesce(p_note, '')), 400), '')
                      else 'Not sent by hand: ' || coalesce(nullif(left(btrim(p_note), 380), ''), 'no reason given') end
   where id = o.id;
  insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, detail)
  values (o.business_id, o.campaign_id, o.enrollment_id, o.id,
          case when p_sent then 'task_done' else 'task_skipped' end, 'social',
          jsonb_build_object('note', left(coalesce(p_note, ''), 400)));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.activation_task_done(uuid, boolean, text) from public, anon;
grant execute on function public.activation_task_done(uuid, boolean, text) to authenticated;

-- ── WhatsApp delivery receipts reach the campaign record ────────────────────

/*
 * Activation WhatsApp sends are also written to whatsapp_outbound, so they
 * appear in the WhatsApp inbox thread and receive Meta's receipts through the
 * existing webhook. This carries those receipts to the campaign ledger.
 * A failed WhatsApp delivery does NOT put the business on the opt-out list:
 * the number may simply not be on WhatsApp.
 */
create or replace function public.activation_whatsapp_receipt()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.provider_message_id is null or new.delivery_status is not distinct from old.delivery_status then
    return new;
  end if;
  if new.delivery_status = 'delivered' then
    perform public.activation_delivery_event(new.provider_message_id, 'delivered', null);
  elsif new.delivery_status = 'read' then
    perform public.activation_delivery_event(new.provider_message_id, 'delivered', null);
    perform public.activation_delivery_event(new.provider_message_id, 'opened', null);
  elsif new.delivery_status = 'failed' then
    update public.claimreach_outreach
       set status = 'failed', status_at = now(),
           error = left('WhatsApp did not deliver: ' || coalesce(new.failure_detail, new.failure_code::text, 'unknown'), 400)
     where provider_message_id = new.provider_message_id and channel = 'whatsapp'
       and status in ('sent', 'delivered');
  end if;
  return new;
end $$;

drop trigger if exists trg_activation_whatsapp_receipt on public.whatsapp_outbound;
create trigger trg_activation_whatsapp_receipt
  after update of delivery_status on public.whatsapp_outbound
  for each row execute function public.activation_whatsapp_receipt();

-- ── Reading (staff): every channel ─────────────────────────────────────────

create or replace function public.activation_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v jsonb;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total',            count(*),
    'claimed',          count(*) filter (where claim_status = 'claimed'),
    'unclaimed',        count(*) filter (where claim_status <> 'claimed'),
    'owner_run',        count(*) filter (where owner_run),
    'owner_run_unclaimed', count(*) filter (where owner_run and claim_status <> 'claimed'),
    'status', jsonb_build_object(
      'ready',      count(*) filter (where contact_status = 'ready'),
      'unverified', count(*) filter (where contact_status = 'unverified'),
      'missing',    count(*) filter (where contact_status = 'missing'),
      'suppressed', count(*) filter (where contact_status = 'suppressed'),
      'claimed',    count(*) filter (where contact_status = 'claimed')),
    'owner_run_status', jsonb_build_object(
      'ready',      count(*) filter (where owner_run and contact_status = 'ready'),
      'unverified', count(*) filter (where owner_run and contact_status = 'unverified'),
      'missing',    count(*) filter (where owner_run and contact_status = 'missing'),
      'suppressed', count(*) filter (where owner_run and contact_status = 'suppressed')),
    'channels', jsonb_build_object(
      'sourced_email', count(*) filter (where email is not null),
      'listing_email', count(*) filter (where listing_email is not null),
      'phone',         count(*) filter (where has_phone),
      'whatsapp',      count(*) filter (where has_whatsapp),
      'instagram',     count(*) filter (where has_instagram),
      'website',       count(*) filter (where has_website),
      'sms_phone',     count(*) filter (where sms_phone is not null),
      'social',        count(*) filter (where has_social)),
    'owners', jsonb_build_object(
      'email',  count(*) filter (where claim_status = 'claimed' and owner_email is not null and not any_suppressed),
      'inapp',  count(*) filter (where claim_status = 'claimed' and owner_user_id is not null and not any_suppressed)),
    'whatsapp', jsonb_build_object(
      'details',      count(*) filter (where wa_status <> 'none'),
      'opted_in',     count(*) filter (where wa_status = 'opted_in'),
      'window',       count(*) filter (where wa_status = 'window'),
      'not_opted_in', count(*) filter (where wa_status = 'not_opted_in'),
      'opted_out',    count(*) filter (where wa_status = 'opted_out'))
  ) into v
  from public.activation_contacts;

  return v || jsonb_build_object(
    'messages', coalesce((select jsonb_object_agg(status, n) from (
                  select status, count(*) n from public.claimreach_outreach group by status) m), '{}'::jsonb),
    'businesses_contacted', (select count(distinct business_id) from public.claimreach_outreach
                              where status not in ('queued', 'failed')),
    'enrollments', coalesce((select jsonb_object_agg(state, n) from (
                  select state, count(*) n from public.activation_enrollments group by state) e), '{}'::jsonb),
    'claims', coalesce((select jsonb_object_agg(status, n) from (
                  select status, count(*) n from public.business_claims group by status) c), '{}'::jsonb),
    /* A claim counts as following outreach only if a message reached that business before the claim was filed. */
    'claims_after_outreach', (select count(*) from public.business_claims c
                               where exists (select 1 from public.claimreach_outreach o
                                              where o.business_id = c.business_id
                                                and o.status not in ('queued', 'failed')
                                                and o.created_at <= c.created_at)),
    'suppressions', (select count(*) from public.claimreach_suppressions),
    'tasks_open', (select count(*) from public.claimreach_outreach where channel = 'social' and status = 'queued'),
    'messages_by_channel', coalesce((select jsonb_object_agg(channel, n) from (
                  select channel, count(*) n from public.claimreach_outreach
                   where status not in ('queued', 'failed', 'do_not_contact') group by channel) mc), '{}'::jsonb),
    'flags', coalesce((select jsonb_object_agg(key, enabled) from public.feature_flags
                        where key in ('activation_outreach', 'email_outreach_enabled',
                                      'activation_channel_whatsapp', 'activation_channel_sms')), '{}'::jsonb)
  );
end $$;

create or replace function public.activation_business_list(p_filters jsonb default '{}'::jsonb,
                                                           p_limit integer default 50,
                                                           p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := nullif(p_filters->>'status', '');
  v_owner  boolean := case when p_filters ? 'owner_run' then (p_filters->>'owner_run')::boolean end;
  v_q      text := nullif(btrim(p_filters->>'q'), '');
  v_loc    text := nullif(btrim(p_filters->>'location'), '');
  v_cat    text := nullif(btrim(p_filters->>'category'), '');
  v_chan   text := nullif(p_filters->>'channel', '');
  v_total  bigint;
  v_rows   jsonb;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;

  create temp table _act_list on commit drop as
  select c.*
    from public.activation_contacts c
   where (v_status is null or c.contact_status = v_status)
     and (v_owner is null or c.owner_run = v_owner)
     and (v_q is null or c.name ilike '%' || v_q || '%')
     and (v_loc is null or c.location ilike '%' || v_loc || '%')
     and (v_cat is null or c.category = v_cat)
     and (v_chan is null
          or (v_chan = 'email' and c.email is not null)
          or (v_chan = 'phone' and c.has_phone)
          or (v_chan = 'whatsapp' and c.has_whatsapp)
          or (v_chan = 'instagram' and c.has_instagram)
          or (v_chan = 'none' and c.contact_status = 'missing')
          or (v_chan = 'whatsapp_eligible' and c.wa_phone is not null)
          or (v_chan = 'sms' and c.sms_phone is not null)
          or (v_chan = 'social' and c.has_social));

  select count(*) into v_total from _act_list;

  select coalesce(jsonb_agg(r order by r.sort_name), '[]'::jsonb) into v_rows
    from (
      select l.business_id, l.name, l.username, l.category, l.location, l.owner_run,
             l.claim_status, l.contact_status, l.email, l.email_origin, l.email_source_url,
             l.email_seen_at, l.email_verified, l.listing_email, l.has_phone, l.has_whatsapp,
             l.has_instagram, l.has_website, l.suppressed, lower(l.name) as sort_name,
             l.owner_email, l.wa_status, (l.sms_phone is not null) as has_sms, l.has_social, l.any_suppressed,
             (select jsonb_build_object('status', o.status, 'at', o.status_at, 'channel', o.channel)
                from public.claimreach_outreach o where o.business_id = l.business_id
               order by o.created_at desc limit 1) as last_message,
             (select jsonb_build_object('campaign', ac.name, 'step', e.step, 'next_due_at', e.next_due_at)
                from public.activation_enrollments e join public.activation_campaigns ac on ac.id = e.campaign_id
               where e.business_id = l.business_id and e.state = 'active' limit 1) as enrollment
        from _act_list l
       order by lower(l.name)
       limit greatest(1, least(coalesce(p_limit, 50), 200))
      offset greatest(0, coalesce(p_offset, 0))
    ) r;

  drop table if exists _act_list;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;
