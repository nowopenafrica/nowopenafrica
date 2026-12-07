-- Security S-06 (SECURITY/RISK-REGISTER.md): the public business-images bucket
-- accepted any file type at any size, so any account could host HTML, SVG or
-- executables on the storage domain. verification-docs had no limits either.
--
-- Limits apply to NEW uploads only (service_role included); existing objects
-- are untouched. Allowlists are built from what is stored today
-- (jpeg 362, webp 87, png 42, mp4 26, webm 6, avif 1, pdf 1; max 40.2 MB)
-- and what every uploader accepts:
--   web uploaders accept image/* and video/*; video-studio-import accepts
--   mp4/webm/quicktime/png/jpeg/webp/gif (50 MB video cap); instagram-logo
--   writes png/webp/jpeg. TrustPanel and promote/partner accept pdf + images,
--   10 MB.
-- Deliberately excluded: image/svg+xml, text/html, anything executable.
--
-- Not done here: scoping business-images INSERT paths to the uploader. That
-- needs the 8 upload sites' path conventions confirmed first (S-06 follow-up).
--
-- Rollback:
--   UPDATE storage.buckets SET allowed_mime_types = NULL, file_size_limit = NULL
--    WHERE id IN ('business-images', 'verification-docs');

UPDATE storage.buckets
   SET allowed_mime_types = ARRAY[
         'image/jpeg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif',
         'video/mp4','video/webm','video/quicktime',
         'application/pdf'],
       file_size_limit = 104857600   -- 100 MB
 WHERE id = 'business-images';

UPDATE storage.buckets
   SET allowed_mime_types = ARRAY[
         'application/pdf','image/jpeg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif'],
       file_size_limit = 15728640    -- 15 MB (app caps at 10 MB)
 WHERE id = 'verification-docs';
