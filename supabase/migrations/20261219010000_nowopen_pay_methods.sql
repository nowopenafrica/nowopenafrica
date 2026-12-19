-- NowOpen Pay, phase A: how a business receives payments.
--
-- pay_methods holds a business's receiving methods (bank transfer, mobile
-- money, pay on delivery, an external payment link). Money goes straight to
-- the business; NowOpen never holds it.
--
-- Rules that live here so no client can skip them:
--   * Account numbers are never stored in plain text. account_ct must be an
--     AES-GCM envelope ("v1:<iv>:<ciphertext>") written by the pay-settings
--     edge function, which holds the key. A plain number is refused by CHECK.
--   * Browsers cannot write either table. Every write goes through
--     pay-settings (service role), which checks the caller owns the business.
--   * Owners, managers, finance staff and admins can read. What they read is
--     ciphertext and the last four digits; nothing here decrypts.
--   * Every add, change, switch and removal writes a pay_settings_events row
--     from a trigger, so the history cannot be forgotten by a code path, and
--     those rows cannot be edited or deleted.
--   * details_changed_at moves whenever the account itself changes (number,
--     bank, account name, link). Checkout uses it to warn customers for 48
--     hours after a change, because swapping in someone else's account is the
--     fraud this feature has to expect.
--
-- Re-runnable: IF NOT EXISTS / DROP ... IF EXISTS throughout.

CREATE TABLE IF NOT EXISTS public.pay_methods (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  kind                text NOT NULL CHECK (kind IN ('bank_transfer', 'mobile_money', 'pay_on_delivery', 'external_link')),
  enabled             boolean NOT NULL DEFAULT true,
  is_default          boolean NOT NULL DEFAULT false,
  country             text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  currency            text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  label               text CHECK (label IS NULL OR length(label) <= 60),
  details             jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  account_ct          text CHECK (account_ct IS NULL OR account_ct ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'),
  account_last4       text CHECK (account_last4 IS NULL OR account_last4 ~ '^[0-9]{2,4}$'),
  instructions        text CHECK (instructions IS NULL OR length(instructions) <= 500),
  created_by          uuid,
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  details_changed_at  timestamptz NOT NULL DEFAULT now(),
  archived_at         timestamptz,
  CONSTRAINT pay_methods_account_matches_kind CHECK (
    (kind IN ('bank_transfer', 'mobile_money')) = (account_ct IS NOT NULL AND account_last4 IS NOT NULL)
  ),
  CONSTRAINT pay_methods_link_is_https CHECK (
    kind <> 'external_link' OR coalesce(details ->> 'url', '') ~ '^https://[^\s]+$'
  ),
  CONSTRAINT pay_methods_archived_is_off CHECK (archived_at IS NULL OR (enabled = false AND is_default = false))
);

CREATE INDEX IF NOT EXISTS pay_methods_business_idx ON public.pay_methods (business_id) WHERE archived_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS pay_methods_one_default ON public.pay_methods (business_id, currency)
  WHERE is_default AND archived_at IS NULL;

CREATE TABLE IF NOT EXISTS public.pay_settings_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  method_id    uuid REFERENCES public.pay_methods(id) ON DELETE SET NULL,
  action       text NOT NULL CHECK (action IN ('added', 'account_changed', 'updated', 'enabled', 'disabled', 'removed')),
  actor_id     uuid,
  summary      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pay_settings_events_business_idx ON public.pay_settings_events (business_id, created_at DESC);

-- updated_at, and details_changed_at when the account itself changes.
CREATE OR REPLACE FUNCTION public.pay_methods_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.details_changed_at := clock_timestamp();
  ELSIF NEW.account_ct IS DISTINCT FROM OLD.account_ct
     OR NEW.details IS DISTINCT FROM OLD.details
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.currency IS DISTINCT FROM OLD.currency THEN
    NEW.details_changed_at := clock_timestamp();
  ELSE
    NEW.details_changed_at := OLD.details_changed_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pay_methods_touch ON public.pay_methods;
CREATE TRIGGER pay_methods_touch BEFORE INSERT OR UPDATE ON public.pay_methods
  FOR EACH ROW EXECUTE FUNCTION public.pay_methods_touch();

-- The history row. Masked: last four digits only, never the ciphertext.
CREATE OR REPLACE FUNCTION public.pay_methods_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'added';
  ELSIF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
    v_action := 'removed';
  ELSIF NEW.details_changed_at IS DISTINCT FROM OLD.details_changed_at THEN
    v_action := 'account_changed';
  ELSIF NEW.enabled AND NOT OLD.enabled THEN
    v_action := 'enabled';
  ELSIF OLD.enabled AND NOT NEW.enabled THEN
    v_action := 'disabled';
  ELSE
    v_action := 'updated';
  END IF;

  INSERT INTO public.pay_settings_events (business_id, method_id, action, actor_id, summary)
  VALUES (
    NEW.business_id, NEW.id, v_action, coalesce(NEW.updated_by, NEW.created_by, auth.uid()),
    jsonb_strip_nulls(jsonb_build_object(
      'kind', NEW.kind,
      'label', NEW.label,
      'currency', NEW.currency,
      'bank_name', NEW.details ->> 'bank_name',
      'provider', NEW.details ->> 'provider',
      'account_name', NEW.details ->> 'account_name',
      'account_last4', NEW.account_last4,
      'previous_last4', CASE WHEN TG_OP = 'UPDATE' AND OLD.account_last4 IS DISTINCT FROM NEW.account_last4 THEN OLD.account_last4 END,
      'enabled', NEW.enabled,
      'is_default', NEW.is_default
    ))
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pay_methods_log ON public.pay_methods;
CREATE TRIGGER pay_methods_log AFTER INSERT OR UPDATE ON public.pay_methods
  FOR EACH ROW EXECUTE FUNCTION public.pay_methods_log();

-- History is append-only, for everyone including the service role.
CREATE OR REPLACE FUNCTION public.pay_settings_events_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'Payment settings history cannot be changed' USING errcode = '42501';
END;
$$;

DROP TRIGGER IF EXISTS pay_settings_events_immutable ON public.pay_settings_events;
CREATE TRIGGER pay_settings_events_immutable BEFORE UPDATE OR DELETE ON public.pay_settings_events
  FOR EACH ROW EXECUTE FUNCTION public.pay_settings_events_immutable();

-- A removed method is archived, never deleted, so later orders can point at
-- it. Deleting the whole business still cascades.
CREATE OR REPLACE FUNCTION public.pay_methods_no_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Archive a payment method instead of deleting it' USING errcode = '42501';
END;
$$;

DROP TRIGGER IF EXISTS pay_methods_no_delete ON public.pay_methods;
CREATE TRIGGER pay_methods_no_delete BEFORE DELETE ON public.pay_methods
  FOR EACH ROW EXECUTE FUNCTION public.pay_methods_no_delete();

ALTER TABLE public.pay_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_settings_events ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.pay_methods FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.pay_settings_events FROM anon, authenticated;
REVOKE ALL ON public.pay_methods FROM anon;
REVOKE ALL ON public.pay_settings_events FROM anon;
GRANT SELECT ON public.pay_methods TO authenticated;
GRANT SELECT ON public.pay_settings_events TO authenticated;

DROP POLICY IF EXISTS "Owners and finance read payment methods" ON public.pay_methods;
CREATE POLICY "Owners and finance read payment methods" ON public.pay_methods
  FOR SELECT TO authenticated
  USING (public.has_business_role(business_id, ARRAY['manager', 'finance']));

DROP POLICY IF EXISTS "Owners and finance read payment history" ON public.pay_settings_events;
CREATE POLICY "Owners and finance read payment history" ON public.pay_settings_events
  FOR SELECT TO authenticated
  USING (public.has_business_role(business_id, ARRAY['manager', 'finance']));
