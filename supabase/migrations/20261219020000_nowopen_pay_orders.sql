-- NowOpen Pay, phase B: customer orders.
--
-- A pay_order is one payment a customer means to make to one business. It is
-- created by the pay-order edge function in one of three ways:
--   request  — the business issues it (amount it set), shares the link;
--   buy_now  — the customer pays for fixed-price items (server prices them);
--   customer — the customer pays an amount they agreed with the business.
-- The money goes straight to the business. NowOpen records the order, shows
-- the instructions, and later carries the receipt and the business's check.
--
-- Rules that live here:
--   * The reference (NOP-XXXXX-XXXXX, crypto, ~50 bits) is the customer's
--     bearer token. Nobody reads this table by reference through the API; the
--     edge function does, and returns only what the order page needs.
--   * Browsers cannot write. Every change is made by pay-order (service role).
--   * Amount, currency, items, business, source, reference and the customer's
--     details are fixed once written. A wrong amount is cancelled and reissued.
--   * Status moves only along the map in pay_order_guard, and every move is an
--     append-only pay_order_events row with who made it.
--   * Members of the business (owner, manager, finance, bookings, support) and
--     the signed-in customer who placed it can read it. Nobody else.
--
-- Also: business_products / business_services gain an optional exact price
-- (price_minor + price_currency) that "Pay now" can charge. The free-text
-- price column is untouched and stays what the profile shows.
--
-- Re-runnable.

ALTER TABLE public.business_products ADD COLUMN IF NOT EXISTS price_minor bigint;
ALTER TABLE public.business_products ADD COLUMN IF NOT EXISTS price_currency text;
ALTER TABLE public.business_services ADD COLUMN IF NOT EXISTS price_minor bigint;
ALTER TABLE public.business_services ADD COLUMN IF NOT EXISTS price_currency text;

ALTER TABLE public.business_products DROP CONSTRAINT IF EXISTS business_products_pay_price;
ALTER TABLE public.business_products ADD CONSTRAINT business_products_pay_price CHECK (
  (price_minor IS NULL AND price_currency IS NULL)
  OR (price_minor IS NOT NULL AND price_currency IS NOT NULL
      AND price_minor > 0 AND price_minor <= 100000000000 AND price_currency ~ '^[A-Z]{3}$')
);
ALTER TABLE public.business_services DROP CONSTRAINT IF EXISTS business_services_pay_price;
ALTER TABLE public.business_services ADD CONSTRAINT business_services_pay_price CHECK (
  (price_minor IS NULL AND price_currency IS NULL)
  OR (price_minor IS NOT NULL AND price_currency IS NOT NULL
      AND price_minor > 0 AND price_minor <= 100000000000 AND price_currency ~ '^[A-Z]{3}$')
);

CREATE TABLE IF NOT EXISTS public.pay_orders (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference          text NOT NULL UNIQUE CHECK (reference ~ '^NOP-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$'),
  business_id        uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  source             text NOT NULL CHECK (source IN ('request', 'buy_now', 'customer')),
  created_by         uuid,
  customer_user_id   uuid,
  customer_name      text NOT NULL CHECK (length(customer_name) BETWEEN 2 AND 120),
  customer_email     text CHECK (customer_email IS NULL OR (length(customer_email) <= 254 AND customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  customer_phone     text CHECK (customer_phone IS NULL OR customer_phone ~ '^\+?[0-9]{7,15}$'),
  description        text CHECK (description IS NULL OR length(description) <= 300),
  customer_note      text CHECK (customer_note IS NULL OR length(customer_note) <= 1000),
  items              jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) <= 20),
  amount_minor       bigint NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 100000000000),
  currency           text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status             text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN (
                       'awaiting_payment', 'confirmation_submitted', 'payment_rejected', 'payment_verified',
                       'processing', 'completed', 'cancelled', 'refund_requested', 'refunded', 'refund_declined')),
  status_note        text CHECK (status_note IS NULL OR length(status_note) <= 500),
  last_actor_id      uuid,
  last_actor_role    text CHECK (last_actor_role IS NULL OR last_actor_role IN ('customer', 'business', 'admin', 'system')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  status_changed_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pay_orders_contact CHECK (customer_email IS NOT NULL OR customer_phone IS NOT NULL),
  CONSTRAINT pay_orders_request_has_issuer CHECK (source <> 'request' OR created_by IS NOT NULL),
  CONSTRAINT pay_orders_buy_now_has_items CHECK (source <> 'buy_now' OR jsonb_array_length(items) > 0)
);

CREATE INDEX IF NOT EXISTS pay_orders_business_idx ON public.pay_orders (business_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS pay_orders_customer_idx ON public.pay_orders (customer_user_id, created_at DESC) WHERE customer_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.pay_order_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     uuid NOT NULL REFERENCES public.pay_orders(id) ON DELETE CASCADE,
  business_id  uuid NOT NULL,
  from_status  text,
  to_status    text NOT NULL,
  actor_id     uuid,
  actor_role   text,
  note         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pay_order_events_order_idx ON public.pay_order_events (order_id, created_at);

-- The status map. src/lib and the edge function read the same map from
-- supabase/functions/_shared/pay/orderStatus.ts; a test holds them equal.
CREATE OR REPLACE FUNCTION public.pay_order_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_next jsonb := '{
    "awaiting_payment":       ["confirmation_submitted", "payment_verified", "cancelled"],
    "confirmation_submitted": ["payment_verified", "payment_rejected", "cancelled"],
    "payment_rejected":       ["confirmation_submitted", "payment_verified", "cancelled"],
    "payment_verified":       ["processing", "completed", "refund_requested"],
    "processing":             ["completed", "refund_requested"],
    "completed":              ["refund_requested"],
    "refund_requested":       ["refunded", "refund_declined"],
    "refund_declined":        ["refund_requested"]
  }'::jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'awaiting_payment' THEN
      RAISE EXCEPTION 'A new order starts awaiting payment' USING errcode = '22023';
    END IF;
    RETURN NEW;  -- its first history row is written AFTER INSERT, below
  END IF;

  IF (NEW.reference, NEW.business_id, NEW.source, NEW.amount_minor, NEW.currency, NEW.items,
      NEW.customer_name, NEW.customer_email, NEW.customer_phone, NEW.customer_user_id, NEW.created_by,
      NEW.description, NEW.customer_note, NEW.created_at)
     IS DISTINCT FROM
     (OLD.reference, OLD.business_id, OLD.source, OLD.amount_minor, OLD.currency, OLD.items,
      OLD.customer_name, OLD.customer_email, OLD.customer_phone, OLD.customer_user_id, OLD.created_by,
      OLD.description, OLD.customer_note, OLD.created_at) THEN
    RAISE EXCEPTION 'An order''s amount, items and customer are fixed; cancel it and issue a new one' USING errcode = '22023';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT coalesce(v_next -> OLD.status ? NEW.status, false) THEN
      RAISE EXCEPTION 'An order cannot go from % to %', OLD.status, NEW.status USING errcode = '22023';
    END IF;
    NEW.status_changed_at := clock_timestamp();
    INSERT INTO public.pay_order_events (order_id, business_id, from_status, to_status, actor_id, actor_role, note)
    VALUES (NEW.id, NEW.business_id, OLD.status, NEW.status, NEW.last_actor_id, NEW.last_actor_role, NEW.status_note);
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS pay_order_guard ON public.pay_orders;
CREATE TRIGGER pay_order_guard BEFORE INSERT OR UPDATE ON public.pay_orders
  FOR EACH ROW EXECUTE FUNCTION public.pay_order_guard();

-- The first history row, written once the order row exists (the events FK
-- needs it). A BEFORE INSERT write would also run for rows that a CHECK then
-- refuses.
CREATE OR REPLACE FUNCTION public.pay_order_log_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  INSERT INTO public.pay_order_events (order_id, business_id, from_status, to_status, actor_id, actor_role, note)
  VALUES (NEW.id, NEW.business_id, NULL, NEW.status, NEW.last_actor_id, NEW.last_actor_role, NULL);
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS pay_order_log_created ON public.pay_orders;
CREATE TRIGGER pay_order_log_created AFTER INSERT ON public.pay_orders
  FOR EACH ROW EXECUTE FUNCTION public.pay_order_log_created();

CREATE OR REPLACE FUNCTION public.pay_order_events_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Order history cannot be changed' USING errcode = '42501';
END;
$fn$;

DROP TRIGGER IF EXISTS pay_order_events_immutable ON public.pay_order_events;
CREATE TRIGGER pay_order_events_immutable BEFORE UPDATE OR DELETE ON public.pay_order_events
  FOR EACH ROW EXECUTE FUNCTION public.pay_order_events_immutable();

-- Orders are never deleted one by one; deleting the whole business cascades.
CREATE OR REPLACE FUNCTION public.pay_orders_no_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Orders are cancelled, not deleted' USING errcode = '42501';
END;
$fn$;

DROP TRIGGER IF EXISTS pay_orders_no_delete ON public.pay_orders;
CREATE TRIGGER pay_orders_no_delete BEFORE DELETE ON public.pay_orders
  FOR EACH ROW EXECUTE FUNCTION public.pay_orders_no_delete();

-- Which currencies a business can be paid in right now. Public on purpose:
-- the profile shows "Make a payment" only when this is non-empty. It says
-- nothing about accounts, only that a way to pay exists.
CREATE OR REPLACE FUNCTION public.pay_business_currencies(p_business uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT coalesce(array_agg(DISTINCT m.currency ORDER BY m.currency), '{}')
  FROM public.pay_methods m
  JOIN public.businesses b ON b.id = m.business_id
  WHERE m.business_id = p_business
    AND m.enabled
    AND m.archived_at IS NULL
    AND b.user_id IS NOT NULL;
$fn$;

REVOKE ALL ON FUNCTION public.pay_business_currencies(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pay_business_currencies(uuid) TO anon, authenticated;

ALTER TABLE public.pay_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_order_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pay_orders FROM anon;
REVOKE ALL ON public.pay_order_events FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.pay_orders FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.pay_order_events FROM authenticated;
GRANT SELECT ON public.pay_orders TO authenticated;
GRANT SELECT ON public.pay_order_events TO authenticated;

DROP POLICY IF EXISTS "Business team reads its orders" ON public.pay_orders;
CREATE POLICY "Business team reads its orders" ON public.pay_orders
  FOR SELECT TO authenticated
  USING (public.has_business_role(business_id, ARRAY['manager', 'finance', 'booking_manager', 'support']));

DROP POLICY IF EXISTS "Customers read their own orders" ON public.pay_orders;
CREATE POLICY "Customers read their own orders" ON public.pay_orders
  FOR SELECT TO authenticated
  USING (customer_user_id IS NOT NULL AND customer_user_id = auth.uid());

DROP POLICY IF EXISTS "Business team reads order history" ON public.pay_order_events;
CREATE POLICY "Business team reads order history" ON public.pay_order_events
  FOR SELECT TO authenticated
  USING (public.has_business_role(business_id, ARRAY['manager', 'finance', 'booking_manager', 'support']));
