import { createServiceClient } from '../_shared/supabaseAuth.ts';
import {
  createStripeVerificationClient,
  getStripeWebhookSecret,
  stripeCryptoProvider
} from '../_shared/stripeClient.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function toIso(unixSeconds?: number | null): string | null {
  if (!unixSeconds || typeof unixSeconds !== 'number') return null;
  return new Date(unixSeconds * 1000).toISOString();
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }

  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return jsonResponse({ error: 'Missing stripe-signature header.' }, 400);
  }

  let webhookSecret: string;
  try {
    webhookSecret = getStripeWebhookSecret();
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status || 503;
    return jsonResponse({ error: err instanceof Error ? err.message : 'Webhook secret missing.' }, status);
  }

  const rawBody = await req.text();
  if (!rawBody) {
    return jsonResponse({ error: 'Empty webhook payload.' }, 400);
  }

  const stripe = createStripeVerificationClient();
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      webhookSecret,
      undefined,
      stripeCryptoProvider
    );
  } catch {
    return jsonResponse({ error: 'Invalid Stripe webhook signature.' }, 400);
  }

  const serviceClient = createServiceClient();

  // 1. Checkout Session Completed / Async Succeeded
  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const session = event.data.object as {
      id: string;
      mode?: string | null;
      customer?: string | null;
      subscription?: string | null;
      currency?: string | null;
      amount_total?: number | null;
      payment_status?: string | null;
      payment_intent?: string | { id?: string } | null;
      client_reference_id?: string | null;
      metadata?: Record<string, string> | null;
    };

    // Subscription-mode checkout completion
    if (session.mode === 'subscription') {
      const userId = (session.metadata?.user_id || '').trim();
      const productId = (session.metadata?.product_id || '').trim();
      const planId = (session.metadata?.plan_id || '').trim();
      const subId = typeof session.subscription === 'string' ? session.subscription : '';
      const custId = typeof session.customer === 'string' ? session.customer : '';

      if (!UUID_RE.test(userId) || !UUID_RE.test(productId) || !subId || !custId) {
        return jsonResponse({ error: 'Subscription checkout session missing valid metadata.' }, 400);
      }

      if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
        await serviceClient.from('stripe_events').upsert(
          {
            id: event.id,
            event_type: event.type,
            outcome: 'awaiting_subscription_payment',
            status: 'processed',
            error_message: null
          },
          { onConflict: 'id' }
        );
        return jsonResponse({ received: true, awaitingPayment: true }, 200);
      }

      const { data: syncRes, error: syncErr } = await serviceClient.rpc('sync_stripe_subscription', {
        p_event_id: event.id,
        p_event_type: event.type,
        p_user_id: userId,
        p_product_id: productId,
        p_plan_id: UUID_RE.test(planId) ? planId : null,
        p_stripe_subscription_id: subId,
        p_stripe_customer_id: custId,
        p_stripe_price_id: null,
        p_billing_interval: 'month',
        p_status: 'active',
        p_cancel_at_period_end: false,
        p_current_period_start: null,
        p_current_period_end: null,
        p_canceled_at: null,
        p_ended_at: null
      });

      if (syncErr) return jsonResponse({ error: syncErr.message }, 400);
      return jsonResponse({ received: true, ...syncRes }, 200);
    }

    // One-time payment checkout completion
    const orderId = (session.metadata?.order_id || session.client_reference_id || '').trim();
    const userId = (session.metadata?.user_id || '').trim();
    const productId = (session.metadata?.product_id || '').trim();
    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id || null;

    if (!UUID_RE.test(orderId) || !UUID_RE.test(userId) || !UUID_RE.test(productId)) {
      return jsonResponse({ error: 'Webhook session missing valid order/user/product metadata.' }, 400);
    }

    if (event.type === 'checkout.session.completed' && session.payment_status !== 'paid') {
      await serviceClient.from('stripe_events').upsert(
        {
          id: event.id,
          event_type: event.type,
          outcome: 'awaiting_async_payment',
          status: 'processed',
          order_id: orderId,
          error_message: null
        },
        { onConflict: 'id' }
      );
      return jsonResponse({ received: true, awaitingPayment: true, orderId }, 200);
    }

    const { data: rpcResult, error: rpcErr } = await serviceClient.rpc('complete_stripe_order', {
      p_event_id: event.id,
      p_event_type: event.type,
      p_order_id: orderId,
      p_user_id: userId,
      p_product_id: productId,
      p_checkout_session_id: session.id,
      p_payment_intent_id: paymentIntentId,
      p_currency: (session.currency || '').toUpperCase(),
      p_amount_total_pence: session.amount_total ?? -1,
      p_payment_status: session.payment_status || ''
    });

    if (rpcErr) {
      await serviceClient.from('stripe_events').upsert(
        {
          id: event.id,
          event_type: event.type,
          outcome: 'validation_failed',
          status: 'failed',
          order_id: UUID_RE.test(orderId) ? orderId : null,
          error_message: rpcErr.message
        },
        { onConflict: 'id' }
      );
      return jsonResponse({ error: rpcErr.message }, 400);
    }

    return jsonResponse({ received: true, ...rpcResult }, 200);
  }

  // 2. Customer Subscription Created / Updated / Deleted
  if (
    event.type === 'customer.subscription.created' ||
    event.type === 'customer.subscription.updated' ||
    event.type === 'customer.subscription.deleted'
  ) {
    const sub = event.data.object as {
      id: string;
      customer: string;
      status: string;
      cancel_at_period_end?: boolean;
      current_period_start?: number | null;
      current_period_end?: number | null;
      canceled_at?: number | null;
      ended_at?: number | null;
      metadata?: Record<string, string> | null;
      items?: { data?: Array<{ price?: { id?: string; recurring?: { interval?: string } } }> };
    };

    let userId = (sub.metadata?.user_id || '').trim();
    let productId = (sub.metadata?.product_id || '').trim();
    let planId = (sub.metadata?.plan_id || '').trim();

    if (!UUID_RE.test(userId) || !UUID_RE.test(productId)) {
      const { data: existingSub } = await serviceClient
        .from('subscriptions')
        .select('user_id, product_id, plan_id')
        .eq('stripe_subscription_id', sub.id)
        .maybeSingle();

      if (existingSub) {
        userId = existingSub.user_id;
        productId = existingSub.product_id;
        planId = existingSub.plan_id || '';
      }
    }

    if (!UUID_RE.test(userId) || !UUID_RE.test(productId)) {
      return jsonResponse({ error: 'Subscription event missing user_id or product_id mapping.' }, 400);
    }

    const firstItem = sub.items?.data?.[0]?.price;
    const priceId = firstItem?.id || null;
    const interval = firstItem?.recurring?.interval === 'year' ? 'year' : 'month';
    const effectiveStatus = event.type === 'customer.subscription.deleted' ? 'canceled' : sub.status;

    const { data: syncRes, error: syncErr } = await serviceClient.rpc('sync_stripe_subscription', {
      p_event_id: event.id,
      p_event_type: event.type,
      p_user_id: userId,
      p_product_id: productId,
      p_plan_id: UUID_RE.test(planId) ? planId : null,
      p_stripe_subscription_id: sub.id,
      p_stripe_customer_id: sub.customer,
      p_stripe_price_id: priceId,
      p_billing_interval: interval,
      p_status: effectiveStatus,
      p_cancel_at_period_end: Boolean(sub.cancel_at_period_end),
      p_current_period_start: toIso(sub.current_period_start),
      p_current_period_end: toIso(sub.current_period_end),
      p_canceled_at: toIso(sub.canceled_at),
      p_ended_at: toIso(sub.ended_at)
    });

    if (syncErr) return jsonResponse({ error: syncErr.message }, 400);
    return jsonResponse({ received: true, ...syncRes }, 200);
  }

  // 3. Invoice Paid / Payment Failed / Action Required
  if (
    event.type === 'invoice.paid' ||
    event.type === 'invoice.payment_failed' ||
    event.type === 'invoice.payment_action_required'
  ) {
    const inv = event.data.object as {
      id: string;
      subscription?: string | null;
      currency?: string | null;
      amount_paid?: number | null;
      amount_due?: number | null;
      status?: string | null;
      hosted_invoice_url?: string | null;
      status_transitions?: { paid_at?: number | null } | null;
    };

    const subId = typeof inv.subscription === 'string' ? inv.subscription : '';
    if (!subId) {
      await serviceClient.from('stripe_events').upsert(
        { id: event.id, event_type: event.type, outcome: 'ignored_non_subscription_invoice', status: 'processed' },
        { onConflict: 'id' }
      );
      return jsonResponse({ received: true, ignored: true }, 200);
    }

    const { data: invRes, error: invErr } = await serviceClient.rpc('record_stripe_invoice', {
      p_event_id: event.id,
      p_event_type: event.type,
      p_stripe_invoice_id: inv.id,
      p_stripe_subscription_id: subId,
      p_currency: (inv.currency || 'GBP').toUpperCase(),
      p_amount_paid_pence: inv.amount_paid ?? 0,
      p_amount_due_pence: inv.amount_due ?? 0,
      p_status: inv.status || (event.type === 'invoice.paid' ? 'paid' : 'open'),
      p_hosted_invoice_url: inv.hosted_invoice_url || null,
      p_paid_at: toIso(inv.status_transitions?.paid_at)
    });

    if (invErr) return jsonResponse({ error: invErr.message }, 400);
    return jsonResponse({ received: true, ...invRes }, 200);
  }

  // 4. Failed / Expired One-Time Checkout
  if (
    event.type === 'checkout.session.async_payment_failed' ||
    event.type === 'checkout.session.expired'
  ) {
    const session = event.data.object as {
      id: string;
      mode?: string | null;
      client_reference_id?: string | null;
      metadata?: Record<string, string> | null;
    };

    if (session.mode === 'subscription') {
      await serviceClient.from('stripe_events').upsert(
        { id: event.id, event_type: event.type, outcome: 'subscription_checkout_expired', status: 'processed' },
        { onConflict: 'id' }
      );
      return jsonResponse({ received: true, expired: true }, 200);
    }

    const orderId = (session.metadata?.order_id || session.client_reference_id || '').trim();
    if (!UUID_RE.test(orderId)) {
      return jsonResponse({ error: 'Webhook session missing valid order metadata.' }, 400);
    }

    const targetStatus = event.type === 'checkout.session.expired' ? 'cancelled' : 'failed';
    const { data: failResult, error: failErr } = await serviceClient.rpc('fail_stripe_order', {
      p_event_id: event.id,
      p_event_type: event.type,
      p_order_id: orderId,
      p_checkout_session_id: session.id,
      p_target_status: targetStatus,
      p_reason: event.type
    });

    if (failErr) return jsonResponse({ error: failErr.message }, 400);
    return jsonResponse({ received: true, ...failResult }, 200);
  }

  await serviceClient.from('stripe_events').upsert(
    { id: event.id, event_type: event.type, outcome: 'ignored', status: 'processed', error_message: null },
    { onConflict: 'id' }
  );

  return jsonResponse({ received: true, ignored: true }, 200);
});
