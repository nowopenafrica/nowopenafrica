-- Claude Code launcher (2026-12-20): briefs the founder sends from the admin
-- dashboard to Claude Code, kept so they can be found and followed up later
-- from any device.
--
-- The brief text is what was put in the link; no Claude login, key or reply is
-- ever stored. session_url is a claude.ai/code link the founder pastes back.
--
-- New table only. Rollback: drop table public.admin_code_briefs.

create table if not exists public.admin_code_briefs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fix', 'feature', 'investigate', 'review', 'copy', 'data')),
  title text not null check (length(title) between 1 and 120),
  brief text not null check (length(brief) between 1 and 20000),
  target text check (target in ('web', 'phone', 'desktop', 'copied')),
  status text not null default 'draft' check (status in ('draft', 'sent', 'done', 'dropped')),
  session_url text check (session_url is null or session_url ~ '^https://claude\.ai/code/'),
  note text check (length(note) <= 2000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admin_code_briefs_created on public.admin_code_briefs (created_at desc);

alter table public.admin_code_briefs enable row level security;

drop policy if exists admin_code_briefs_admin_all on public.admin_code_briefs;
create policy admin_code_briefs_admin_all on public.admin_code_briefs
  for all using (public.is_admin()) with check (public.is_admin());

revoke all on public.admin_code_briefs from anon;
grant select, insert, update, delete on public.admin_code_briefs to authenticated;
