-- Security S-03 (SECURITY/RISK-REGISTER.md): any signed-in user could upload
-- to, and delete anything from, the hero-videos bucket that the homepage
-- slider plays. Only admins and editors manage it (EDITOR_TABS in
-- src/lib/permissions.ts includes 'hero-videos').
--
-- Also drops four auto-generated policies that apply to `authenticated` but
-- require auth.role() = 'anon', so they can never match.
--
-- Rollback:
--   CREATE POLICY "Allow authenticated uploads" ON storage.objects FOR INSERT
--     TO authenticated WITH CHECK (bucket_id = 'hero-videos');
--   CREATE POLICY "Allow authenticated deletes" ON storage.objects FOR DELETE
--     TO authenticated USING (bucket_id = 'hero-videos');
--   DROP POLICY "Staff upload hero videos" / "Staff update hero videos" /
--     "Staff delete hero videos" ON storage.objects;
--   UPDATE storage.buckets SET allowed_mime_types = NULL WHERE id = 'hero-videos';

DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated deletes" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder 2zqbnv_0" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder 2zqbnv_1" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder 2zqbnv_2" ON storage.objects;
DROP POLICY IF EXISTS "Give anon users access to JPG images in folder 2zqbnv_3" ON storage.objects;

DROP POLICY IF EXISTS "Staff upload hero videos" ON storage.objects;
CREATE POLICY "Staff upload hero videos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'hero-videos' AND (public.is_admin() OR public.is_editor()));

DROP POLICY IF EXISTS "Staff update hero videos" ON storage.objects;
CREATE POLICY "Staff update hero videos" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'hero-videos' AND (public.is_admin() OR public.is_editor()))
  WITH CHECK (bucket_id = 'hero-videos' AND (public.is_admin() OR public.is_editor()));

DROP POLICY IF EXISTS "Staff delete hero videos" ON storage.objects;
CREATE POLICY "Staff delete hero videos" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'hero-videos' AND (public.is_admin() OR public.is_editor()));

-- New uploads only; existing objects are untouched.
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY['video/mp4','video/webm','image/jpeg','image/png','image/webp']
 WHERE id = 'hero-videos';
