-- Media Engine phase 2: per-channel time slots, the planner's settings and
-- results, evergreen marking, and recycling.
--
-- Every slot is seeded INACTIVE. The 5 Dec volume cut (founder-approved test)
-- and EXP-002 (Instagram Collab reels via Postiz until 28 Dec) are running;
-- the office-PC rotation still fills Facebook/Instagram at the cut volume.
-- Turning slots on is the founder's call (Admin > Brand Social > Settings).

create table if not exists public.brand_social_slots (
  id uuid primary key default gen_random_uuid(),
  channel text not null references public.brand_social_channels(id) on delete cascade,
  time_lagos text not null check (time_lagos ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  weekdays int[] not null default '{1,2,3,4,5,6,7}',
  formats text[] not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (channel, time_lagos)
);
alter table public.brand_social_slots enable row level security;
drop policy if exists brand_social_slots_admin on public.brand_social_slots;
create policy brand_social_slots_admin on public.brand_social_slots for all using (public.is_admin()) with check (public.is_admin());

alter table public.brand_social_settings add column if not exists planner_last_result jsonb;

-- Seed: the Q1 network plan's grid (28 Nov), all inactive.
insert into public.brand_social_slots (channel, time_lagos, formats, active)
select 'facebook', t, array['post','reel','carousel'], false from unnest(array['01:00','03:00','06:30','08:30','11:00','13:00','14:00','16:00','17:30','19:00','21:00','22:30']) t
on conflict (channel, time_lagos) do nothing;
insert into public.brand_social_slots (channel, time_lagos, formats, active)
select 'instagram', t, array['post','reel','carousel'], false from unnest(array['07:30','10:00','12:30','15:00','18:00','20:30']) t
on conflict (channel, time_lagos) do nothing;
insert into public.brand_social_slots (channel, time_lagos, formats, active)
select 'instagram', t, array['story'], false from unnest(array['09:00','11:30','14:00','16:30','19:30','22:00']) t
on conflict (channel, time_lagos) do nothing;
insert into public.brand_social_slots (channel, time_lagos, formats, active)
select 'threads', t, array['post','carousel'], false from unnest(array['00:00','02:00','04:00','05:00','06:00','07:00','09:00','10:30','12:00','13:30','16:30','19:30','21:30','23:00']) t
on conflict (channel, time_lagos) do nothing;
insert into public.brand_social_slots (channel, time_lagos, formats, active)
select 'x', t, array['post'], false from unnest(array['07:30','09:00','10:30','12:00','13:30','15:00','17:00','18:30','20:00','21:30']) t
on conflict (channel, time_lagos) do nothing;
insert into public.brand_social_slots (channel, time_lagos, formats, active)
select 'tiktok', t, array['reel'], false from unnest(array['08:00','14:30','20:00']) t
on conflict (channel, time_lagos) do nothing;
insert into public.brand_social_slots (channel, time_lagos, formats, active)
select 'youtube', t, array['reel'], false from unnest(array['09:15','13:15','18:15']) t
on conflict (channel, time_lagos) do nothing;

-- Evergreen marking: approved posts whose pillar ages slowly and whose caption
-- names no date or season. Spotlights stay dated (business facts change).
-- Only flags content; nothing moves until slots are switched on.
update public.brand_social_content
   set evergreen = true
 where status in ('approved','sent')
   and pillar in ('education','community','discovery','industries','creative')
   and not evergreen
   and recycled_from is null
   and experiment_id is null
   and planned_at < now()
   and caption !~* '(christmas|xmas|new year|boxing day|valentine|easter|eid|ramadan|black friday|cyber monday|2027|december|january|february|march|today|tonight|tomorrow|this week|this weekend)';

-- Recycling: copy sent evergreen posts back into the queue for one channel.
-- The copy keeps the original's approval (same words, same media) and is
-- marked recycled_from; its channel version starts pending with no time, so
-- the planner places it. Retention-gated reels are skipped, not forced.
create or replace function public.brand_social_recycle(p_channel text, p_limit int, p_after_days int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare r record; new_id uuid; n int := 0; k int;
begin
  perform set_config('brand_social.trusted', 'on', true);
  for r in
    select c.*, v.caption as v_caption, v.format as v_format
      from public.brand_social_content c
      join public.brand_social_variants v on v.content_id = c.id and v.channel = p_channel and v.dispatch_status = 'sent'
     where c.evergreen and not c.no_recycle
       and (c.expires_at is null or c.expires_at > now() + interval '1 day')
       and c.recycled_from is null
       and v.published_at < now() - make_interval(days => p_after_days)
       -- not already waiting as a copy on this channel, and no copy ran here recently
       and not exists (
         select 1 from public.brand_social_content c2
           join public.brand_social_variants v2 on v2.content_id = c2.id and v2.channel = p_channel
          where c2.recycled_from = c.id
            and (v2.dispatch_status in ('pending','sending') or v2.published_at > now() - make_interval(days => p_after_days)))
     order by v.published_at
     limit p_limit
  loop
    begin
      select count(*) + 1 into k from public.brand_social_content where recycled_from = r.id;
      new_id := gen_random_uuid();
      insert into public.brand_social_content (id, code, campaign_id, pillar, audience, objective, hook, caption, creative_brief,
        media_url, media_urls, cta, destination_url, evidence, sensitive, planned_at, status, review_note, approved_by, approved_at,
        origin, series_id, creative_format, collab_handles, evergreen, recycled_from)
      values (new_id, r.code || '-R' || k, r.campaign_id, r.pillar, r.audience, r.objective, r.hook, r.caption, r.creative_brief,
        r.media_url, r.media_urls, r.cta, r.destination_url, r.evidence, r.sensitive, null, 'approved',
        'Recycled from ' || r.code || ' by the planner.', r.approved_by, r.approved_at,
        r.origin, r.series_id, r.creative_format, r.collab_handles, true, r.id);
      insert into public.brand_social_variants (content_id, channel, caption, format, dispatch_status, dispatch_key)
      values (new_id, p_channel, r.v_caption, r.v_format, 'pending', 'recycle-' || new_id || '-' || p_channel);
      n := n + 1;
    exception when others then
      raise notice 'recycle % skipped: %', r.code, sqlerrm;
    end;
  end loop;
  perform set_config('brand_social.trusted', 'off', true);
  return n;
end $$;
revoke all on function public.brand_social_recycle(text, int, int) from public, anon, authenticated;
grant execute on function public.brand_social_recycle(text, int, int) to service_role;

-- Planner, hourly at :40.
create or replace function public.tick_brand_social_planner()
returns bigint language plpgsql security definer set search_path = public as $$
declare v_key text; v_anon text; v_id bigint;
begin
  select value into v_key  from public.private_config where key = 'automation_secret';
  select value into v_anon from public.private_config where key = 'anon_key';
  if v_key is null then raise notice 'tick_brand_social_planner: automation_secret not configured.'; return null; end if;
  select net.http_post(
    url     := 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/brand-social-planner',
    body    := '{"action":"tick"}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || coalesce(v_anon,''),'x-automation-key', v_key),
    timeout_milliseconds := 55000
  ) into v_id;
  return v_id;
end $$;
revoke all on function public.tick_brand_social_planner() from public, anon, authenticated;

select cron.unschedule('nowopen-brand-social-planner') where exists (select 1 from cron.job where jobname = 'nowopen-brand-social-planner');
select cron.schedule('nowopen-brand-social-planner', '40 * * * *', $cron$select public.tick_brand_social_planner();$cron$);
