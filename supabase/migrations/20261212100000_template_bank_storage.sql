-- Template Bank storage (src/lib/create/templateBank.ts).
--
-- The studio's Claude Design boards, converted by scripts/template-bank:
--   preview/<id>.webp  the board as drawn (cards on Create)
--   art/<id>.webp      its locked artwork layer (the Studio)
--   doc/<id>.json      its Studio document
--
-- PUBLIC READ: the Create page shows these to everyone, signed in or not.
-- NO WRITE POLICY: no storage.objects policy names this bucket, so anon and
-- authenticated users cannot insert, update or delete in it. Only the service
-- role writes, from the upload step run by an operator (the Supabase CLI
-- fetches the key for the linked project; it is never in the repo or client).
-- Re-uploading a file overwrites it in place, so a retry adds nothing.
--
-- Applied by hand (never `supabase db push`); record it in the ledger.
--
-- Rollback (only once the bucket is empty):
--   DELETE FROM storage.buckets WHERE id = 'template-bank';

INSERT INTO storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
VALUES ('template-bank', 'template-bank', true, ARRAY['image/webp', 'application/json'], 5242880)  -- 5 MB
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      allowed_mime_types = EXCLUDED.allowed_mime_types,
      file_size_limit = EXCLUDED.file_size_limit;
