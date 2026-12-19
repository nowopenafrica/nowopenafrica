-- NowOpen Pay, phase E: one logged outbox for every Pay message.
--
-- Before this, pay-order and pay-manage sent email inline and forgot the
-- result: a Resend outage or a crash between "status changed" and "email
-- sent" lost the message silently, and nobody could see whether a customer
-- had been told.
--
-- Now:
--   * Every row in pay_order_events (the append-only status log) queues its
--     messages here, inside the same transaction, through a trigger. If the
--     status change commits, its messages exist. Nothing depends on the
--     function staying alive after the update.
--   * idempotency_key is UNIQUE, so a retried trigger or a retried request can
--     never queue the same message twice.
--   * The functions send what is due right away; tick_pay_notifications()
--     (pg_cron, every 2 minutes) wakes pay-notify for retries only when
--     something is actually due.
--   * resend-webhook records delivered / bounced / complained against
--     provider_message_id through pay_notification_delivery().
--
-- Browser access: the business team may READ the messages sent to its
-- customers (to answer "did they get the email?"). Messages to the team
-- itself, which carry team members' addresses, are not readable from the
-- browser. Nobody writes from the browser.

CREATE TABLE IF NOT EXISTS public.pay_notifications (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id            uuid NOT NULL REFERENCES public.pay_orders(id),
  business_id         uuid NOT NULL,
  event_id            uuid REFERENCES public.pay_order_events(id),
  kind                text NOT NULL CHECK (kind IN (
                        'order_started', 'request_issued', 'request_sent', 'receipt_sent',
                        'payment_verified', 'payment_rejected', 'cancelled', 'processing', 'completed')),
  audience            text NOT NULL CHECK (audience IN ('business', 'customer')),
  channel             text NOT NULL CHECK (channel IN ('email', 'in_app')),
  recipient_user_id   uuid,
  recipient_email     text CHECK (recipient_email IS NULL OR length(recipient_email) <= 320),
  idempotency_key     text NOT NULL UNIQUE CHECK (length(idempotency_key) <= 200),
  status              text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts            integer NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 20),
  next_attempt_at     timestamptz NOT NULL DEFAULT now(),
  last_error          text CHECK (last_error IS NULL OR length(last_error) <= 500),
  provider_message_id text CHECK (provider_message_id IS NULL OR length(provider_message_id) <= 200),
  delivery            text CHECK (delivery IS NULL OR delivery IN ('delivered', 'bounced', 'complained')),
  delivery_detail     text CHECK (delivery_detail IS NULL OR length(delivery_detail) <= 400),
  delivered_at        timestamptz,
  sent_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  -- An email needs an address; an in-app message needs a person. Explicit
  -- IS NOT NULL: a CHECK that evaluates to NULL passes.
  CONSTRAINT pay_notifications_recipient CHECK (
    (channel = 'email'  AND recipient_email IS NOT NULL) OR
    (channel = 'in_app' AND recipient_user_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS pay_notifications_due_idx
  ON public.pay_notifications (next_attempt_at) WHERE status IN ('queued', 'sending');
CREATE INDEX IF NOT EXISTS pay_notifications_order_idx ON public.pay_notifications (order_id, created_at);
CREATE INDEX IF NOT EXISTS pay_notifications_provider_idx
  ON public.pay_notifications (provider_message_id) WHERE provider_message_id IS NOT NULL;

ALTER TABLE public.pay_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pay_notifications FROM anon, authenticated;
GRANT SELECT ON public.pay_notifications TO authenticated;

DROP POLICY IF EXISTS pay_notifications_team_read ON public.pay_notifications;
CREATE POLICY pay_notifications_team_read ON public.pay_notifications
  FOR SELECT TO authenticated
  USING (audience = 'customer'
         AND public.has_business_role(business_id, ARRAY['manager', 'finance', 'booking_manager', 'support']));

-- Queue one message to everyone on the team who hears about money: the owner
-- and active managers and finance staff. key_prefix makes it idempotent.
CREATE OR REPLACE FUNCTION public.pay_enqueue_team(p_order uuid, p_business uuid, p_event uuid, p_kind text, p_key_prefix text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT DISTINCT t.user_id, u.email
    FROM (
      SELECT b.user_id FROM public.businesses b WHERE b.id = p_business AND b.user_id IS NOT NULL
      UNION
      SELECT m.user_id FROM public.business_members m
      WHERE m.business_id = p_business AND m.status = 'active'
        AND m.role IN ('manager', 'finance') AND m.user_id IS NOT NULL
    ) t
    LEFT JOIN auth.users u ON u.id = t.user_id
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
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.pay_enqueue_team(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

-- Queue the messages one status change causes. Who hears what:
--   order_started   (a customer started an order)  → team by email + in-app; customer gets their link
--   request_issued  (the team issued a request)    → owner in-app when someone else issued it.
--                                                    The customer's email is queued by pay-manage,
--                                                    only when the team chose to send it.
--   receipt_sent    (customer says they paid)      → team by email + in-app
--   verified / rejected / cancelled / processing / completed → customer by email (+ in-app if signed in)
-- "Team" for money news = the owner and active managers and finance staff.
CREATE OR REPLACE FUNCTION public.pay_order_events_enqueue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  o        public.pay_orders%ROWTYPE;
  v_owner  uuid;
  v_kind   text;
  v_team   boolean := false;
  v_cust   boolean := false;
BEGIN
  SELECT * INTO o FROM public.pay_orders WHERE id = NEW.order_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT user_id INTO v_owner FROM public.businesses WHERE id = o.business_id;

  v_kind := CASE
    WHEN NEW.from_status IS NULL AND o.source = 'request' THEN 'request_issued'
    WHEN NEW.from_status IS NULL THEN 'order_started'
    WHEN NEW.to_status = 'confirmation_submitted' THEN 'receipt_sent'
    WHEN NEW.to_status IN ('payment_verified', 'payment_rejected', 'cancelled', 'processing', 'completed') THEN NEW.to_status
    ELSE NULL
  END;
  IF v_kind IS NULL THEN RETURN NEW; END IF;

  v_team := v_kind IN ('order_started', 'receipt_sent');
  v_cust := v_kind IN ('order_started', 'payment_verified', 'payment_rejected', 'cancelled', 'processing', 'completed');

  IF v_team THEN
    PERFORM public.pay_enqueue_team(o.id, o.business_id, NEW.id, v_kind, NEW.id::text);
  END IF;

  IF v_kind = 'request_issued' AND v_owner IS NOT NULL AND o.created_by IS DISTINCT FROM v_owner THEN
    INSERT INTO public.pay_notifications (order_id, business_id, event_id, kind, audience, channel, recipient_user_id, idempotency_key)
    VALUES (o.id, o.business_id, NEW.id, v_kind, 'business', 'in_app', v_owner,
            NEW.id::text || ':in_app:business:' || v_owner::text)
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  IF v_cust THEN
    IF o.customer_email IS NOT NULL AND o.customer_email <> '' THEN
      INSERT INTO public.pay_notifications (order_id, business_id, event_id, kind, audience, channel, recipient_email, idempotency_key)
      VALUES (o.id, o.business_id, NEW.id, v_kind, 'customer', 'email', lower(o.customer_email),
              NEW.id::text || ':email:customer')
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
    IF o.customer_user_id IS NOT NULL THEN
      INSERT INTO public.pay_notifications (order_id, business_id, event_id, kind, audience, channel, recipient_user_id, idempotency_key)
      VALUES (o.id, o.business_id, NEW.id, v_kind, 'customer', 'in_app', o.customer_user_id,
              NEW.id::text || ':in_app:customer')
      ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A message must never block a payment status change. The change is the
  -- record that matters; the warning lands in the Postgres log.
  RAISE WARNING 'pay_order_events_enqueue: % (order %)', SQLERRM, NEW.order_id;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.pay_order_events_enqueue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS pay_order_events_enqueue ON public.pay_order_events;
CREATE TRIGGER pay_order_events_enqueue
  AFTER INSERT ON public.pay_order_events
  FOR EACH ROW EXECUTE FUNCTION public.pay_order_events_enqueue();

-- A second receipt on an order already waiting for a check changes no status,
-- so the event trigger stays silent. Tell the team anyway: it may be the
-- missing half of a split payment. (The first receipt is announced by the
-- status change to confirmation_submitted, which runs right after it.)
CREATE OR REPLACE FUNCTION public.pay_order_receipts_enqueue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.pay_orders WHERE id = NEW.order_id AND status = 'confirmation_submitted') THEN
    PERFORM public.pay_enqueue_team(NEW.order_id, NEW.business_id, NULL, 'receipt_sent', 'receipt:' || NEW.id::text);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'pay_order_receipts_enqueue: % (order %)', SQLERRM, NEW.order_id;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.pay_order_receipts_enqueue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS pay_order_receipts_enqueue ON public.pay_order_receipts;
CREATE TRIGGER pay_order_receipts_enqueue
  AFTER INSERT ON public.pay_order_receipts
  FOR EACH ROW EXECUTE FUNCTION public.pay_order_receipts_enqueue();

-- Hand out due messages to one sender at a time. SKIP LOCKED lets the
-- functions' immediate send and the cron sender run side by side without
-- sending one message twice. A row stuck in 'sending' for 10 minutes (the
-- sender died) is handed out again.
CREATE OR REPLACE FUNCTION public.pay_notifications_claim(p_limit integer DEFAULT 25, p_order uuid DEFAULT NULL)
RETURNS SETOF public.pay_notifications
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.pay_notifications n
     SET status = 'sending', attempts = n.attempts + 1, updated_at = now()
   WHERE n.id IN (
     SELECT id FROM public.pay_notifications
      WHERE ((status = 'queued' AND next_attempt_at <= now())
          OR (status = 'sending' AND updated_at < now() - interval '10 minutes'))
        AND (p_order IS NULL OR order_id = p_order)
      ORDER BY created_at
      LIMIT greatest(1, least(coalesce(p_limit, 25), 100))
      FOR UPDATE SKIP LOCKED)
  RETURNING n.*;
$$;

REVOKE ALL ON FUNCTION public.pay_notifications_claim(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_notifications_claim(integer, uuid) TO service_role;

-- Resend's delivery webhook, matched on the id Resend gave when it accepted
-- the email. Opens and clicks are not recorded.
CREATE OR REPLACE FUNCTION public.pay_notification_delivery(p_provider_id text, p_kind text, p_detail text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_count integer;
BEGIN
  IF p_provider_id IS NULL OR p_kind NOT IN ('delivered', 'bounced', 'complained') THEN
    RETURN false;
  END IF;
  UPDATE public.pay_notifications
     SET delivery = p_kind,
         delivery_detail = left(p_detail, 400),
         delivered_at = now(),
         updated_at = now()
   WHERE provider_message_id = p_provider_id AND channel = 'email'
     -- A bounce after "delivered" is worth knowing; "delivered" after a bounce is not.
     AND (delivery IS NULL OR p_kind <> 'delivered');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END $$;

REVOKE ALL ON FUNCTION public.pay_notification_delivery(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_notification_delivery(text, text, text) TO service_role;

-- Wake pay-notify only when something is due, the same way tick_activation
-- wakes activation-run (automation_secret from private_config).
CREATE OR REPLACE FUNCTION public.tick_pay_notifications()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE v_key text; v_anon text; v_id bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.pay_notifications
     WHERE (status = 'queued' AND next_attempt_at <= now())
        OR (status = 'sending' AND updated_at < now() - interval '10 minutes')
  ) THEN
    RETURN NULL;
  END IF;
  SELECT value INTO v_key  FROM public.private_config WHERE key = 'automation_secret';
  SELECT value INTO v_anon FROM public.private_config WHERE key = 'anon_key';
  IF v_key IS NULL THEN
    RAISE NOTICE 'tick_pay_notifications: automation_secret not configured.';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url     := 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/pay-notify',
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key
    ),
    timeout_milliseconds := 60000
  ) INTO v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.tick_pay_notifications() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('nowopen-pay-notifications', '*/2 * * * *', 'select public.tick_pay_notifications();');
