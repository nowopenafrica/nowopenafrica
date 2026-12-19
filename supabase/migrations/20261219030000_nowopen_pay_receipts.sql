-- NowOpen Pay, phase C: payment receipts.
--
-- After paying the business directly, the customer sends proof from the order
-- page: a screenshot or PDF of the transfer, plus the name on the account they
-- paid from. Sending it moves the order to confirmation_submitted. It does NOT
-- mean the money arrived; only the business can say that (phase D).
--
-- Receipts are private. They hold bank names, account fragments and amounts.
--   * Bucket pay-receipts is private, 10 MB, PDF/PNG/JPEG/WebP only, and has
--     NO storage.objects policies: no browser can list, read or write it
--     directly. The pay-order function hands out a one-time signed upload slot
--     for one path, checks the file it receives, and (phase D) serves the
--     business short-lived signed links to view it.
--   * pay_order_receipts is append-only and written only by the function.
--     The business team and the signed-in customer can read the rows.
--
-- Re-runnable.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pay-receipts', 'pay-receipts', false, 10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE IF NOT EXISTS public.pay_order_receipts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       uuid NOT NULL REFERENCES public.pay_orders(id) ON DELETE CASCADE,
  business_id    uuid NOT NULL,
  storage_path   text NOT NULL UNIQUE CHECK (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png|jpg|webp)$'),
  mime_type      text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes     integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  payer_name     text NOT NULL CHECK (length(payer_name) BETWEEN 2 AND 120),
  amount_minor   bigint CHECK (amount_minor IS NULL OR (amount_minor > 0 AND amount_minor <= 100000000000)),
  paid_on        date,
  note           text CHECK (note IS NULL OR length(note) <= 500),
  submitted_by   uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pay_order_receipts_path_is_order CHECK (split_part(storage_path, '/', 1) = order_id::text)
);

CREATE INDEX IF NOT EXISTS pay_order_receipts_order_idx ON public.pay_order_receipts (order_id, created_at);

-- At most five per order, the same number pay-order enforces.
CREATE OR REPLACE FUNCTION public.pay_order_receipts_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE
  v_order public.pay_orders%ROWTYPE;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Receipts cannot be changed or removed' USING errcode = '42501';
  END IF;
  SELECT * INTO v_order FROM public.pay_orders WHERE id = NEW.order_id FOR UPDATE;
  IF v_order.business_id IS DISTINCT FROM NEW.business_id THEN
    RAISE EXCEPTION 'Receipt and order belong to different businesses' USING errcode = '22023';
  END IF;
  IF v_order.status NOT IN ('awaiting_payment', 'payment_rejected', 'confirmation_submitted') THEN
    RAISE EXCEPTION 'This order is not taking receipts' USING errcode = '22023';
  END IF;
  IF (SELECT count(*) FROM public.pay_order_receipts WHERE order_id = NEW.order_id) >= 5 THEN
    RAISE EXCEPTION 'An order takes at most five receipts' USING errcode = '22023';
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS pay_order_receipts_guard ON public.pay_order_receipts;
CREATE TRIGGER pay_order_receipts_guard BEFORE INSERT OR UPDATE OR DELETE ON public.pay_order_receipts
  FOR EACH ROW EXECUTE FUNCTION public.pay_order_receipts_guard();

ALTER TABLE public.pay_order_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pay_order_receipts FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.pay_order_receipts FROM authenticated;
GRANT SELECT ON public.pay_order_receipts TO authenticated;

DROP POLICY IF EXISTS "Business team reads receipts" ON public.pay_order_receipts;
CREATE POLICY "Business team reads receipts" ON public.pay_order_receipts
  FOR SELECT TO authenticated
  USING (public.has_business_role(business_id, ARRAY['manager', 'finance', 'booking_manager', 'support']));

DROP POLICY IF EXISTS "Customers read their own receipts" ON public.pay_order_receipts;
CREATE POLICY "Customers read their own receipts" ON public.pay_order_receipts
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pay_orders o
    WHERE o.id = order_id AND o.customer_user_id IS NOT NULL AND o.customer_user_id = auth.uid()
  ));
