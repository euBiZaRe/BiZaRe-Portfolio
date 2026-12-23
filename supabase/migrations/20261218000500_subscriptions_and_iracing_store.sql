-- ============================================================================
-- BiZaRe Unified Platform — Phase S3.3: Subscriptions, Plans & iRacing Store
-- GBP-only integer minor units, strict RLS, atomic webhook sync RPCs.
-- ============================================================================

-- 1. Link Stripe Customer IDs on public.profiles (protected from client mutation)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS stripe_customer_id text UNIQUE;

CREATE OR REPLACE FUNCTION public.protect_profile_stripe_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_admin() THEN
    IF NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id THEN
      RAISE EXCEPTION 'FORBIDDEN: stripe_customer_id can only be modified by trusted backend services.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_stripe ON public.profiles;
CREATE TRIGGER trg_profiles_protect_stripe
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_stripe_fields();

-- 2. Extend public.products with release lifecycle, billing model & iRacing metadata
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS release_status text NOT NULL DEFAULT 'available'
    CHECK (release_status IN ('available', 'in_development', 'coming_soon')),
  ADD COLUMN IF NOT EXISTS billing_model text NOT NULL DEFAULT 'one_time'
    CHECK (billing_model IN ('free', 'one_time', 'subscription', 'bundle')),
  ADD COLUMN IF NOT EXISTS features jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS compatibility jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS install_instructions text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS faqs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS trial_days integer NOT NULL DEFAULT 0 CHECK (trial_days >= 0);

-- 3. Subscription Plans (monthly / annual GBP pricing + Stripe Price ID mapping)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  tier_label text NOT NULL DEFAULT 'Standard',
  billing_interval text NOT NULL CHECK (billing_interval IN ('month', 'year')),
  currency text NOT NULL DEFAULT 'GBP' CHECK (currency = 'GBP'),
  price_pence integer NOT NULL CHECK (price_pence > 0),
  stripe_price_id text UNIQUE,
  trial_days integer NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_subscription_plans_product
  ON public.subscription_plans (product_id, active, sort_order);

DROP TRIGGER IF EXISTS trg_subscription_plans_updated_at ON public.subscription_plans;
CREATE TRIGGER trg_subscription_plans_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "subscription_plans_public_read"
  ON public.subscription_plans
  FOR SELECT
  TO anon, authenticated
  USING (
    public.is_admin()
    OR (
      active = true
      AND EXISTS (
        SELECT 1 FROM public.products p
        WHERE p.id = subscription_plans.product_id AND p.published = true
      )
    )
  );

CREATE POLICY "subscription_plans_admin_all"
  ON public.subscription_plans
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. Customer Subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  plan_id uuid REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  stripe_subscription_id text NOT NULL UNIQUE,
  stripe_customer_id text NOT NULL,
  stripe_price_id text,
  billing_interval text NOT NULL DEFAULT 'month' CHECK (billing_interval IN ('month', 'year')),
  status text NOT NULL CHECK (
    status IN ('trialing', 'active', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused')
  ),
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  current_period_start timestamptz,
  current_period_end timestamptz,
  canceled_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status
  ON public.subscriptions (user_id, status, current_period_end DESC);

DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "subscriptions_owner_or_admin_read"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- 5. Subscription Invoices / Billing History
CREATE TABLE IF NOT EXISTS public.subscription_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stripe_invoice_id text NOT NULL UNIQUE,
  currency text NOT NULL DEFAULT 'GBP' CHECK (currency = 'GBP'),
  amount_paid_pence integer NOT NULL DEFAULT 0 CHECK (amount_paid_pence >= 0),
  amount_due_pence integer NOT NULL DEFAULT 0 CHECK (amount_due_pence >= 0),
  status text NOT NULL,
  hosted_invoice_url text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_user
  ON public.subscription_invoices (user_id, created_at DESC);

ALTER TABLE public.subscription_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "subscription_invoices_owner_or_admin_read"
  ON public.subscription_invoices
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- 6. Extend public.entitlements to link subscriptions
ALTER TABLE public.entitlements
  ADD COLUMN IF NOT EXISTS subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL;

ALTER TABLE public.entitlements
  DROP CONSTRAINT IF EXISTS entitlements_grant_type_check;

ALTER TABLE public.entitlements
  ADD CONSTRAINT entitlements_grant_type_check
  CHECK (grant_type IN ('free', 'paid', 'subscription', 'admin_grant'));

-- 7. Atomic Subscription Sync RPC (service_role only)
CREATE OR REPLACE FUNCTION public.sync_stripe_subscription(
  p_event_id text,
  p_event_type text,
  p_user_id uuid,
  p_product_id uuid,
  p_plan_id uuid,
  p_stripe_subscription_id text,
  p_stripe_customer_id text,
  p_stripe_price_id text,
  p_billing_interval text,
  p_status text,
  p_cancel_at_period_end boolean,
  p_current_period_start timestamptz,
  p_current_period_end timestamptz,
  p_canceled_at timestamptz,
  p_ended_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.stripe_events%ROWTYPE;
  v_sub_id uuid;
  v_ent_id uuid;
  v_requires_licence boolean;
  v_licence_key text;
  v_grants_access boolean;
BEGIN
  IF p_event_id IS NULL OR char_length(trim(p_event_id)) = 0 THEN
    RAISE EXCEPTION 'INVALID_EVENT_ID';
  END IF;

  SELECT * INTO v_event
  FROM public.stripe_events
  WHERE id = p_event_id
  FOR UPDATE;

  IF FOUND AND v_event.status = 'processed' THEN
    RETURN jsonb_build_object('ok', true, 'idempotent', true, 'stripe_subscription_id', p_stripe_subscription_id);
  END IF;

  SELECT requires_licence INTO v_requires_licence
  FROM public.products
  WHERE id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND';
  END IF;

  -- Link Stripe customer ID to profile
  UPDATE public.profiles
  SET stripe_customer_id = p_stripe_customer_id
  WHERE id = p_user_id
    AND (stripe_customer_id IS NULL OR stripe_customer_id = p_stripe_customer_id);

  -- Upsert subscription row
  INSERT INTO public.subscriptions (
    user_id, product_id, plan_id, stripe_subscription_id, stripe_customer_id,
    stripe_price_id, billing_interval, status, cancel_at_period_end,
    current_period_start, current_period_end, canceled_at, ended_at
  )
  VALUES (
    p_user_id, p_product_id, p_plan_id, p_stripe_subscription_id, p_stripe_customer_id,
    p_stripe_price_id, COALESCE(p_billing_interval, 'month'), p_status, COALESCE(p_cancel_at_period_end, false),
    p_current_period_start, p_current_period_end, p_canceled_at, p_ended_at
  )
  ON CONFLICT (stripe_subscription_id) DO UPDATE
    SET plan_id = COALESCE(EXCLUDED.plan_id, public.subscriptions.plan_id),
        stripe_price_id = COALESCE(EXCLUDED.stripe_price_id, public.subscriptions.stripe_price_id),
        billing_interval = EXCLUDED.billing_interval,
        status = EXCLUDED.status,
        cancel_at_period_end = EXCLUDED.cancel_at_period_end,
        current_period_start = COALESCE(EXCLUDED.current_period_start, public.subscriptions.current_period_start),
        current_period_end = COALESCE(EXCLUDED.current_period_end, public.subscriptions.current_period_end),
        canceled_at = EXCLUDED.canceled_at,
        ended_at = EXCLUDED.ended_at
  RETURNING id INTO v_sub_id;

  -- Grant/keep access for active/trialing (and period-end-cancelled while still active);
  -- Revoke for canceled, unpaid, incomplete_expired, or past_due beyond recovery.
  v_grants_access := p_status IN ('active', 'trialing');

  IF v_grants_access THEN
    INSERT INTO public.entitlements (user_id, product_id, subscription_id, grant_type, status, revoked_at)
    VALUES (p_user_id, p_product_id, v_sub_id, 'subscription', 'active', NULL)
    ON CONFLICT (user_id, product_id) DO UPDATE
      SET subscription_id = v_sub_id,
          grant_type = 'subscription',
          status = 'active',
          revoked_at = NULL
    RETURNING id INTO v_ent_id;

    IF v_requires_licence THEN
      INSERT INTO public.licences (entitlement_id, user_id, product_id, licence_key, status, revoked_at)
      VALUES (
        v_ent_id,
        p_user_id,
        p_product_id,
        'BZR-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 4))
               || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 4))
               || '-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 4)),
        'active',
        NULL
      )
      ON CONFLICT (entitlement_id) DO UPDATE
        SET status = 'active',
            revoked_at = NULL
      RETURNING licence_key INTO v_licence_key;
    END IF;
  ELSE
    -- Revoke only subscription-granted entitlements when subscription ends or fails renewal
    UPDATE public.entitlements
    SET status = 'revoked',
        revoked_at = now()
    WHERE user_id = p_user_id
      AND product_id = p_product_id
      AND grant_type = 'subscription'
    RETURNING id INTO v_ent_id;

    IF v_ent_id IS NOT NULL THEN
      UPDATE public.licences
      SET status = 'revoked',
          revoked_at = now()
      WHERE entitlement_id = v_ent_id;
    END IF;
  END IF;

  INSERT INTO public.stripe_events (id, event_type, outcome, status, error_message, processed_at)
  VALUES (
    p_event_id,
    p_event_type,
    CASE WHEN v_grants_access THEN 'subscription_active' ELSE 'subscription_revoked_or_inactive' END,
    'processed',
    NULL,
    now()
  )
  ON CONFLICT (id) DO UPDATE
    SET outcome = EXCLUDED.outcome,
        status = 'processed',
        error_message = NULL,
        processed_at = now();

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_table, target_id, details)
  VALUES (
    NULL,
    'stripe_subscription_synced',
    'subscriptions',
    v_sub_id::text,
    jsonb_build_object(
      'event_id', p_event_id,
      'event_type', p_event_type,
      'user_id', p_user_id,
      'product_id', p_product_id,
      'status', p_status,
      'cancel_at_period_end', p_cancel_at_period_end,
      'grants_access', v_grants_access
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'subscription_id', v_sub_id,
    'entitlement_id', v_ent_id,
    'grants_access', v_grants_access,
    'licence_key', v_licence_key
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_stripe_subscription(text, text, uuid, uuid, uuid, text, text, text, text, text, boolean, timestamptz, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_stripe_subscription(text, text, uuid, uuid, uuid, text, text, text, text, text, boolean, timestamptz, timestamptz, timestamptz, timestamptz) TO service_role;

-- 8. Atomic Subscription Invoice Recorder RPC (service_role only)
CREATE OR REPLACE FUNCTION public.record_stripe_invoice(
  p_event_id text,
  p_event_type text,
  p_stripe_invoice_id text,
  p_stripe_subscription_id text,
  p_currency text,
  p_amount_paid_pence integer,
  p_amount_due_pence integer,
  p_status text,
  p_hosted_invoice_url text,
  p_paid_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.stripe_events%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  IF UPPER(COALESCE(p_currency, '')) <> 'GBP' THEN
    RAISE EXCEPTION 'INVOICE_CURRENCY_MISMATCH';
  END IF;

  SELECT * INTO v_event FROM public.stripe_events WHERE id = p_event_id FOR UPDATE;
  IF FOUND AND v_event.status = 'processed' THEN
    RETURN jsonb_build_object('ok', true, 'idempotent', true, 'stripe_invoice_id', p_stripe_invoice_id);
  END IF;

  SELECT * INTO v_sub
  FROM public.subscriptions
  WHERE stripe_subscription_id = p_stripe_subscription_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUBSCRIPTION_NOT_FOUND';
  END IF;

  INSERT INTO public.subscription_invoices (
    subscription_id, user_id, stripe_invoice_id, currency,
    amount_paid_pence, amount_due_pence, status, hosted_invoice_url, paid_at
  )
  VALUES (
    v_sub.id, v_sub.user_id, p_stripe_invoice_id, 'GBP',
    GREATEST(COALESCE(p_amount_paid_pence, 0), 0),
    GREATEST(COALESCE(p_amount_due_pence, 0), 0),
    p_status, p_hosted_invoice_url, p_paid_at
  )
  ON CONFLICT (stripe_invoice_id) DO UPDATE
    SET amount_paid_pence = EXCLUDED.amount_paid_pence,
        status = EXCLUDED.status,
        hosted_invoice_url = COALESCE(EXCLUDED.hosted_invoice_url, public.subscription_invoices.hosted_invoice_url),
        paid_at = COALESCE(EXCLUDED.paid_at, public.subscription_invoices.paid_at);

  -- On invoice.payment_failed or payment_action_required, mark subscription past_due if currently active
  IF p_event_type IN ('invoice.payment_failed', 'invoice.payment_action_required') AND v_sub.status = 'active' THEN
    UPDATE public.subscriptions SET status = 'past_due' WHERE id = v_sub.id;
  ELSIF p_event_type = 'invoice.paid' AND v_sub.status IN ('past_due', 'incomplete') THEN
    UPDATE public.subscriptions SET status = 'active' WHERE id = v_sub.id;
    UPDATE public.entitlements
    SET status = 'active', revoked_at = NULL
    WHERE user_id = v_sub.user_id AND product_id = v_sub.product_id AND grant_type = 'subscription';
  END IF;

  INSERT INTO public.stripe_events (id, event_type, outcome, status, error_message, processed_at)
  VALUES (p_event_id, p_event_type, p_status, 'processed', NULL, now())
  ON CONFLICT (id) DO UPDATE
    SET outcome = EXCLUDED.outcome,
        status = 'processed',
        error_message = NULL,
        processed_at = now();

  RETURN jsonb_build_object('ok', true, 'idempotent', false, 'subscription_id', v_sub.id, 'invoice_status', p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.record_stripe_invoice(text, text, text, text, text, integer, integer, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_stripe_invoice(text, text, text, text, text, integer, integer, text, text, timestamptz) TO service_role;
