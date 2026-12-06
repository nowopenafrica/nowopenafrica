-- Web search answers for /instagram and /spotlight, kept for 7 days per query.
--
-- The web search runs on a small free daily allowance (Groq gpt-oss-20b with
-- browser_search, about 36 s a search). The same name is searched again and
-- again, so the cleaned answer is stored and reused. Only what the search
-- results backed up is stored (business name, own website, Instagram handle,
-- published phone/address, result URLs). Read and written by edge functions
-- with the service role only; nobody else can see it.
create table if not exists public.web_business_search_cache (
  q_key text primary key,
  provider text,
  finds jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.web_business_search_cache enable row level security;
revoke all on public.web_business_search_cache from anon, authenticated;

comment on table public.web_business_search_cache is
  'Cleaned web-search answers per normalised query, reused for 7 days by _shared/webFind.ts. Service role only.';
