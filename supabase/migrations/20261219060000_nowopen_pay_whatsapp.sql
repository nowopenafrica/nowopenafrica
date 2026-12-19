-- NowOpen Pay, phase G: WhatsApp alerts to the business when a customer says
-- they have paid.
--
-- Only to people who turned it on for themselves (owner, managers, finance),
-- each with their own number. This is a separate consent from WhatsApp
-- marketing: turning on payment alerts never opts anyone in to campaigns.
-- A STOP sent after turning alerts on stops them; turning them on again
-- after a STOP is a new, explicit choice.
--
-- Two gates before anything goes out:
--   feature flag pay_whatsapp_alerts (off)   no row is even queued while off
--   PAY_WA_TEMPLATE on the server (unset)    an approved UTILITY template
-- Email and in-app alerts carry on exactly as before.
--
-- Delivery: sends are written to whatsapp_outbound too, so the conversation
-- shows in the WhatsApp inbox and Meta's receipts (delivered, read, failed)
-- reach pay_notifications through the existing webhook.

INSERT INTO public.feature_flags (key, enabled, label, description, default_when_unreachable)
VALUES ('pay_whatsapp_alerts', false, 'Pay: WhatsApp alerts',
        'Sends a WhatsApp alert to business owners and staff who turned it on when a customer says they have paid. Needs an approved template (PAY_WA_TEMPLATE) and a working payment method on the WhatsApp Business account.',
        false)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Who wants alerts, on which number
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pay_whatsapp_alerts (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone       text NOT NULL CHECK (phone ~ '^[1-9][0-9]{7,14}$'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, user_id)
);

ALTER TABLE public.pay_whatsapp_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pay_whatsapp_alerts FROM anon, authenticated;
GRANT SELECT ON public.pay_whatsapp_alerts TO authenticated;
DROP POLICY IF EXISTS pay_whatsapp_alerts_own ON public.pay_whatsapp_alerts;
CREATE POLICY pay_whatsapp_alerts_own ON public.pay_whatsapp_alerts
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

-- Owner, or an active manager / finance member. Admins are not included:
-- alerts are for the people who check the bank account.
CREATE OR REPLACE FUNCTION public.pay_is_money_team(p_business uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_user IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business AND b.user_id = p_user)
    OR EXISTS (SELECT 1 FROM public.business_members m
                WHERE m.business_id = p_business AND m.user_id = p_user
                  AND m.status = 'active' AND m.role IN ('manager', 'finance')));
$$;
REVOKE ALL ON FUNCTION public.pay_is_money_team(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.pay_whatsapp_alert_status(p_business uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE a public.pay_whatsapp_alerts; t public.whatsapp_threads; b public.businesses;
BEGIN
  IF NOT public.pay_is_money_team(p_business, auth.uid()) THEN
    RAISE EXCEPTION 'Only the owner, managers and finance staff can do that.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.pay_whatsapp_alerts WHERE business_id = p_business AND user_id = auth.uid();
  IF a.phone IS NOT NULL THEN SELECT * INTO t FROM public.whatsapp_threads WHERE phone = a.phone; END IF;
  SELECT * INTO b FROM public.businesses WHERE id = p_business;
  RETURN jsonb_build_object(
    'on', a.phone IS NOT NULL,
    'phone', a.phone,
    'stopped', a.phone IS NOT NULL AND t.marketing_consent = 'opted_out' AND t.consent_at > a.updated_at,
    'switch', coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'pay_whatsapp_alerts'), false),
    'suggested', CASE WHEN b.user_id = auth.uid() THEN coalesce(nullif(btrim(b.whatsapp), ''), nullif(btrim(b.phone), '')) END);
END $$;

CREATE OR REPLACE FUNCTION public.pay_whatsapp_alert_set(p_business uuid, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'); v_name text;
BEGIN
  IF NOT public.pay_is_money_team(p_business, auth.uid()) THEN
    RAISE EXCEPTION 'Only the owner, managers and finance staff can do that.' USING ERRCODE = '42501';
  END IF;
  -- Fail closed: a number without its country code could reach a stranger.
  IF v_phone !~ '^[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Enter the WhatsApp number with its country code, for example +234 803 000 0000.' USING ERRCODE = '22023';
  END IF;
  SELECT name INTO v_name FROM public.businesses WHERE id = p_business;

  -- The thread lets the send appear in the WhatsApp inbox. Marketing consent
  -- is left exactly as it was.
  INSERT INTO public.whatsapp_threads (phone, display_name, business_id, source)
  VALUES (v_phone, v_name, p_business, 'manual')
  ON CONFLICT (phone) DO NOTHING;

  INSERT INTO public.pay_whatsapp_alerts (business_id, user_id, phone)
  VALUES (p_business, auth.uid(), v_phone)
  ON CONFLICT (business_id, user_id) DO UPDATE SET phone = EXCLUDED.phone, updated_at = now();

  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), 'pay_whatsapp_alerts_on', 'business', p_business::text,
          jsonb_build_object('phone_last4', right(v_phone, 4)));
  RETURN jsonb_build_object('ok', true, 'phone', v_phone);
END $$;

CREATE OR REPLACE FUNCTION public.pay_whatsapp_alert_clear(p_business uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first.' USING ERRCODE = '42501'; END IF;
  -- Anyone may turn their own alerts off, even after leaving the team.
  DELETE FROM public.pay_whatsapp_alerts WHERE business_id = p_business AND user_id = auth.uid();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count > 0 THEN
    INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
    VALUES (auth.uid(), 'pay_whatsapp_alerts_off', 'business', p_business::text, '{}'::jsonb);
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

REVOKE ALL ON FUNCTION public.pay_whatsapp_alert_status(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pay_whatsapp_alert_set(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pay_whatsapp_alert_clear(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_whatsapp_alert_status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pay_whatsapp_alert_set(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pay_whatsapp_alert_clear(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- The outbox learns a third channel
-- ---------------------------------------------------------------------------
ALTER TABLE public.pay_notifications ADD COLUMN IF NOT EXISTS recipient_phone text
  CHECK (recipient_phone IS NULL OR recipient_phone ~ '^[1-9][0-9]{7,14}$');

ALTER TABLE public.pay_notifications DROP CONSTRAINT IF EXISTS pay_notifications_channel_check;
ALTER TABLE public.pay_notifications ADD CONSTRAINT pay_notifications_channel_check
  CHECK (channel IN ('email', 'in_app', 'whatsapp'));
ALTER TABLE public.pay_notifications DROP CONSTRAINT IF EXISTS pay_notifications_recipient;
ALTER TABLE public.pay_notifications ADD CONSTRAINT pay_notifications_recipient CHECK (
  (channel = 'email'    AND recipient_email IS NOT NULL) OR
  (channel = 'in_app'   AND recipient_user_id IS NOT NULL) OR
  (channel = 'whatsapp' AND recipient_phone IS NOT NULL AND recipient_user_id IS NOT NULL AND audience = 'business'));

-- Same as phase E, plus: a receipt also queues WhatsApp for team members
-- who turned alerts on, only while the switch is on.
CREATE OR REPLACE FUNCTION public.pay_enqueue_team(p_order uuid, p_business uuid, p_event uuid, p_kind text, p_key_prefix text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r record; v_wa boolean;
BEGIN
  v_wa := p_kind = 'receipt_sent'
      AND coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'pay_whatsapp_alerts'), false);
  FOR r IN
    SELECT DISTINCT t.user_id, u.email, a.phone
    FROM (
      SELECT b.user_id FROM public.businesses b WHERE b.id = p_business AND b.user_id IS NOT NULL
      UNION
      SELECT m.user_id FROM public.business_members m
      WHERE m.business_id = p_business AND m.status = 'active'
        AND m.role IN ('manager', 'finance') AND m.user_id IS NOT NULL
    ) t
    LEFT JOIN auth.users u ON u.id = t.user_id
    LEFT JOIN public.pay_whatsapp_alerts a ON a.business_id = p_business AND a.user_id = t.user_id
  LOOP
    INSERT INTO public.pay_notifications (order_id, business_id, event_id, kind, audience, channel, recipient_user_id, idempotency_key)
    VALUES (p_order, p_business, p_event, p_kind, 'business', 'in_app', r.user_id,
            p_key_prefix || ':in_app:business:' || r.user_id::text)
    ON CONFLICT (idempotency_key) DO NOTHING;
    IF r.email IS NOT NULL AND r.email <> '' THEN
      INSERT INTO public.pay_notifications (order_id, business_id, event_id, kind, audience, channel, recipient_user_id, recipient_email, idempotency_key)
      VALUES (p_order, p_business, p_event, p_kind, 'business', 'email', r.user_id, lower(r.email),
              p_key_prefix || ':email:business:' || r.user_id::text)
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
    IF v_wa AND r.phone IS NOT NULL THEN
      INSERT INTO public.pay_notifications (order_id, business_id, event_id, kind, audience, channel, recipient_user_id, recipient_phone, idempotency_key)
      VALUES (p_order, p_business, p_event, p_kind, 'business', 'whatsapp', r.user_id, r.phone,
              p_key_prefix || ':whatsapp:business:' || r.user_id::text)
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.pay_enqueue_team(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

-- Meta's receipts, carried from whatsapp_outbound (which the webhook keeps
-- in rank order: a late "delivered" never hides "failed").
CREATE OR REPLACE FUNCTION public.pay_whatsapp_receipt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.provider_message_id IS NULL OR NEW.delivery_status IS NOT DISTINCT FROM OLD.delivery_status THEN
    RETURN NEW;
  END IF;
  IF NEW.delivery_status IN ('delivered', 'read', 'failed') THEN
    UPDATE public.pay_notifications
       SET delivery = CASE WHEN NEW.delivery_status = 'failed' THEN 'bounced' ELSE 'delivered' END,
           delivery_detail = CASE WHEN NEW.delivery_status = 'failed'
             THEN left('WhatsApp did not deliver: ' || coalesce(NEW.failure_detail, NEW.failure_code::text, 'no reason given'), 400) END,
           delivered_at = CASE WHEN NEW.delivery_status = 'failed' THEN delivered_at ELSE coalesce(delivered_at, now()) END,
           updated_at = now()
     WHERE channel = 'whatsapp' AND provider_message_id = NEW.provider_message_id;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'pay_whatsapp_receipt: %', SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_pay_whatsapp_receipt ON public.whatsapp_outbound;
CREATE TRIGGER trg_pay_whatsapp_receipt
  AFTER UPDATE OF delivery_status ON public.whatsapp_outbound
  FOR EACH ROW EXECUTE FUNCTION public.pay_whatsapp_receipt();

-- Admin message log: show WhatsApp recipients partly hidden too.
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
           coalesce(public.pay_mask_email(n.recipient_email),
                    CASE WHEN n.recipient_phone IS NOT NULL THEN '+' || left(n.recipient_phone, 3) || '•••' || right(n.recipient_phone, 2) END) AS recipient,
           n.created_at, n.sent_at, n.next_attempt_at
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
REVOKE ALL ON FUNCTION public.pay_admin_messages(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_admin_messages(text, integer) TO authenticated;
