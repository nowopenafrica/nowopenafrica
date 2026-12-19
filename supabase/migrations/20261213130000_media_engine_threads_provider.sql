-- Media Engine phase 3a: NowOpen's own Threads account connects by OAuth
-- (social-auth, brand mode) like X, LinkedIn, TikTok and YouTube.
alter table public.brand_social_connections drop constraint if exists brand_social_connections_provider_check;
alter table public.brand_social_connections add constraint brand_social_connections_provider_check
  check (provider = any (array['x','linkedin','tiktok','youtube','threads']));
