/*
  # WhatsApp Command Centre: threads, replies, notes, knowledge, publishing

  Builds on what already works, and replaces none of it:
    - `whatsapp-webhook` (signed with META_APP_SECRET) already stores inbound
      messages in `whatsapp_inbound` and delivery statuses on the two
      onboarding ledgers.
    - `_shared/notify.ts` already sends text and templates through the Cloud
      API on the real WABA (+234 704 676 4907).

  New here:
    - `whatsapp_threads`   one row per WhatsApp number: inbox state, owner,
                           tags, priority, marketing consent.
    - `whatsapp_outbound`  replies an admin sent from the inbox, with Meta's
                           wamid so the webhook can record delivery.
    - `whatsapp_thread_notes` internal notes, never sent.
    - `whatsapp_knowledge` the ONLY facts the AI reply assistant may state.
    - `whatsapp_publish_items` Channel and Status posts. Meta's Cloud API has
                           no endpoint to publish either, so these are a
                           manual workflow: prepared here, posted by a person
                           on a phone, then recorded as published with a link.
    - `whatsapp_settings`  channel link and AI mode.

  A thread is created by a trigger on `whatsapp_inbound`, so the webhook keeps
  writing exactly what it writes today.

  Everything is admin-only. These are private messages from real people.
*/

-- ── inbound: keep the message type and media id, not only text ───────────
alter table public.whatsapp_inbound
  add column if not exists message_type text,
  add column if not exists media_id text,
  add column if not exists media_mime text;

comment on column public.whatsapp_inbound.message_type is
  'Meta message type (text, image, audio, video, document, sticker, location, ...). NULL on rows stored before 2026-11-22.';

-- ── threads ──────────────────────────────────────────────────────────────
create table if not exists public.whatsapp_threads (
  -- WhatsApp id as Meta sends it: digits, country code first, no plus.
  phone text primary key check (phone ~ '^[1-9][0-9]{7,14}$'),
  display_name text,
  business_id uuid references public.businesses(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'pending', 'resolved')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid references auth.users(id) on delete set null,
  tags text[] not null default '{}',
  unread_count integer not null default 0 check (unread_count >= 0),
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  last_message_preview text,
  /*
    Marketing consent is separate from talking to us. Writing in opens a
    customer-service window; it is not permission to send promotions.
    'unknown' is the honest default and campaigns must treat it as NO.
  */
  marketing_consent text not null default 'unknown'
    check (marketing_consent in ('unknown', 'opted_in', 'opted_out')),
  consent_at timestamptz,
  consent_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_threads_last_inbound_idx
  on public.whatsapp_threads (last_inbound_at desc nulls last);
create index if not exists whatsapp_threads_status_idx
  on public.whatsapp_threads (status);

-- ── outbound replies ─────────────────────────────────────────────────────
create table if not exists public.whatsapp_outbound (
  id uuid primary key default gen_random_uuid(),
  phone text not null references public.whatsapp_threads(phone) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'template')),
  body text,
  template_name text,
  -- One click = one key. A double-click or a retried request cannot send twice.
  idempotency_key text not null unique,
  sent_by uuid references auth.users(id) on delete set null,
  -- 'refused' = our own gate said no (window closed, opted out); nothing went to Meta.
  status text not null check (status in ('sending', 'sent', 'failed', 'refused')),
  error text,
  provider_message_id text unique,
  delivery_status text check (delivery_status is null or delivery_status in ('accepted', 'delivered', 'read', 'failed')),
  delivery_updated_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failure_code integer,
  failure_detail text,
  failure_advice text,
  ai_drafted boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_outbound_phone_idx
  on public.whatsapp_outbound (phone, created_at desc);

-- ── notes ────────────────────────────────────────────────────────────────
create table if not exists public.whatsapp_thread_notes (
  id uuid primary key default gen_random_uuid(),
  phone text not null references public.whatsapp_threads(phone) on delete cascade,
  author uuid default auth.uid() references auth.users(id) on delete set null,
  body text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_thread_notes_phone_idx
  on public.whatsapp_thread_notes (phone, created_at desc);

-- ── knowledge the AI may use ─────────────────────────────────────────────
create table if not exists public.whatsapp_knowledge (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (length(btrim(topic)) between 1 and 120),
  answer text not null check (length(btrim(answer)) between 1 and 2000),
  active boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

/*
  Seeded with only what the product itself guarantees today. Prices are
  deliberately absent: they change, and the assistant must never quote one
  it was not given here by an admin.
*/
insert into public.whatsapp_knowledge (topic, answer)
select * from (values
  ('Add a business', 'Anyone can add a business for free at https://www.nowopenafrica.com/add-business. The listing is checked by the NowOpen team before it appears.'),
  ('Claim a business', 'If the business is already listed, open its page on nowopenafrica.com and press "Claim this business". The NowOpen team reviews each claim before handing over control.'),
  ('Profile address', 'Every business gets its own page at nowopenafrica.com/<username>.'),
  ('Spotlight', 'Businesses can make a free Business Spotlight from their Instagram at https://www.nowopenafrica.com/spotlight.')
) as seed(topic, answer)
where not exists (select 1 from public.whatsapp_knowledge);

-- ── Channel / Status publishing (manual) ─────────────────────────────────
create table if not exists public.whatsapp_publish_items (
  id uuid primary key default gen_random_uuid(),
  surface text not null check (surface in ('channel', 'status')),
  title text not null check (length(btrim(title)) between 1 and 200),
  caption text,
  media_url text,
  link_url text,
  scheduled_for timestamptz,
  -- 'published' only once a person confirms it; nothing here posts anything.
  status text not null default 'draft' check (status in ('draft', 'ready', 'published', 'skipped')),
  published_at timestamptz,
  published_url text,
  published_by uuid references auth.users(id) on delete set null,
  notes text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_publish_items_published_has_time
    check (status <> 'published' or published_at is not null)
);

create index if not exists whatsapp_publish_items_schedule_idx
  on public.whatsapp_publish_items (status, scheduled_for);

-- ── settings (single row) ────────────────────────────────────────────────
create table if not exists public.whatsapp_settings (
  id boolean primary key default true check (id),
  channel_name text,
  channel_url text check (channel_url is null or channel_url ~ '^https://(www\.)?whatsapp\.com/channel/'),
  /*
    'copilot': AI drafts, a person edits and sends. That is the only mode
    built. Autopilot (AI sends on its own) does not exist yet and must not be
    a value someone can set and believe is running.
  */
  ai_mode text not null default 'copilot' check (ai_mode in ('off', 'copilot')),
  updated_at timestamptz not null default now()
);
insert into public.whatsapp_settings (id) values (true) on conflict do nothing;

-- ── trigger: every inbound message lands in a thread ─────────────────────
create or replace function public.whatsapp_thread_from_inbound()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_preview text;
  v_stop boolean;
begin
  -- Only well-formed WhatsApp ids become threads; anything else stays a raw row.
  if new.from_phone !~ '^[1-9][0-9]{7,14}$' then
    return new;
  end if;

  v_preview := coalesce(left(new.body, 160), '[' || coalesce(new.message_type, 'message') || ']');
  -- The person's own word to stop marketing. Matched exactly, not by containment.
  v_stop := upper(btrim(coalesce(new.body, ''))) in ('STOP', 'UNSUBSCRIBE', 'STOP ALL', 'OPT OUT');

  insert into public.whatsapp_threads as t
    (phone, display_name, business_id, last_inbound_at, last_message_preview, unread_count,
     marketing_consent, consent_at, consent_source)
  values
    (new.from_phone, new.sender_name, new.business_id, new.received_at, v_preview, 1,
     case when v_stop then 'opted_out' else 'unknown' end,
     case when v_stop then new.received_at end,
     case when v_stop then 'whatsapp_keyword' end)
  on conflict (phone) do update set
    display_name = coalesce(excluded.display_name, t.display_name),
    business_id = coalesce(t.business_id, excluded.business_id),
    last_inbound_at = greatest(coalesce(t.last_inbound_at, excluded.last_inbound_at), excluded.last_inbound_at),
    last_message_preview = case
      when t.last_inbound_at is null or excluded.last_inbound_at >= t.last_inbound_at
        then excluded.last_message_preview else t.last_message_preview end,
    unread_count = t.unread_count + 1,
    -- A new message reopens a resolved conversation; somebody needs to look.
    status = case when t.status = 'resolved' then 'open' else t.status end,
    marketing_consent = case when v_stop then 'opted_out' else t.marketing_consent end,
    consent_at = case when v_stop then excluded.consent_at else t.consent_at end,
    consent_source = case when v_stop then 'whatsapp_keyword' else t.consent_source end,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists whatsapp_inbound_thread on public.whatsapp_inbound;
create trigger whatsapp_inbound_thread
  after insert on public.whatsapp_inbound
  for each row execute function public.whatsapp_thread_from_inbound();

-- Backfill threads from messages already stored (read state starts at zero).
insert into public.whatsapp_threads (phone, display_name, business_id, last_inbound_at, last_message_preview)
select distinct on (i.from_phone)
  i.from_phone, i.sender_name, i.business_id, i.received_at,
  coalesce(left(i.body, 160), '[message]')
from public.whatsapp_inbound i
where i.from_phone ~ '^[1-9][0-9]{7,14}$'
order by i.from_phone, i.received_at desc
on conflict (phone) do nothing;

-- ── updated_at ───────────────────────────────────────────────────────────
create or replace function public.whatsapp_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists whatsapp_threads_touch on public.whatsapp_threads;
create trigger whatsapp_threads_touch before update on public.whatsapp_threads
  for each row execute function public.whatsapp_touch_updated_at();
drop trigger if exists whatsapp_publish_items_touch on public.whatsapp_publish_items;
create trigger whatsapp_publish_items_touch before update on public.whatsapp_publish_items
  for each row execute function public.whatsapp_touch_updated_at();
drop trigger if exists whatsapp_knowledge_touch on public.whatsapp_knowledge;
create trigger whatsapp_knowledge_touch before update on public.whatsapp_knowledge
  for each row execute function public.whatsapp_touch_updated_at();
drop trigger if exists whatsapp_settings_touch on public.whatsapp_settings;
create trigger whatsapp_settings_touch before update on public.whatsapp_settings
  for each row execute function public.whatsapp_touch_updated_at();

-- ── RLS: admin only ──────────────────────────────────────────────────────
alter table public.whatsapp_threads enable row level security;
alter table public.whatsapp_outbound enable row level security;
alter table public.whatsapp_thread_notes enable row level security;
alter table public.whatsapp_knowledge enable row level security;
alter table public.whatsapp_publish_items enable row level security;
alter table public.whatsapp_settings enable row level security;

drop policy if exists "Admin read threads" on public.whatsapp_threads;
create policy "Admin read threads" on public.whatsapp_threads
  for select to authenticated using (public.is_admin());
-- Inbox state only. Threads are created by the trigger, never by a browser.
drop policy if exists "Admin update threads" on public.whatsapp_threads;
create policy "Admin update threads" on public.whatsapp_threads
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Outbound rows are written only by the whatsapp-inbox function (service role).
drop policy if exists "Admin read outbound" on public.whatsapp_outbound;
create policy "Admin read outbound" on public.whatsapp_outbound
  for select to authenticated using (public.is_admin());

drop policy if exists "Admin read notes" on public.whatsapp_thread_notes;
create policy "Admin read notes" on public.whatsapp_thread_notes
  for select to authenticated using (public.is_admin());
drop policy if exists "Admin add notes" on public.whatsapp_thread_notes;
create policy "Admin add notes" on public.whatsapp_thread_notes
  for insert to authenticated with check (public.is_admin() and author = auth.uid());

drop policy if exists "Admin manage knowledge" on public.whatsapp_knowledge;
create policy "Admin manage knowledge" on public.whatsapp_knowledge
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin manage publish items" on public.whatsapp_publish_items;
create policy "Admin manage publish items" on public.whatsapp_publish_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admin read settings" on public.whatsapp_settings;
create policy "Admin read settings" on public.whatsapp_settings
  for select to authenticated using (public.is_admin());
drop policy if exists "Admin update settings" on public.whatsapp_settings;
create policy "Admin update settings" on public.whatsapp_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

/*
  The inbox reads `whatsapp_inbound` directly for a thread's history. Its
  existing policy is is_staff(); admins are staff, so nothing to add.
*/

revoke all on function public.whatsapp_thread_from_inbound() from public, anon, authenticated;
