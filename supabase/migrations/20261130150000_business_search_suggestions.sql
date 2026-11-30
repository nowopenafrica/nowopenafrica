-- One search box for businesses: name, Instagram handle or username, phone or
-- WhatsApp number, RC number, location, or several words at once
-- ("bakery lekki"). Used as you type by the public Business Spotlight page and
-- Spotlight Studio.
--
-- Live listings only (listable, published, not removed). Each row says what it
-- matched on, so the suggestion can show "matched by phone".
--
-- Phone: compared by digits, so "+234 803 702 3785", "0803-702-3785" and
-- "8037023785" all find the same listing; a leading 0 or 234 is ignored.
-- RC number: only listings whose CAC record a person has VERIFIED
-- (businesses.registration_verified, set only by review_registry_record), so
-- an unreviewed lookup never ties a registration to a business publicly.
--
-- Comments use -- on purpose (Postgres block comments nest).

create or replace function public.search_business_suggestions(p_q text, p_limit int default 8)
returns table (
  id uuid, name text, username text, location text, claim_status text,
  instagram text, matched text, matched_text text
)
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select
      left(btrim(coalesce(p_q, '')), 80) as raw,
      lower(left(btrim(coalesce(p_q, '')), 80)) as lc,
      regexp_replace(regexp_replace(coalesce(p_q, ''), '\D', '', 'g'), '^(234|0)', '') as phone_core,
      upper(regexp_replace(coalesce(p_q, ''), '[^A-Za-z0-9]', '', 'g')) as alnum,
      lower(regexp_replace(btrim(coalesce(p_q, '')), '^@+', '')) as handle,
      array_remove(regexp_split_to_array(lower(btrim(coalesce(p_q, ''))), '\s+'), '') as words
  ),
  live as (
    select b.id, b.name, b.username, b.location, b.address, b.category, b.claim_status, b.phone, b.whatsapp,
           b.social_links, b.registration_verified
    from public.businesses b
    where b.is_listable and b.profile_state = 'published' and coalesce(b.removal_status, 'none') = 'none'
  ),
  hits as (
    -- RC / BN number, verified links only
    select b.id, 0 as rnk, 'rc' as matched, r.registration_number as matched_text
    from live b
    join public.business_registry_records r on r.business_id = b.id
    cross join q
    where b.registration_verified
      and q.alnum ~ '^(RC|BN|IT)?[0-9]{4,9}$'
      and regexp_replace(upper(regexp_replace(coalesce(r.registration_number, ''), '[^A-Za-z0-9]', '', 'g')), '^(RC|BN|IT)', '')
          = regexp_replace(q.alnum, '^(RC|BN|IT)', '')

    union all
    -- phone or WhatsApp, by digits
    select b.id, 10, 'phone', coalesce(nullif(b.phone, ''), b.whatsapp)
    from live b cross join q
    where q.raw ~ '^[+0-9\s().-]+$' and length(q.phone_core) >= 6
      and (regexp_replace(coalesce(b.phone, ''), '\D', '', 'g') like '%' || q.phone_core || '%'
        or regexp_replace(coalesce(b.whatsapp, ''), '\D', '', 'g') like '%' || q.phone_core || '%')

    union all
    -- Instagram handle or NowOpen username
    select b.id, case when q.raw like '@%' then 20 else 45 end, 'handle', coalesce(nullif(b.social_links ->> 'instagram', ''), b.username)
    from live b cross join q
    where q.handle ~ '^[a-z0-9._]{2,30}$'
      and (lower(coalesce(b.social_links ->> 'instagram', '')) like '%' || q.handle || '%'
        or lower(coalesce(b.username, '')) like q.handle || '%')

    union all
    -- name: starts with, then contains (spaces optional: "meat club" finds Meatclub)
    select b.id, case when lower(b.name) like q.lc || '%' then 30 else 40 end, 'name', b.name
    from live b cross join q
    where length(q.lc) >= 2
      and (lower(b.name) like '%' || q.lc || '%'
        or replace(lower(b.name), ' ', '') like '%' || replace(q.lc, ' ', '') || '%')

    union all
    -- every word somewhere in name, category, location or address ("bakery lekki")
    select b.id, 50, 'words', concat_ws(' · ', b.category, b.location)
    from live b cross join q
    where cardinality(q.words) >= 2
      and not exists (
        select 1 from unnest(q.words) w
        where concat_ws(' ', lower(b.name), lower(b.category), lower(b.location), lower(b.address)) not like '%' || w || '%'
      )

    union all
    -- location or address
    select b.id, 60, 'location', coalesce(nullif(b.location, ''), b.address)
    from live b cross join q
    where length(q.lc) >= 3
      and (lower(coalesce(b.location, '')) like '%' || q.lc || '%' or lower(coalesce(b.address, '')) like '%' || q.lc || '%')
  ),
  best as (
    select distinct on (h.id) h.id, h.rnk, h.matched, h.matched_text
    from hits h
    order by h.id, h.rnk
  )
  select b.id, b.name, b.username, b.location, b.claim_status,
         nullif(b.social_links ->> 'instagram', '') as instagram,
         best.matched, best.matched_text
  from best join live b on b.id = best.id
  order by best.rnk, length(b.name), b.name
  limit greatest(1, least(coalesce(p_limit, 8), 20));
$$;

revoke all on function public.search_business_suggestions(text, int) from public;
grant execute on function public.search_business_suggestions(text, int) to anon, authenticated;

comment on function public.search_business_suggestions(text, int) is
  'Business suggestions as you type: name, handle, phone (by digits), verified RC number, location, or several words. Live listings only; says what matched.';
