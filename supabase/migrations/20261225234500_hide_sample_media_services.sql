-- Sample creative services are not public.
--
-- media_services holds 18 invented studios flagged is_sample (20261105010000).
-- The flag only worked where a reader remembered to filter on it, and the
-- public policy was USING (true): on 2026-12-25 the homepage, the service
-- page, the sitemap and search_suggest (SECURITY INVOKER, so this policy
-- applies to it) were all still serving them.
--
-- The rule now lives on the table. Admins still see every row through
-- "Admins can manage media services". Owners lose nothing: a sample has no
-- owner that manages it. No row is changed or deleted.
--
-- Undo: alter policy "Public can view media services" on public.media_services using (true);

alter policy "Public can view media services" on public.media_services
  using (is_sample = false);
