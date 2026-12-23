-- ============================================================================
-- BiZaRe Unified Platform — Phase S3: Stripe Payment Lifecycle & Atomic RPCs
-- GBP-only integer minor units, idempotent stripe_events, atomic order fulfillment.
-- ============================================================================

-- 1. Extend public.orders with safe Stripe payment status & failure reason
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'paid', 'failed', 'cancelled', 'refunded'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS stripe_payment_status text,
  ADD COLUMN IF NOT EXISTS failure_reason text;

CREATE INDEX IF NOT EXISTS idx_orders_checkout_session
  ON public.orders (stripe_checkout_session_id)
  WHERE stripe_checkout_session_id IS NOT NULL;

-- 2. Extend public.stripe_events for retryable idempotency & auditability
ALTER TABLE public.stripe_events
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'processed'
    CHECK (status IN ('processing', 'processed', 'failed')),
  ADD COLUMN IF NOT EXISTS error_message text,
  ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS trg_stripe_events_updated_at ON public.stripe_events;
CREATE TRIGGER trg_stripe_events_updated_at
  BEFORE UPDATE ON public.stripe_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Atomic Stripe payment completion RPC (service_role only)
CREATE OR REPLACE FUNCTION public.complete_stripe_order(
  p_event_id text,
  p_event_type text,
  p_order_id uuid,
  p_user_id uuid,
  p_product_id uuid,
  p_checkout_session_id text,
  p_payment_intent_id text,
  p_currency text,
  p_amount_total_pence integer,
  p_payment_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.stripe_events%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_requires_licence boolean;
  v_entitlement_id uuid;
  v_licence_key text;
  v_has_item boolean;
BEGIN
  IF p_event_id IS NULL OR char_length(trim(p_event_id)) = 0 THEN
    RAISE EXCEPTION 'INVALID_EVENT_ID';
  END IF;

  IF UPPER(COALESCE(p_currency, '')) <> 'GBP' THEN
    RAISE EXCEPTION 'ORDER_CURRENCY_MISMATCH';
  END IF;

  IF COALESCE(p_payment_status, '') <> 'paid' THEN
    RAISE EXCEPTION 'PAYMENT_NOT_PAID';
  END IF;

  IF p_amount_total_pence IS NULL OR p_amount_total_pence <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  -- Idempotency check (locked if already present)
  SELECT * INTO v_event
  FROM public.stripe_events
  WHERE id = p_event_id
  FOR UPDATE;

  IF FOUND AND v_event.status = 'processed' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'order_id', COALESCE(v_event.order_id, p_order_id)
    );
  END IF;

  -- Lock target order
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND';
  END IF;

  IF v_order.user_id <> p_user_id THEN
    RAISE EXCEPTION 'ORDER_USER_MISMATCH';
  END IF;

  IF UPPER(v_order.currency) <> 'GBP' THEN
    RAISE EXCEPTION 'ORDER_CURRENCY_MISMATCH';
  END IF;

  IF v_order.total_pence <> p_amount_total_pence THEN
    RAISE EXCEPTION 'ORDER_AMOUNT_MISMATCH';
  END IF;

  IF v_order.stripe_checkout_session_id IS NOT NULL
     AND p_checkout_session_id IS NOT NULL
     AND v_order.stripe_checkout_session_id <> p_checkout_session_id THEN
    RAISE EXCEPTION 'ORDER_SESSION_MISMATCH';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.order_items
    WHERE order_id = p_order_id AND product_id = p_product_id
  ) INTO v_has_item;

  IF NOT v_has_item THEN
    RAISE EXCEPTION 'ORDER_PRODUCT_MISMATCH';
  END IF;

  SELECT requires_licence INTO v_requires_licence
  FROM public.products
  WHERE id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND';
  END IF;

  -- If order was already paid by a prior event (e.g., checkout.session.completed + async_payment_succeeded)
  IF v_order.status = 'paid' THEN
    INSERT INTO public.stripe_events (id, event_type, outcome, status, error_message, order_id, processed_at)
    VALUES (p_event_id, p_event_type, 'already_paid', 'processed', NULL, p_order_id, now())
    ON CONFLICT (id) DO UPDATE
      SET outcome = 'already_paid',
          status = 'processed',
          error_message = NULL,
          order_id = p_order_id,
          processed_at = now();

    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'order_id', p_order_id
    );
  END IF;

  -- Mark order as paid
  UPDATE public.orders
  SET status = 'paid',
      stripe_checkout_session_id = COALESCE(p_checkout_session_id, stripe_checkout_session_id),
      stripe_payment_intent_id = COALESCE(p_payment_intent_id, stripe_payment_intent_id),
      stripe_payment_status = p_payment_status,
      failure_reason = NULL
  WHERE id = p_order_id;

  -- Create or activate entitlement
  INSERT INTO public.entitlements (user_id, product_id, order_id, grant_type, status, revoked_at)
  VALUES (p_user_id, p_product_id, p_order_id, 'paid', 'active', NULL)
  ON CONFLICT (user_id, product_id) DO UPDATE
    SET order_id = EXCLUDED.order_id,
        grant_type = 'paid',
        status = 'active',
        revoked_at = NULL
  RETURNING id INTO v_entitlement_id;

  -- Generate or reactivate licence if required
  IF v_requires_licence THEN
    INSERT INTO public.licences (entitlement_id, user_id, product_id, licence_key, status, revoked_at)
    VALUES (
      v_entitlement_id,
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

  -- Record processed Stripe event
  INSERT INTO public.stripe_events (id, event_type, outcome, status, error_message, order_id, processed_at)
  VALUES (p_event_id, p_event_type, 'paid', 'processed', NULL, p_order_id, now())
  ON CONFLICT (id) DO UPDATE
    SET outcome = 'paid',
        status = 'processed',
        error_message = NULL,
        order_id = p_order_id,
        processed_at = now();

  -- Audit log
  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_table, target_id, details)
  VALUES (
    NULL,
    'stripe_payment_completed',
    'orders',
    p_order_id::text,
    jsonb_build_object(
      'event_id', p_event_id,
      'event_type', p_event_type,
      'user_id', p_user_id,
      'product_id', p_product_id,
      'amount_pence', p_amount_total_pence,
      'currency', 'GBP',
      'entitlement_id', v_entitlement_id
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'order_id', p_order_id,
    'entitlement_id', v_entitlement_id,
    'licence_key', v_licence_key
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_stripe_order(text, text, uuid, uuid, uuid, text, text, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_stripe_order(text, text, uuid, uuid, uuid, text, text, text, integer, text) TO service_role;

-- 4. Atomic Stripe payment failure/expiration RPC (service_role only)
CREATE OR REPLACE FUNCTION public.fail_stripe_order(
  p_event_id text,
  p_event_type text,
  p_order_id uuid,
  p_checkout_session_id text,
  p_target_status text DEFAULT 'failed',
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.stripe_events%ROWTYPE;
  v_order public.orders%ROWTYPE;
BEGIN
  IF p_target_status NOT IN ('failed', 'cancelled') THEN
    RAISE EXCEPTION 'INVALID_TARGET_STATUS';
  END IF;

  SELECT * INTO v_event
  FROM public.stripe_events
  WHERE id = p_event_id
  FOR UPDATE;

  IF FOUND AND v_event.status = 'processed' THEN
    RETURN jsonb_build_object('ok', true, 'idempotent', true, 'order_id', p_order_id);
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND';
  END IF;

  -- Never downgrade a paid or refunded order
  IF v_order.status = 'pending' THEN
    UPDATE public.orders
    SET status = p_target_status,
        stripe_checkout_session_id = COALESCE(p_checkout_session_id, stripe_checkout_session_id),
        stripe_payment_status = p_target_status,
        failure_reason = p_reason
    WHERE id = p_order_id;
  END IF;

  INSERT INTO public.stripe_events (id, event_type, outcome, status, error_message, order_id, processed_at)
  VALUES (p_event_id, p_event_type, p_target_status, 'processed', p_reason, p_order_id, now())
  ON CONFLICT (id) DO UPDATE
    SET outcome = p_target_status,
        status = 'processed',
        error_message = p_reason,
        order_id = p_order_id,
        processed_at = now();

  RETURN jsonb_build_object('ok', true, 'idempotent', false, 'order_id', p_order_id, 'status', p_target_status);
END;
$$;

REVOKE ALL ON FUNCTION public.fail_stripe_order(text, text, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_stripe_order(text, text, uuid, text, text, text) TO service_role;
