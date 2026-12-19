-- NowOpen Pay, phase F: the admin view.
--
-- Everything here is admins only (public.is_admin()) and read through
-- SECURITY DEFINER functions that never return an encrypted account or a full
-- account number: payment methods come back as "•••• 1234", and contact
-- addresses are partly hidden. The admin view watches and nudges; it cannot
-- confirm, reject or cancel an order (that stays with the business).
--
--   pay_admin_summary()            counts for the overview
--   pay_admin_attention()          what needs a human: stale receipts, repeat
--                                  rejections, bank details changed while
--                                  orders were open, failed or bounced messages
--   pay_admin_businesses()         businesses with Pay on, methods masked
--   pay_admin_orders(...)          every order, filterable
--   pay_admin_messages(...)        the message log
--   pay_admin_requeue(id)          send a failed message again
--   pay_message_templates          admin-edited subject and intro of each email
--   pay_admin_save_template(...)   / pay_admin_reset_template(...)
-- Every write is recorded in audit_log.

-- Admins may read every message (the team policy shows customer ones only).
DROP POLICY IF EXISTS pay_notifications_admin_read ON public.pay_notifications;
CREATE POLICY pay_notifications_admin_read ON public.pay_notifications
  FOR SELECT TO authenticated USING (public.is_admin());

-- "a•••@example.com": enough to recognise, not enough to harvest.
CREATE OR REPLACE FUNCTION public.pay_mask_email(p text)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN p IS NULL OR position('@' in p) < 2 THEN NULL
    ELSE left(p, 1) || '•••' || substr(p, position('@' in p))
  END;
$$;

-- ---------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pay_message_templates (
  audience    text NOT NULL CHECK (audience IN ('business', 'customer')),
  kind        text NOT NULL,
  subject     text CHECK (subject IS NULL OR length(subject) BETWEEN 3 AND 200),
  intro       text CHECK (intro IS NULL OR length(intro) BETWEEN 3 AND 600),
  enabled     boolean NOT NULL DEFAULT true,
  updated_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (audience, kind),
  -- Only emails that exist (the same list as DEFAULT_EMAIL_COPY in code).
  CONSTRAINT pay_message_templates_known CHECK ((audience || ':' || kind) IN (
    'business:order_started', 'business:receipt_sent',
    'customer:order_started', 'customer:request_sent', 'customer:payment_verified',
    'customer:payment_rejected', 'customer:cancelled', 'customer:processing', 'customer:completed')),
  -- Only the four placeholders the sender fills.
  CONSTRAINT pay_message_templates_placeholders CHECK (
    regexp_replace(coalesce(subject, '') || coalesce(intro, ''), '\{(business|reference|amount|customer)\}', '', 'g') !~ '[{}]')
);

ALTER TABLE public.pay_message_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pay_message_templates FROM anon, authenticated;
GRANT SELECT ON public.pay_message_templates TO authenticated;
DROP POLICY IF EXISTS pay_message_templates_admin_read ON public.pay_message_templates;
CREATE POLICY pay_message_templates_admin_read ON public.pay_message_templates
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.pay_admin_save_template(
  p_audience text, p_kind text, p_subject text, p_intro text, p_enabled boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_before jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT to_jsonb(t) INTO v_before FROM public.pay_message_templates t WHERE audience = p_audience AND kind = p_kind;
  INSERT INTO public.pay_message_templates (audience, kind, subject, intro, enabled, updated_by, updated_at)
  VALUES (p_audience, p_kind, nullif(btrim(p_subject), ''), nullif(btrim(p_intro), ''), coalesce(p_enabled, true), auth.uid(), now())
  ON CONFLICT (audience, kind) DO UPDATE
    SET subject = EXCLUDED.subject, intro = EXCLUDED.intro, enabled = EXCLUDED.enabled,
        updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), 'pay_template_saved', 'pay_message_template', p_audience || ':' || p_kind,
          jsonb_build_object('before', v_before, 'subject', p_subject, 'intro', p_intro, 'enabled', p_enabled));
END $$;

CREATE OR REPLACE FUNCTION public.pay_admin_reset_template(p_audience text, p_kind text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_before jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.pay_message_templates WHERE audience = p_audience AND kind = p_kind
  RETURNING to_jsonb(pay_message_templates) INTO v_before;
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), 'pay_template_reset', 'pay_message_template', p_audience || ':' || p_kind,
          jsonb_build_object('before', v_before));
END $$;

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pay_admin_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'businesses_on', (SELECT count(DISTINCT business_id) FROM public.pay_methods WHERE enabled AND archived_at IS NULL),
    'methods_by_country', coalesce((
      SELECT jsonb_agg(jsonb_build_object('country', country, 'currency', currency, 'kind', kind, 'methods', n, 'businesses', b) ORDER BY n DESC)
      FROM (SELECT country, currency, kind, count(*) n, count(DISTINCT business_id) b
              FROM public.pay_methods WHERE enabled AND archived_at IS NULL GROUP BY 1, 2, 3) x), '[]'::jsonb),
    'orders_by_status', coalesce((
      SELECT jsonb_object_agg(status, n) FROM (SELECT status, count(*) n FROM public.pay_orders GROUP BY 1) x), '{}'::jsonb),
    'paid_by_currency', coalesce((
      SELECT jsonb_agg(jsonb_build_object('currency', currency, 'orders', n, 'amount_minor', amt,
                                          'orders_30d', n30, 'amount_minor_30d', amt30) ORDER BY amt DESC)
      FROM (SELECT currency, count(*) n, sum(amount_minor) amt,
                   count(*) FILTER (WHERE created_at > now() - interval '30 days') n30,
                   coalesce(sum(amount_minor) FILTER (WHERE created_at > now() - interval '30 days'), 0) amt30
              FROM public.pay_orders WHERE status IN ('payment_verified', 'processing', 'completed') GROUP BY 1) x), '[]'::jsonb),
    'orders_30d', (SELECT count(*) FROM public.pay_orders WHERE created_at > now() - interval '30 days'),
    'messages', coalesce((
      SELECT jsonb_object_agg(k, n) FROM (
        SELECT CASE WHEN delivery IN ('bounced', 'complained') THEN delivery ELSE status END k, count(*) n
        FROM public.pay_notifications GROUP BY 1) x), '{}'::jsonb)
  ) INTO r;
  RETURN r;
END $$;

-- What needs a person. Each row: kind, order (if any), business, since, detail.
CREATE OR REPLACE FUNCTION public.pay_admin_attention()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x.since), '[]'::jsonb) INTO r FROM (
    -- A receipt nobody has looked at for two days.
    SELECT 'stale_receipt' AS kind, o.id AS order_id, o.reference, o.business_id, b.name AS business_name,
           o.status_changed_at AS since, jsonb_build_object('amount_minor', o.amount_minor, 'currency', o.currency) AS detail
      FROM public.pay_orders o JOIN public.businesses b ON b.id = o.business_id
     WHERE o.status = 'confirmation_submitted' AND o.status_changed_at < now() - interval '48 hours'
    UNION ALL
    -- Rejected twice or more: a confused customer, or someone trying it on.
    SELECT 'repeat_rejection', o.id, o.reference, o.business_id, b.name, max(e.created_at),
           jsonb_build_object('rejections', count(*), 'status', o.status)
      FROM public.pay_order_events e JOIN public.pay_orders o ON o.id = e.order_id JOIN public.businesses b ON b.id = o.business_id
     WHERE e.to_status = 'payment_rejected'
     GROUP BY o.id, o.reference, o.business_id, b.name, o.status
    HAVING count(*) >= 2
    UNION ALL
    -- Bank details changed in the last 7 days while customers had open orders:
    -- the pattern of an account takeover redirecting payments.
    SELECT 'details_changed_open_orders', NULL, NULL, m.business_id, b.name, max(m.details_changed_at),
           jsonb_build_object('open_orders', (SELECT count(*) FROM public.pay_orders o
                                               WHERE o.business_id = m.business_id
                                                 AND o.status IN ('awaiting_payment', 'confirmation_submitted', 'payment_rejected')))
      FROM public.pay_methods m JOIN public.businesses b ON b.id = m.business_id
     WHERE m.archived_at IS NULL AND m.details_changed_at > now() - interval '7 days'
       AND m.details_changed_at > m.created_at + interval '1 minute'
       AND EXISTS (SELECT 1 FROM public.pay_orders o WHERE o.business_id = m.business_id
                     AND o.status IN ('awaiting_payment', 'confirmation_submitted', 'payment_rejected'))
     GROUP BY m.business_id, b.name
    UNION ALL
    -- A message that never arrived.
    SELECT CASE WHEN n.delivery IN ('bounced', 'complained') THEN 'message_bounced' ELSE 'message_failed' END,
           n.order_id, o.reference, n.business_id, b.name, coalesce(n.delivered_at, n.updated_at),
           jsonb_build_object('notification_id', n.id, 'kind', n.kind, 'audience', n.audience, 'channel', n.channel,
                              'error', coalesce(n.delivery_detail, n.last_error))
      FROM public.pay_notifications n JOIN public.pay_orders o ON o.id = n.order_id JOIN public.businesses b ON b.id = n.business_id
     WHERE n.status = 'failed' OR n.delivery IN ('bounced', 'complained')
  ) x;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.pay_admin_businesses()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x.name), '[]'::jsonb) INTO r FROM (
    SELECT b.id, b.name, b.username,
      (SELECT jsonb_agg(jsonb_build_object(
          'id', m.id, 'kind', m.kind, 'enabled', m.enabled, 'country', m.country, 'currency', m.currency,
          'label', m.label,
          -- Provider name only; never account_ct, and the number masked.
          'provider', coalesce(m.details->>'bank_name', m.details->>'provider'),
          'account', CASE WHEN m.account_last4 IS NULL THEN NULL ELSE '•••• ' || m.account_last4 END,
          'details_changed_at', m.details_changed_at) ORDER BY m.created_at)
         FROM public.pay_methods m WHERE m.business_id = b.id AND m.archived_at IS NULL) AS methods,
      (SELECT count(*) FROM public.pay_orders o WHERE o.business_id = b.id) AS orders,
      (SELECT count(*) FROM public.pay_orders o WHERE o.business_id = b.id
         AND o.status IN ('awaiting_payment', 'confirmation_submitted', 'payment_rejected')) AS open_orders,
      (SELECT count(*) FROM public.pay_orders o WHERE o.business_id = b.id
         AND o.status IN ('payment_verified', 'processing', 'completed')) AS paid_orders,
      (SELECT max(created_at) FROM public.pay_orders o WHERE o.business_id = b.id) AS last_order_at
    FROM public.businesses b
    WHERE EXISTS (SELECT 1 FROM public.pay_methods m WHERE m.business_id = b.id AND m.archived_at IS NULL)
  ) x;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.pay_admin_orders(
  p_status text DEFAULT NULL, p_currency text DEFAULT NULL, p_search text DEFAULT NULL,
  p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r jsonb; v_q text := nullif(btrim(coalesce(p_search, '')), '');
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.pay_orders o JOIN public.businesses b ON b.id = o.business_id
               WHERE (p_status IS NULL OR o.status = p_status) AND (p_currency IS NULL OR o.currency = p_currency)
                 AND (v_q IS NULL OR o.reference ILIKE '%' || v_q || '%' OR b.name ILIKE '%' || v_q || '%')),
    'rows', coalesce(jsonb_agg(x), '[]'::jsonb))
  INTO r FROM (
    SELECT o.id, o.reference, o.business_id, b.name AS business_name, o.source, o.status, o.amount_minor, o.currency,
           o.customer_name, public.pay_mask_email(o.customer_email) AS customer_email,
           o.created_at, o.status_changed_at,
           (SELECT count(*) FROM public.pay_order_receipts rc WHERE rc.order_id = o.id) AS receipts
      FROM public.pay_orders o JOIN public.businesses b ON b.id = o.business_id
     WHERE (p_status IS NULL OR o.status = p_status) AND (p_currency IS NULL OR o.currency = p_currency)
       AND (v_q IS NULL OR o.reference ILIKE '%' || v_q || '%' OR b.name ILIKE '%' || v_q || '%')
     ORDER BY o.created_at DESC
     LIMIT greatest(1, least(coalesce(p_limit, 50), 200)) OFFSET greatest(0, coalesce(p_offset, 0))
  ) x;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.pay_admin_messages(p_filter text DEFAULT 'problems', p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(jsonb_agg(x), '[]'::jsonb) INTO r FROM (
    SELECT n.id, n.order_id, o.reference, b.name AS business_name, n.kind, n.audience, n.channel, n.status,
           n.attempts, n.delivery, coalesce(n.delivery_detail, n.last_error) AS error,
           public.pay_mask_email(n.recipient_email) AS recipient, n.created_at, n.sent_at, n.next_attempt_at
      FROM public.pay_notifications n
      JOIN public.pay_orders o ON o.id = n.order_id
      JOIN public.businesses b ON b.id = n.business_id
     WHERE CASE coalesce(p_filter, 'problems')
             WHEN 'problems' THEN n.status = 'failed' OR n.delivery IN ('bounced', 'complained')
             WHEN 'waiting'  THEN n.status IN ('queued', 'sending')
             ELSE true END
     ORDER BY n.created_at DESC
     LIMIT greatest(1, least(coalesce(p_limit, 100), 500))
  ) x;
  RETURN r;
END $$;

-- Send a failed message again: back in the queue with a fresh count. The
-- cron sender picks it up within two minutes.
CREATE OR REPLACE FUNCTION public.pay_admin_requeue(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_count integer;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  UPDATE public.pay_notifications
     SET status = 'queued', attempts = 0, next_attempt_at = now(), updated_at = now()
   WHERE id = p_id AND status = 'failed';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count > 0 THEN
    INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
    VALUES (auth.uid(), 'pay_message_requeued', 'pay_notification', p_id::text, '{}'::jsonb);
  END IF;
  RETURN v_count > 0;
END $$;

-- Signed-in callers reach these; each checks is_admin() itself. anon never.
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.pay_admin_summary()', 'public.pay_admin_attention()', 'public.pay_admin_businesses()',
    'public.pay_admin_orders(text, text, text, integer, integer)', 'public.pay_admin_messages(text, integer)',
    'public.pay_admin_requeue(uuid)', 'public.pay_admin_save_template(text, text, text, text, boolean)',
    'public.pay_admin_reset_template(text, text)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
