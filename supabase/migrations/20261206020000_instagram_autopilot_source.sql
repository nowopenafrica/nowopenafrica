-- Instagram Autopilot gets its own source and its own authorisation.
--
-- Founder decision, 2026-12-06 ("Own authorisation"): the Instagram Autopilot
-- may onboard businesses into the Review queue every 15 minutes. It was gated on
-- the 'instagram_graph' source, which can only be active if Meta permitted bulk
-- extraction, a competing dataset and redistribution. Meta does not, and that
-- row says so; it is left exactly as it is.
--
-- What the Autopilot actually does is narrower than bulk extraction: it looks
-- up a few named accounts per run (leads from people's searches, @mentions in
-- businesses' own posts, posts that tag @nowopenafrica), one username at a
-- time, through the official API; stores facts and permalinks only, never
-- media; and files a pending candidate that a person must approve. That is the
-- same posture as 'public_instagram' (a visitor's single lookup), only started
-- by a schedule instead of a person.
--
-- So:
--  1. access_method gains 'api_lookup': an automated, one-record-at-a-time
--     lookup of a named record. Distinct from 'api' (bulk/feed access).
--  2. The rights gate accepts an active source whose access is 'api_lookup' with
--     automated access permitted, even when bulk extraction is prohibited. Every
--     other condition (licence, authorised_by, competing dataset,
--     redistribution) still applies.
--  3. A new source row 'instagram_autopilot' records the authorisation.
--  4. Spotlight Autopilot treats these candidates like the other Instagram ones.

alter table public.radar_sources drop constraint if exists radar_sources_access_method_check;
alter table public.radar_sources add constraint radar_sources_access_method_check check (
  access_method is null or access_method = any (array['api', 'api_lookup', 'web', 'csv_upload', 'form', 'email', 'manual'])
);

alter table public.radar_sources drop constraint if exists radar_sources_active_requires_rights;
alter table public.radar_sources add constraint radar_sources_active_requires_rights check (
  active = false or (
    competing_dataset = 'permitted'
    and redistribution = 'permitted'
    and licence is not null and btrim(licence) <> ''
    and authorised_by is not null and btrim(authorised_by) <> ''
    and (
      access_method = any (array['manual', 'csv_upload', 'form', 'email'])
      or (automated_access = 'permitted' and bulk_extraction = 'permitted')
      or (access_method = 'api_lookup' and automated_access = 'permitted')
    )
  )
);

insert into public.radar_sources (
  key, name, kind, active, source_type, access_method, competing_dataset,
  automated_access, bulk_extraction, redistribution,
  image_reuse_allowed, contact_storage_allowed,
  compliance_status, authorised_by, authorised_at, licence, notes
) values (
  'instagram_autopilot',
  'Instagram Autopilot (single-account lookups)',
  'automated_lookup',
  true,
  'commercial_api',
  'api_lookup',
  'permitted',
  'permitted',
  'prohibited',
  'permitted',
  'prohibited',
  'unknown',
  'approved_with_restrictions',
  'NowOpen Africa founder (decision "Own authorisation", 2026-12-06)',
  now(),
  'Fields are read from the Instagram Graph API (business_discovery) for one named public Business or Creator account at a time. Facts and post permalinks only; no media is stored or re-hosted. Treated as a lead; never published unreviewed.',
  'Filed by the instagram-autopilot edge function every 15 minutes, a few lookups per run, paused at 70% of Meta''s hourly allowance. Leads come from searches on /instagram and /spotlight, @mentions in businesses'' own posts, and posts tagging @nowopenafrica. Bulk extraction stays prohibited: there is no Instagram search, only lookups of named usernames. Switch off by setting active = false here, or autopilot_settings.enabled = false.'
)
on conflict (key) do nothing;

-- 4. Spotlight Autopilot: include these candidates in its "new Instagram businesses" pool.
do $$
declare
  def text := pg_get_functiondef('public.spotlight_autopilot_candidates(int)'::regprocedure);
  old_list text := $q$rc.source_key in ('public_instagram', 'instagram_graph')$q$;
begin
  if position(old_list in def) = 0 then
    if position('instagram_autopilot' in def) > 0 then return; end if; -- already applied
    raise exception 'spotlight_autopilot_candidates changed shape; update it by hand';
  end if;
  execute replace(def, old_list, $q$rc.source_key in ('public_instagram', 'instagram_graph', 'instagram_autopilot')$q$);
end $$;
