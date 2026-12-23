import { corsHeaders, requireAuthenticatedUser } from '../_shared/supabaseAuth.ts';
import { getStripeTestClient } from '../_shared/stripeClient.ts';

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method Not Allowed' }, 405);

  const auth = await requireAuthenticatedUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const subscriptionId = typeof body?.subscriptionId === 'string' ? body.subscriptionId.trim() : '';
  const action = typeof body?.action === 'string' ? body.action.trim() : '';

  if (!subscriptionId || !['cancel_at_period_end', 'reactivate', 'cancel_immediately'].includes(action)) {
    return jsonResponse({ error: 'subscriptionId and valid action are required.' }, 400);
  }

  const { data: sub, error: subErr } = await auth.serviceClient
    .from('subscriptions')
    .select('*')
    .eq('id', subscriptionId)
    .maybeSingle();

  if (subErr) return jsonResponse({ error: 'Unable to load subscription.' }, 500);
  if (!sub) return jsonResponse({ error: 'Subscription not found.' }, 404);

  const { data: roleRow } = await auth.serviceClient
    .from('user_roles')
    .select('role')
    .eq('user_id', auth.user.id)
    .maybeSingle();
  const isAdmin = roleRow?.role === 'admin' || auth.user.app_metadata?.role === 'admin';

  if (sub.user_id !== auth.user.id && !isAdmin) {
    return jsonResponse({ error: 'Forbidden.' }, 403);
  }
  if (action === 'cancel_immediately' && !isAdmin) {
    return jsonResponse({ error: 'Immediate cancellation requires administrator authorisation.' }, 403);
  }

  let stripe;
  try {
    stripe = getStripeTestClient();
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status || 503;
    return jsonResponse({ error: err instanceof Error ? err.message : 'Stripe not configured.' }, status);
  }

  try {
    let updated;
    if (action === 'cancel_immediately') {
      updated = await stripe.subscriptions.cancel(sub.stripe_subscription_id);
    } else {
      updated = await stripe.subscriptions.update(sub.stripe_subscription_id, {
        cancel_at_period_end: action === 'cancel_at_period_end'
      });
    }

    await auth.serviceClient.rpc('sync_stripe_subscription', {
      p_event_id: `manual_${action}_${sub.stripe_subscription_id}_${Date.now()}`,
      p_event_type: `manual.${action}`,
      p_user_id: sub.user_id,
      p_product_id: sub.product_id,
      p_plan_id: sub.plan_id,
      p_stripe_subscription_id: sub.stripe_subscription_id,
      p_stripe_customer_id: sub.stripe_customer_id,
      p_stripe_price_id: sub.stripe_price_id,
      p_billing_interval: sub.billing_interval,
      p_status: updated.status,
      p_cancel_at_period_end: Boolean(updated.cancel_at_period_end),
      p_current_period_start: updated.current_period_start ? new Date(updated.current_period_start * 1000).toISOString() : null,
      p_current_period_end: updated.current_period_end ? new Date(updated.current_period_end * 1000).toISOString() : null,
      p_canceled_at: updated.canceled_at ? new Date(updated.canceled_at * 1000).toISOString() : null,
      p_ended_at: updated.ended_at ? new Date(updated.ended_at * 1000).toISOString() : null
    });

    return jsonResponse({ ok: true, status: updated.status, cancelAtPeriodEnd: updated.cancel_at_period_end });
  } catch (err: unknown) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unable to update subscription.' }, 502);
  }
});
