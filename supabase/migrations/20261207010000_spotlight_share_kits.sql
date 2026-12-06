-- Spotlight share kits: give every featured business its own ready-made
-- Story (the rendered 9:16 Spotlight reel and the 4:5 still) so the owner can
-- post it to their own followers and tag @nowopenafrica.
--
-- spotlight_projects and spotlight_reels are admin-only. The kit page is
-- public, so it reads through one SECURITY DEFINER function that returns only
-- what is already public: the title, the handle and two URLs in the public
-- social-media bucket. Only approved spotlights are returned.

create or replace function public.spotlight_share_kit(p_business uuid)
returns table (
  project_id uuid,
  title text,
  instagram_handle text,
  approved_at timestamptz,
  reel_url text,
  still_url text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.title,
    p.instagram_handle,
    p.approved_at,
    (select r.storage_url from public.spotlight_reels r
      where r.project_id = p.id and r.asset = 'reel' and r.status = 'rendered'
        and r.storage_url is not null
      order by r.updated_at desc limit 1),
    (select r.storage_url from public.spotlight_reels r
      where r.project_id = p.id and r.asset = 'still' and r.status = 'rendered'
        and r.storage_url is not null
      order by r.updated_at desc limit 1)
  from public.spotlight_projects p
  where p.business_id = p_business
    and p.status = 'approved'
  order by p.approved_at desc nulls last, p.updated_at desc
  limit 1;
$$;

revoke all on function public.spotlight_share_kit(uuid) from public;
grant execute on function public.spotlight_share_kit(uuid) to anon, authenticated;

-- Who has been sent their kit, so two admins don't message the same owner
-- twice. A row records that an admin opened the WhatsApp or email draft and
-- said they sent it. Nothing here sends anything.
create table if not exists public.spotlight_share_outreach (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  project_id uuid references public.spotlight_projects(id) on delete set null,
  channel text not null check (channel in ('whatsapp', 'email', 'instagram_dm', 'other')),
  sent_by uuid default auth.uid() references auth.users(id) on delete set null,
  sent_at timestamptz not null default now(),
  note text check (note is null or length(note) <= 500)
);

create index if not exists spotlight_share_outreach_business_idx
  on public.spotlight_share_outreach (business_id, sent_at desc);

alter table public.spotlight_share_outreach enable row level security;

drop policy if exists "Admins manage share outreach" on public.spotlight_share_outreach;
create policy "Admins manage share outreach"
  on public.spotlight_share_outreach
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.spotlight_share_outreach from anon;
grant select, insert, delete on public.spotlight_share_outreach to authenticated;

-- New telemetry names (follow_cta_clicked, share_kit_*). Generated list from
-- scripts/gen-event-constraint.mjs; NOT VALID then VALIDATE, as in 20260908120000.
alter table public.analytics_events drop constraint if exists analytics_events_name_known;
alter table public.analytics_events
  add constraint analytics_events_name_known check (name in (
    'install_cta_clicked',
    'install_instructions_viewed',
    'install_prompt_accepted',
    'install_prompt_dismissed',
    'signup',
    'signin',
    'business_created',
    'business_viewed',
    'business_contact_clicked',
    'directions_opened',
    'business_kept',
    'profile_request_started',
    'profile_requested',
    'create_hub_opened',
    'create_action_selected',
    'create_auth_required',
    'create_deep_link',
    'creation_started',
    'create_claim_prompt_followed',
    'creation_completed',
    'create_tools_customised',
    'add_business_started',
    'add_business_step',
    'business_submitted',
    'business_nominated',
    'create_order_requested',
    'create_order_accepted',
    'search_performed',
    'search_result_clicked',
    'enquiry_sent',
    'booking_started',
    'studio_export',
    'template_picked',
    'plan_viewed',
    'campaign_view',
    'campaign_cta_click',
    'campaign_share',
    'campaign_referral_joined',
    'update_viewed',
    'update_cta_clicked',
    'update_shared',
    'follow_cta_clicked',
    'share_kit_viewed',
    'share_kit_downloaded',
    'share_kit_shared',
    'client_error'
  )) not valid;

alter table public.analytics_events validate constraint analytics_events_name_known;
