-- Some websites publish their share picture with a developer's own address
-- (http://localhost:3000/logo.png). Importers saved five of those as listing
-- pictures, which no visitor can load. This clears them and stops any writer
-- saving another: the picture is left empty, so the listing uses its fallback.

create or replace function public.is_local_address(p_url text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_url ~* '^\s*https?://([^/@]*@)?(localhost|[^/:?#]+\.(localhost|local)|127\.[0-9.]+|0\.0\.0\.0|10\.[0-9.]+|192\.168\.[0-9.]+|172\.(1[6-9]|2[0-9]|3[01])\.[0-9.]+|\[::1\])(:[0-9]+)?([/?#]|\s*$)', false)
$$;

create or replace function public.drop_local_business_images()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public.is_local_address(new.image_url) then new.image_url := null; end if;
  if public.is_local_address(new.logo_url) then new.logo_url := null; end if;
  return new;
end $$;

drop trigger if exists drop_local_business_images on public.businesses;
create trigger drop_local_business_images
  before insert or update of image_url, logo_url on public.businesses
  for each row execute function public.drop_local_business_images();

update public.businesses
   set image_url = case when public.is_local_address(image_url) then null else image_url end,
       logo_url  = case when public.is_local_address(logo_url)  then null else logo_url  end
 where public.is_local_address(image_url) or public.is_local_address(logo_url);
