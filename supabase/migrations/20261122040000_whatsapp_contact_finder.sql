/*
  # WhatsApp contact finder

  Finds how to reach a business from what it publishes itself: its NowOpen
  listing, its Instagram profile (official Graph API) and its own website
  plus Contact page (robots.txt honoured). Read by `_shared/spotlightResearch`,
  turned into findings by `_shared/contactFinder`.

  Findings are kept OUT of `businesses`: a listing is the owner's record, and
  an owner's typed number must never be overwritten by something read from a
  web page. Each finding says where it came from.

  `whatsapp-contact-sweep` runs every 15 minutes and works through listings
  that have a website or Instagram but no number. It only FINDS. Nothing
  here sends a message: an admin decides who to contact, and how.
*/

create table if not exists public.business_contact_findings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (kind in ('phone', 'whatsapp', 'email')),
  value text not null,
  wa_id text check (wa_id is null or wa_id ~ '^[1-9][0-9]{7,14}$'),
  source text not null check (source in ('listing', 'instagram', 'website')),
  source_url text,
  found_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (business_id, kind, value)
);
create index if not exists business_contact_findings_business_idx on public.business_contact_findings (business_id);
create index if not exists business_contact_findings_wa_idx on public.business_contact_findings (wa_id) where wa_id is not null;

create table if not exists public.business_contact_sweeps (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  last_run_at timestamptz not null default now(),
  found integer not null default 0,
  outcome text not null check (outcome in ('found', 'nothing', 'error', 'rate_limited')),
  problems text,
  trigger text not null default 'sweep' check (trigger in ('sweep', 'admin'))
);
create index if not exists business_contact_sweeps_run_idx on public.business_contact_sweeps (last_run_at);

alter table public.business_contact_findings enable row level security;
alter table public.business_contact_sweeps enable row level security;
drop policy if exists "Admin read contact findings" on public.business_contact_findings;
create policy "Admin read contact findings" on public.business_contact_findings
  for select to authenticated using (public.is_admin());
drop policy if exists "Admin read contact sweeps" on public.business_contact_sweeps;
create policy "Admin read contact sweeps" on public.business_contact_sweeps
  for select to authenticated using (public.is_admin());

-- ── search: businesses with every known contact, as you type ─────────────
create or replace function public.whatsapp_business_search(p_q text, p_limit integer default 20)
returns table (
  id uuid, name text, username text, category text, location text,
  is_listable boolean, claim_status text,
  phone text, whatsapp text, email text, website text, instagram text,
  findings jsonb, last_checked_at timestamptz, last_outcome text,
  thread_phone text
)
language sql
stable
security definer
set search_path = public
as $$
  with q as (select btrim(coalesce(p_q, '')) as t)
  select b.id, b.name, b.username, b.category, b.location,
         b.is_listable, b.claim_status,
         nullif(btrim(b.phone), ''), nullif(btrim(b.whatsapp), ''), nullif(btrim(b.email), ''),
         nullif(btrim(b.website), ''), nullif(b.social_links->>'instagram', ''),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'kind', f.kind, 'value', f.value, 'waId', f.wa_id, 'source', f.source,
                     'sourceUrl', f.source_url, 'foundAt', f.found_at) order by f.kind, f.found_at)
                   from public.business_contact_findings f where f.business_id = b.id), '[]'::jsonb),
         s.last_run_at, s.outcome,
         (select t.phone from public.whatsapp_threads t where t.business_id = b.id order by t.last_inbound_at desc nulls last limit 1)
  from q
  cross join public.businesses b
  left join lateral (select * from public.business_contact_sweeps s where s.business_id = b.id) s on true
  where public.is_admin()
    and length(q.t) >= 2
    and (b.name ilike '%' || q.t || '%' or b.username ilike q.t || '%' or b.location ilike '%' || q.t || '%'
         or b.social_links->>'instagram' ilike '%' || ltrim(q.t, '@') || '%')
  order by (b.name ilike q.t || '%') desc, b.is_listable desc, b.name
  limit greatest(1, least(p_limit, 50));
$$;
revoke all on function public.whatsapp_business_search(text, integer) from public, anon;
grant execute on function public.whatsapp_business_search(text, integer) to authenticated;
comment on function public.whatsapp_business_search(text, integer) is
  'Admin WhatsApp contact finder. SECURITY DEFINER, so it checks is_admin() itself.';

-- ── sweep: who to look up next (service role only) ───────────────────────
create or replace function public.whatsapp_sweep_candidates(p_limit integer default 8)
returns table (id uuid, has_instagram boolean)
language sql
stable
security definer
set search_path = public
as $$
  select b.id, nullif(b.social_links->>'instagram', '') is not null
  from public.businesses b
  left join public.business_contact_sweeps s on s.business_id = b.id
  where b.is_listable and b.profile_state = 'published'
    and coalesce(b.removal_status, 'none') = 'none'
    and nullif(btrim(b.phone), '') is null and nullif(btrim(b.whatsapp), '') is null
    and (nullif(btrim(b.website), '') is not null or nullif(b.social_links->>'instagram', '') is not null)
    and not exists (select 1 from public.business_contact_findings f where f.business_id = b.id and f.kind in ('phone', 'whatsapp'))
    -- Not re-read within 30 days; a rate-limited attempt is retried after an hour.
    and (s.business_id is null
         or (s.outcome = 'rate_limited' and s.last_run_at < now() - interval '1 hour')
         or s.last_run_at < now() - interval '30 days')
  order by s.last_run_at nulls first, b.id
  limit greatest(1, least(p_limit, 25));
$$;
revoke all on function public.whatsapp_sweep_candidates(integer) from public, anon, authenticated;

create or replace function public.tick_contact_sweep()
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_key text; v_anon text; v_id bigint;
begin
  select value into v_key  from public.private_config where key = 'automation_secret';
  select value into v_anon from public.private_config where key = 'anon_key';
  if v_key is null then
    raise notice 'tick_contact_sweep: automation_secret not configured.';
    return null;
  end if;
  select net.http_post(
    url     := 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/whatsapp-contact-sweep',
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key
    ),
    timeout_milliseconds := 150000
  ) into v_id;
  return v_id;
end;
$$;
revoke all on function public.tick_contact_sweep() from public, anon, authenticated;
comment on function public.tick_contact_sweep() is
  'Asks whatsapp-contact-sweep to look up one batch of businesses. It only records findings; it never sends.';

select cron.unschedule('nowopen-whatsapp-contact-sweep')
where exists (select 1 from cron.job where jobname = 'nowopen-whatsapp-contact-sweep');
select cron.schedule('nowopen-whatsapp-contact-sweep', '3,18,33,48 * * * *',
  $cron$select public.tick_contact_sweep();$cron$);
