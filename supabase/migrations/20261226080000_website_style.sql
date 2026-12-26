/*
  # The owner's choices for their digital website

  brand_color        '#rrggbb'. NULL means nobody chose one, and the page keeps
                     the standard colour for the trade.
  website_sections   section ids in the owner's order. NULL means the standard
                     order for the trade.

  Both end up on a public page, so the CHECKs allow only a plain hex colour and
  known section names. No policy changes: "Owners can update businesses" already
  decides who may write. The cover keeps using image_url and cover_focal_x/y.

  Nothing visible changes until an owner saves a choice.

  Rollback:
    alter table public.businesses drop column brand_color, drop column website_sections;
*/

alter table public.businesses
  add column if not exists brand_color text,
  add column if not exists website_sections text[];

alter table public.businesses drop constraint if exists businesses_brand_color_hex;
alter table public.businesses add constraint businesses_brand_color_hex
  check (brand_color is null or brand_color ~ '^#[0-9a-f]{6}$');

alter table public.businesses drop constraint if exists businesses_website_sections_known;
alter table public.businesses add constraint businesses_website_sections_known
  check (
    website_sections is null
    or (
      website_sections <@ array['work', 'products', 'services', 'ask', 'about', 'reviews', 'questions']::text[]
      and cardinality(website_sections) <= 7
    )
  );

comment on column public.businesses.brand_color is
  'Owner''s digital website colour, #rrggbb. NULL: not chosen, the page uses the standard colour for the trade.';
comment on column public.businesses.website_sections is
  'Owner''s digital website section order. NULL: not chosen, the page uses the standard order for the trade.';
