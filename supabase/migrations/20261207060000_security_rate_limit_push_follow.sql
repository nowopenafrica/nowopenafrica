-- Security S-14 (SECURITY/RISK-REGISTER.md): device_push_tokens and
-- stream_followers take anonymous inserts (WITH CHECK true) with no throttle.
-- Same mechanism as the 10 other public-write tables (20260914...):
-- enforce_public_write_limit -> check_rate_limit(bucket, max, window), keyed
-- on a salted hash of the client IP, failing open when no header is present
-- (server jobs, direct SQL).
--
-- Limits are generous on purpose: many users share one carrier-NAT IP, and a
-- push token registers on every app launch. 120/hour per IP still stops a
-- script flooding either table.
--
-- Rollback:
--   DROP TRIGGER device_push_tokens_rate_limit ON public.device_push_tokens;
--   DROP TRIGGER stream_followers_rate_limit  ON public.stream_followers;

DROP TRIGGER IF EXISTS device_push_tokens_rate_limit ON public.device_push_tokens;
CREATE TRIGGER device_push_tokens_rate_limit
  BEFORE INSERT ON public.device_push_tokens
  FOR EACH ROW EXECUTE FUNCTION public.enforce_public_write_limit('push_token', '120', '1 hour');

DROP TRIGGER IF EXISTS stream_followers_rate_limit ON public.stream_followers;
CREATE TRIGGER stream_followers_rate_limit
  BEFORE INSERT ON public.stream_followers
  FOR EACH ROW EXECUTE FUNCTION public.enforce_public_write_limit('stream_follow', '120', '1 hour');
