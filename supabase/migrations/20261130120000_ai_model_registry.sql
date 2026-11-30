-- AI generation engine, Stage 1: provider + model registry, generation jobs,
-- stored outputs and provider events.
--
-- Rules this schema enforces (from the founder brief, 2026-11-30):
--   * Open weights, free hosting and paid hosting are separate classifications.
--   * A model is ACTIVE only after a recorded, successful test generation
--     (CHECK ai_models_active_needs_test). Nothing becomes active on its own.
--   * Every generation has a job row naming the model, endpoint and version.
--   * People read only their own jobs and outputs; admins read everything.
--   * Clients never write jobs/outputs/events: the generate-image function does,
--     with the service role.
--
-- Seed prices and ids were read from the providers' own pages on 2026-11-30
-- (price_source / price_checked_at). Every seeded model starts below 'active'.

-- --- providers --------------------------------------------------------------

create table if not exists public.ai_providers (
  id           text primary key,
  name         text not null,
  modalities   text[] not null default '{}',
  secret_name  text,
  docs_url     text,
  enabled      boolean not null default true,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.ai_providers enable row level security;

drop policy if exists ai_providers_admin_read on public.ai_providers;
create policy ai_providers_admin_read on public.ai_providers
  for select to authenticated using (public.is_admin());

drop policy if exists ai_providers_admin_write on public.ai_providers;
create policy ai_providers_admin_write on public.ai_providers
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- models -----------------------------------------------------------------

create table if not exists public.ai_models (
  -- The routing ref the client sends: "<provider prefix>:<endpoint>".
  id                 text primary key,
  provider_id        text not null references public.ai_providers(id),
  endpoint           text not null,
  label              text not null,
  developer          text,
  modality           text not null check (modality in ('image', 'video', 'audio')),
  capabilities       text[] not null default '{text_to_image}',
  -- Controls this model really supports; the UI shows only these.
  params             jsonb not null default '{}'::jsonb,
  classification     text not null check (classification in
                       ('OPEN_SOURCE', 'OPEN_WEIGHT', 'FREE_HOSTED', 'PAID_HOSTED', 'SELF_HOSTED', 'ENTERPRISE')),
  access_tier        text not null default 'standard' check (access_tier in ('free', 'standard', 'premium')),
  licence            text,
  licence_url        text,
  commercial_use     text not null default 'unknown' check (commercial_use in ('allowed', 'restricted', 'unknown')),
  price_unit         text check (price_unit in ('per_megapixel', 'per_image', 'per_second', 'neurons')),
  price_usd          numeric(10, 5),
  price_source       text,
  price_checked_at   date,
  daily_limit_per_user integer not null default 10 check (daily_limit_per_user >= 0),
  lifecycle          text not null default 'discovered' check (lifecycle in
                       ('discovered', 'under_review', 'testing', 'approved', 'active', 'deprecated')),
  version            text,
  docs_url           text,
  last_test_at       timestamptz,
  last_test_ok       boolean,
  last_test_detail   text,
  last_verified_at   timestamptz,
  sort               integer not null default 100,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint ai_models_active_needs_test
    check (lifecycle <> 'active' or (last_test_ok is true and last_verified_at is not null))
);

create index if not exists ai_models_lifecycle_idx on public.ai_models (modality, lifecycle, sort);

alter table public.ai_models enable row level security;

-- The active catalogue is public: Studio lists it before sign-in.
drop policy if exists ai_models_read_active on public.ai_models;
create policy ai_models_read_active on public.ai_models
  for select to anon, authenticated using (lifecycle = 'active' or public.is_admin());

drop policy if exists ai_models_admin_update on public.ai_models;
create policy ai_models_admin_update on public.ai_models
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- --- jobs -------------------------------------------------------------------

create table if not exists public.ai_generation_jobs (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users(id) on delete cascade,
  model_id             text references public.ai_models(id),
  provider_id          text,
  endpoint             text,
  model_version        text,
  modality             text not null default 'image',
  status               text not null default 'queued' check (status in
                         ('queued', 'processing', 'succeeded', 'failed', 'cancelled')),
  is_test              boolean not null default false,
  own_key              boolean not null default false,
  prompt               text,
  params               jsonb not null default '{}'::jsonb,
  provider_request_id  text,
  error_reason         text,
  error_detail         text,
  est_cost_usd         numeric(10, 5),
  created_at           timestamptz not null default now(),
  started_at           timestamptz,
  finished_at          timestamptz,
  duration_ms          integer
);

create index if not exists ai_generation_jobs_user_idx on public.ai_generation_jobs (user_id, created_at desc);
create index if not exists ai_generation_jobs_model_idx on public.ai_generation_jobs (model_id, created_at desc);

alter table public.ai_generation_jobs enable row level security;

drop policy if exists ai_generation_jobs_read on public.ai_generation_jobs;
create policy ai_generation_jobs_read on public.ai_generation_jobs
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- --- outputs ----------------------------------------------------------------

create table if not exists public.ai_generation_outputs (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid not null references public.ai_generation_jobs(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  bucket        text not null,
  path          text not null,
  content_type  text,
  bytes         integer,
  created_at    timestamptz not null default now()
);

create index if not exists ai_generation_outputs_job_idx on public.ai_generation_outputs (job_id);

alter table public.ai_generation_outputs enable row level security;

drop policy if exists ai_generation_outputs_read on public.ai_generation_outputs;
create policy ai_generation_outputs_read on public.ai_generation_outputs
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- --- provider events --------------------------------------------------------

create table if not exists public.ai_provider_events (
  id           bigserial primary key,
  provider_id  text,
  job_id       uuid references public.ai_generation_jobs(id) on delete set null,
  kind         text not null,
  http_status  integer,
  detail       text,
  created_at   timestamptz not null default now()
);

alter table public.ai_provider_events enable row level security;

drop policy if exists ai_provider_events_admin_read on public.ai_provider_events;
create policy ai_provider_events_admin_read on public.ai_provider_events
  for select to authenticated using (public.is_admin());

-- --- updated_at -------------------------------------------------------------

create or replace function public.ai_registry_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists ai_providers_touch on public.ai_providers;
create trigger ai_providers_touch before update on public.ai_providers
  for each row execute function public.ai_registry_touch();
drop trigger if exists ai_models_touch on public.ai_models;
create trigger ai_models_touch before update on public.ai_models
  for each row execute function public.ai_registry_touch();

-- --- seeds ------------------------------------------------------------------

insert into public.ai_providers (id, name, modalities, secret_name, docs_url, notes) values
  ('cloudflare', 'Cloudflare Workers AI', '{image}', 'CLOUDFLARE_API_TOKEN', 'https://developers.cloudflare.com/workers-ai/',
   '10,000 neurons a day free on the Workers Free plan; $0.011 per 1,000 above that on Workers Paid. Also needs CLOUDFLARE_ACCOUNT_ID.'),
  ('fal', 'fal.ai', '{image,video,audio}', 'FAL_KEY', 'https://fal.ai/docs',
   'Prepaid credits; no charge for server errors or queue time.'),
  ('huggingface', 'Hugging Face Inference', '{image}', 'HUGGINGFACE_API_KEY', 'https://huggingface.co/docs/inference-providers',
   'Free credits exhausted on 2026-11-30 (402).'),
  ('replicate', 'Replicate', '{image,video}', 'REPLICATE_API_TOKEN', 'https://replicate.com/docs', 'No key configured.'),
  ('pollinations', 'Pollinations', '{image,video}', 'POLLINATIONS_API_KEY', 'https://pollinations.ai', 'No key configured.')
on conflict (id) do nothing;

insert into public.ai_models
  (id, provider_id, endpoint, label, developer, modality, params, classification, access_tier,
   licence, licence_url, commercial_use, price_unit, price_usd, price_source, price_checked_at,
   daily_limit_per_user, lifecycle, docs_url, sort, notes)
values
  ('cf:@cf/black-forest-labs/flux-1-schnell', 'cloudflare', '@cf/black-forest-labs/flux-1-schnell',
   'FLUX.1 schnell', 'Black Forest Labs', 'image',
   '{"sizes":"fixed","seed":true,"max_steps":8}', 'FREE_HOSTED', 'free',
   'Apache-2.0 (weights); BFL terms for hosted use', 'https://bfl.ai/legal/terms-of-service', 'allowed',
   'neurons', null, 'https://developers.cloudflare.com/workers-ai/platform/pricing/ (4.80 neurons per 512 tile + 9.60 per step)', '2026-11-30',
   20, 'testing', 'https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/', 10,
   'Free daily allowance shared by everyone: about 170 1-megapixel images a day before the allowance runs out.'),
  ('cf:@cf/black-forest-labs/flux-2-klein-4b', 'cloudflare', '@cf/black-forest-labs/flux-2-klein-4b',
   'FLUX.2 klein 4B', 'Black Forest Labs', 'image',
   '{}', 'FREE_HOSTED', 'free',
   'BFL terms', 'https://bfl.ai/legal/terms-of-service', 'unknown',
   'neurons', null, 'https://developers.cloudflare.com/workers-ai/platform/pricing/', '2026-11-30',
   20, 'discovered', 'https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/', 15,
   'Takes multipart input; field names not documented on the page yet, so no adapter.'),
  ('cf:@cf/stabilityai/stable-diffusion-xl-base-1.0', 'cloudflare', '@cf/stabilityai/stable-diffusion-xl-base-1.0',
   'SDXL 1.0', 'Stability AI', 'image',
   '{}', 'FREE_HOSTED', 'free',
   'CreativeML Open RAIL++-M', 'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md', 'allowed',
   null, null, null, '2026-11-30',
   0, 'deprecated', 'https://developers.cloudflare.com/workers-ai/models/stable-diffusion-xl-base-1.0/', 900,
   'Cloudflare deprecated it on 2026-11-20.'),
  ('fal:fal-ai/flux/schnell', 'fal', 'fal-ai/flux/schnell',
   'FLUX.1 schnell (fal)', 'Black Forest Labs', 'image',
   '{"sizes":"free","min_side":256,"max_side":1536,"seed":true}', 'PAID_HOSTED', 'standard',
   'Apache-2.0 (weights)', 'https://fal.ai/models/fal-ai/flux/schnell', 'allowed',
   'per_megapixel', 0.003, 'https://fal.ai/pricing', '2026-11-30',
   10, 'testing', 'https://fal.ai/models/fal-ai/flux/schnell/api', 20, null),
  ('fal:fal-ai/z-image/turbo', 'fal', 'fal-ai/z-image/turbo',
   'Z-Image Turbo', 'Tongyi-MAI (Alibaba)', 'image',
   '{"sizes":"free","min_side":256,"max_side":1536,"seed":true}', 'PAID_HOSTED', 'standard',
   null, 'https://fal.ai/models/fal-ai/z-image/turbo', 'unknown',
   'per_megapixel', 0.005, 'https://fal.ai/pricing', '2026-11-30',
   10, 'testing', 'https://fal.ai/models/fal-ai/z-image/turbo/api', 30,
   'fal tags it "Commercial use"; the weights licence has not been reviewed.'),
  ('fal:fal-ai/flux-2', 'fal', 'fal-ai/flux-2',
   'FLUX.2 dev', 'Black Forest Labs', 'image',
   '{"sizes":"free","min_side":512,"max_side":2048,"seed":true}', 'PAID_HOSTED', 'premium',
   'FLUX.2 [dev] licence', 'https://fal.ai/models/fal-ai/flux-2', 'unknown',
   'per_megapixel', 0.012, 'https://fal.ai/pricing', '2026-11-30',
   5, 'testing', 'https://fal.ai/models/fal-ai/flux-2', 40,
   'fal tags it "Commercial use"; the dev weights licence is non-commercial, so hosted-use terms need review before activation.'),
  ('fal:fal-ai/qwen-image', 'fal', 'fal-ai/qwen-image',
   'Qwen-Image', 'Alibaba Qwen', 'image',
   '{"sizes":"free","min_side":256,"max_side":1536,"seed":true,"negative_prompt":true}', 'PAID_HOSTED', 'standard',
   null, 'https://fal.ai/models/fal-ai/qwen-image', 'unknown',
   null, null, null, '2026-11-30',
   10, 'under_review', 'https://fal.ai/models/fal-ai/qwen-image/api', 50,
   'No price on fal''s pricing page; stays under review until one is confirmed.'),
  ('hf:stabilityai/stable-diffusion-3-medium-diffusers', 'huggingface', 'stabilityai/stable-diffusion-3-medium-diffusers',
   'Stable Diffusion 3 Medium', 'Stability AI', 'image',
   '{"sizes":"free","min_side":256,"max_side":1024,"seed":true}', 'PAID_HOSTED', 'standard',
   'Stability AI Community Licence', 'https://huggingface.co/stabilityai/stable-diffusion-3-medium', 'restricted',
   null, null, null, '2026-11-30',
   10, 'testing', 'https://huggingface.co/stabilityai/stable-diffusion-3-medium-diffusers', 60,
   'Hugging Face credits exhausted (402) on 2026-11-30.'),
  ('replicate:black-forest-labs/flux-schnell', 'replicate', 'black-forest-labs/flux-schnell',
   'FLUX schnell (Replicate)', 'Black Forest Labs', 'image',
   '{"sizes":"free","min_side":256,"max_side":1440,"seed":true}', 'PAID_HOSTED', 'standard',
   'Apache-2.0 (weights)', 'https://replicate.com/black-forest-labs/flux-schnell', 'allowed',
   null, null, null, '2026-11-30',
   10, 'under_review', 'https://replicate.com/black-forest-labs/flux-schnell', 70,
   'No Replicate key configured.')
on conflict (id) do nothing;
