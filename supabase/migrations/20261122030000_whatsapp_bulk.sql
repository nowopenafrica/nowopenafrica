/*
  # WhatsApp: new chats, contact imports, bulk sends

  Two ways to send in bulk, both official:
    - 'api'   approved template from the official Cloud API number, sent by
              the whatsapp-inbox function in throttled batches. Needs a
              working payment method on the WABA (Meta code 131042 otherwise).
    - 'phone' a personal wa.me link per contact; an admin taps through and
              sends each from the WhatsApp app on their own phone. No API, no
              billing, no template. It sends from whatever account that phone
              uses, and the admin marks each one sent.

  Contacts can now exist before anyone writes in (imported or added by
  hand), so a thread records where it came from.
*/

alter table public.whatsapp_threads
  add column if not exists source text not null default 'inbound',
  add column if not exists import_id uuid;

alter table public.whatsapp_threads drop constraint if exists whatsapp_threads_source_check;
alter table public.whatsapp_threads add constraint whatsapp_threads_source_check
  check (source in ('inbound', 'import', 'manual'));

create table if not exists public.whatsapp_imports (
  id uuid primary key default gen_random_uuid(),
  file_name text,
  tag text,
  consent_basis text not null check (consent_basis in ('unknown', 'opted_in')),
  consent_source text,
  total integer not null default 0,
  created integer not null default 0,
  updated integer not null default 0,
  rejected integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint whatsapp_imports_opt_in_has_source
    check (consent_basis <> 'opted_in' or length(btrim(coalesce(consent_source, ''))) > 0)
);

alter table public.whatsapp_threads drop constraint if exists whatsapp_threads_import_fk;
alter table public.whatsapp_threads
  add constraint whatsapp_threads_import_fk foreign key (import_id)
  references public.whatsapp_imports(id) on delete set null;

create table if not exists public.whatsapp_broadcasts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  mode text not null check (mode in ('api', 'phone')),
  -- api mode
  template_name text,
  template_language text,
  template_category text,
  params jsonb,
  -- phone mode: free text with {name} placeholder
  message text,
  audience jsonb not null default '{}'::jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'sending', 'paused', 'done', 'cancelled')),
  total integer not null default 0,
  sent integer not null default 0,
  failed integer not null default 0,
  excluded jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_broadcasts_mode_fields check (
    (mode = 'api' and template_name is not null and template_language is not null)
    or (mode = 'phone' and length(btrim(coalesce(message, ''))) > 0)
  )
);

create table if not exists public.whatsapp_broadcast_recipients (
  id uuid primary key default gen_random_uuid(),
  broadcast_id uuid not null references public.whatsapp_broadcasts(id) on delete cascade,
  phone text not null references public.whatsapp_threads(phone) on delete cascade,
  display_name text,
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  outbound_id uuid references public.whatsapp_outbound(id) on delete set null,
  error text,
  sent_at timestamptz,
  -- One recipient row per number per broadcast: a resumed or re-run batch
  -- can never message the same person twice.
  unique (broadcast_id, phone)
);
create index if not exists whatsapp_broadcast_recipients_queue_idx
  on public.whatsapp_broadcast_recipients (broadcast_id, status);

alter table public.whatsapp_outbound
  add column if not exists broadcast_id uuid references public.whatsapp_broadcasts(id) on delete set null,
  add column if not exists template_language text;

drop trigger if exists whatsapp_broadcasts_touch on public.whatsapp_broadcasts;
create trigger whatsapp_broadcasts_touch before update on public.whatsapp_broadcasts
  for each row execute function public.whatsapp_touch_updated_at();

alter table public.whatsapp_imports enable row level security;
alter table public.whatsapp_broadcasts enable row level security;
alter table public.whatsapp_broadcast_recipients enable row level security;

-- Read for admins; every write goes through the whatsapp-inbox function,
-- which re-checks consent and counts server-side.
drop policy if exists "Admin read imports" on public.whatsapp_imports;
create policy "Admin read imports" on public.whatsapp_imports
  for select to authenticated using (public.is_admin());
drop policy if exists "Admin read broadcasts" on public.whatsapp_broadcasts;
create policy "Admin read broadcasts" on public.whatsapp_broadcasts
  for select to authenticated using (public.is_admin());
drop policy if exists "Admin read broadcast recipients" on public.whatsapp_broadcast_recipients;
create policy "Admin read broadcast recipients" on public.whatsapp_broadcast_recipients
  for select to authenticated using (public.is_admin());
