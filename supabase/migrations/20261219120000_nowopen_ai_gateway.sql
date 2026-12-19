-- NowOpen AI gateway, Phase 1 (2026-12-19).
--
-- Until now text AI picked its model in code (_shared/llm.ts tries Groq, then
-- OpenRouter, then Anthropic) and recorded what it cost nowhere except for
-- enrichment. This adds three things, all additive -- no existing table changes:
--
--   ai_text_models   the text models the gateway may call, with their price.
--                    Prices live HERE, with a source and a date, not in code:
--                    a rate card changes without warning and belongs where an
--                    admin can correct it. NULL price = unknown, never free.
--   ai_task_routes   which models serve a TASK ("business.describe"), in order,
--                    with an optional daily spend cap. Callers name a task, never
--                    a model. A task with no row keeps the old in-code order.
--   ai_usage         one row per gateway call: task, model, tokens, cost,
--                    latency, outcome. Written by edge functions (service role);
--                    readable by admins only.
--
-- Rollback: drop table ai_usage, ai_task_routes, ai_text_models (nothing else
-- references them).

create table if not exists public.ai_text_models (
  id                   text primary key check (id ~ '^[a-z]+/[A-Za-z0-9._:/-]+$'),
  provider             text not null check (provider in ('anthropic', 'groq', 'openrouter', 'openai', 'zen')),
  model                text not null,
  label                text not null,
  input_usd_per_mtok   numeric(10, 4) check (input_usd_per_mtok >= 0),
  output_usd_per_mtok  numeric(10, 4) check (output_usd_per_mtok >= 0),
  price_source         text,
  price_checked_at     date,
  enabled              boolean not null default true,
  notes                text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (provider, model)
);

alter table public.ai_text_models enable row level security;

drop policy if exists ai_text_models_admin_read on public.ai_text_models;
create policy ai_text_models_admin_read on public.ai_text_models
  for select to authenticated using (public.is_admin());

drop policy if exists ai_text_models_admin_update on public.ai_text_models;
create policy ai_text_models_admin_update on public.ai_text_models
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.ai_task_routes (
  task              text primary key check (task ~ '^[a-z]+\.[a-z_]+$'),
  department        text not null check (department in
                      ('business', 'promote', 'create', 'search', 'media', 'operations', 'platform')),
  description       text not null,
  -- Ordered ids into ai_text_models: the first that is enabled, has a key and
  -- fits the budget answers; the rest are fallbacks.
  models            text[] not null check (cardinality(models) between 1 and 6),
  max_tokens        integer not null default 2000 check (max_tokens between 256 and 64000),
  -- Claude 5 models think adaptively; effort sets how hard. NULL = model default.
  effort            text check (effort in ('low', 'medium', 'high')),
  -- Spend cap per Lagos calendar day, in USD. When reached, priced models are
  -- skipped and only free ones (price 0) are tried. NULL = no cap.
  daily_budget_usd  numeric(10, 2) check (daily_budget_usd >= 0),
  enabled           boolean not null default true,
  updated_at        timestamptz not null default now(),
  updated_by        uuid references auth.users (id) on delete set null
);

alter table public.ai_task_routes enable row level security;

drop policy if exists ai_task_routes_admin_read on public.ai_task_routes;
create policy ai_task_routes_admin_read on public.ai_task_routes
  for select to authenticated using (public.is_admin());

drop policy if exists ai_task_routes_admin_update on public.ai_task_routes;
create policy ai_task_routes_admin_update on public.ai_task_routes
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.ai_usage (
  id             bigserial primary key,
  created_at     timestamptz not null default now(),
  task           text not null,
  ok             boolean not null,
  reason         text,
  provider       text,
  model          text,
  input_tokens   integer,
  output_tokens  integer,
  calls          integer,
  -- NULL when tokens were not reported or the model has no price: unknown is
  -- not zero, and a NULL must never be summed as a free call.
  cost_usd       numeric(12, 6),
  latency_ms     integer,
  user_id        uuid,
  ref            text,
  -- Every provider tried, in order, with its outcome.
  attempts       jsonb not null default '[]'::jsonb
);

create index if not exists ai_usage_created_idx on public.ai_usage (created_at desc);
create index if not exists ai_usage_task_created_idx on public.ai_usage (task, created_at desc);

alter table public.ai_usage enable row level security;

drop policy if exists ai_usage_admin_read on public.ai_usage;
create policy ai_usage_admin_read on public.ai_usage
  for select to authenticated using (public.is_admin());
-- No insert/update/delete policy: only the service role (edge functions) writes.

-- Seed prices. Anthropic: first-party API rates as published (cached
-- 2026-11-03 in Anthropic's own reference). Haiku 5.5's rate is for prompts up
-- to 100K tokens. Groq/OpenRouter: the free tiers NowOpen uses today.
insert into public.ai_text_models
  (id, provider, model, label, input_usd_per_mtok, output_usd_per_mtok, price_source, price_checked_at, notes)
values
  ('anthropic/claude-opus-5-5', 'anthropic', 'claude-opus-5-5', 'Claude Opus 5.5', 4, 20,
   'Anthropic API pricing', '2026-11-03', 'Reasoning, creative direction, extraction. Thinks adaptively; tokens include thinking.'),
  ('anthropic/claude-sonnet-5-5', 'anthropic', 'claude-sonnet-5-5', 'Claude Sonnet 5.5', 2, 10,
   'Anthropic API pricing', '2026-11-03', null),
  ('anthropic/claude-haiku-5-5', 'anthropic', 'claude-haiku-5-5', 'Claude Haiku 5.5', 0.10, 0.50,
   'Anthropic API pricing', '2026-11-03', 'High-volume writing and classification. Rate shown is for prompts up to 100K tokens.'),
  ('groq/openai/gpt-oss-120b', 'groq', 'openai/gpt-oss-120b', 'Groq · GPT-OSS 120B', 0, 0,
   'Groq free tier', '2026-11-22', 'Free tier allows about 3-4 calls a minute, shared with the chatbot.'),
  ('openrouter/meta-llama/llama-3.3-70b-instruct:free', 'openrouter', 'meta-llama/llama-3.3-70b-instruct:free',
   'OpenRouter · Llama 3.3 70B (free)', 0, 0, 'OpenRouter :free variant', '2026-12-19', 'Needs OPENROUTER_API_KEY (not set).')
on conflict (id) do nothing;

-- The first task wired through the gateway: "Generate business overview"
-- (generate-profile, charges 1 NOC = N50). Haiku first because a draft costs
-- about $0.002 there against about $0.05 on Opus, which would cost more than
-- the credit it charges. Groq stays as the free fallback. $2/day cap.
insert into public.ai_task_routes (task, department, description, models, max_tokens, effort, daily_budget_usd)
values
  ('business.describe', 'business',
   'Draft a business profile (About, mission, FAQs) from the owner''s own words. Owner reviews before saving.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 4000, 'low', 2)
on conflict (task) do nothing;
