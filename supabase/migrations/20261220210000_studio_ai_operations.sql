-- Create 2.0 stage 2: a log of AI operations run from the Design Studio,
-- starting with background removal.
--
-- WHY ONE TABLE
--   · Idempotency: (user_id, reference) is unique, so a retried request
--     returns the first result and can never run, or be charged, twice.
--   · The free daily allowance counts SUCCEEDED rows in the last 24 hours.
--   · Admin monitoring of AI usage and failures (the Create 2.0 brief asks for
--     both) reads this table rather than a second copy of the facts.
--
-- WHO WRITES
--   Only the remove-background edge function, with the service role. A
--   customer can READ their own rows (the editor shows "2 free left today")
--   and nothing else: there is no insert/update/delete policy, so RLS refuses
--   every write from a browser.
--
-- PRICE
--   One credit_actions row, create.ai.remove-background, 1 NOC proposed, and
--   enabled = false. While it is off, removals beyond the free allowance are
--   REFUSED (credit_cost_of raises on a disabled row), never given away. The
--   founder switches it on, at this or another price, with one UPDATE.

create table if not exists public.studio_ai_operations (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  operation    text not null check (operation in ('remove-background')),
  reference    text not null check (reference ~ '^[A-Za-z0-9_-]{8,64}$'),
  status       text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  provider     text,
  model        text,
  source       text,
  result_path  text,
  paid         boolean not null default false,
  charged      boolean not null default false,
  failure      text,
  detail       text check (detail is null or length(detail) <= 500),
  created_at   timestamptz not null default now(),
  finished_at  timestamptz,
  unique (user_id, reference)
);

create index if not exists studio_ai_operations_user_time
  on public.studio_ai_operations (user_id, created_at desc);
create index if not exists studio_ai_operations_status_time
  on public.studio_ai_operations (status, created_at desc);

alter table public.studio_ai_operations enable row level security;

drop policy if exists "studio_ai_operations: owner reads" on public.studio_ai_operations;
create policy "studio_ai_operations: owner reads"
  on public.studio_ai_operations for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "studio_ai_operations: admins read" on public.studio_ai_operations;
create policy "studio_ai_operations: admins read"
  on public.studio_ai_operations for select
  to authenticated
  using (public.is_admin());

comment on table public.studio_ai_operations is
  'Design Studio AI operations (background removal first). Written only by edge functions with the service role; owners and admins read.';

insert into public.credit_actions
  (slug, name, description, category, pillar, credit_cost, enabled, requires_reservation, metadata)
values (
  'create.ai.remove-background',
  'Remove a background',
  'Cuts the subject out of a picture in the Design Studio, leaving a transparent background.',
  'creative',
  'create',
  1,
  false,
  false,
  jsonb_build_object(
    'edge_function', 'remove-background',
    'provider', 'fal-ai/birefnet/v2 (BiRefNet, MIT weights)',
    'free_allowance', 'BG_REMOVE_FREE_PER_DAY per user per rolling 24 h, default 3',
    'price_rule', 'proposed 1 NOC per removal beyond the free allowance; awaiting founder approval',
    'charge_rule', 'checked before, charged only after a stored result; failures never charged'
  )
)
on conflict (slug) do nothing;

-- Belt and braces: RLS has no write policy, and the roles cannot write either.
-- Only the edge function (service role) records operations.
revoke insert, update, delete, truncate on public.studio_ai_operations from anon, authenticated;
