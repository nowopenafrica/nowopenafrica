-- Admin user support: when an admin sets a temporary password for a user, every
-- existing session of that user must end, or whoever held the old password keeps
-- their sign-in. GoTrue's admin API can only sign out one JWT, so this removes the
-- user's sessions and refresh tokens directly.
--
-- Callable by service_role ONLY (the admin-user-support edge function, after it has
-- checked is_admin() on the caller). Not granted to anon or authenticated.

CREATE OR REPLACE FUNCTION public.admin_sign_out_user(target uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = auth, public
AS $$
DECLARE
  removed integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'admin_sign_out_user is for the server only' USING ERRCODE = '42501';
  END IF;
  DELETE FROM auth.refresh_tokens WHERE user_id = target::text;
  DELETE FROM auth.sessions WHERE user_id = target;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_sign_out_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_sign_out_user(uuid) TO service_role;
