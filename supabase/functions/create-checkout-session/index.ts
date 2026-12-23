import { corsHeaders, requireAuthenticatedUser } from '../_shared/supabaseAuth.ts';
import { getStripeTestClient } from '../_shared/stripeClient.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function resolveSafeRedirectBase(req: Request, rawOrigin?: string): string {
  const candidate = (rawOrigin || req.headers.get('origin') || Deno.env.get('SITE_URL') || 'http://127.0.0.1:4173').trim();
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // fallback below
  }
  return 'http://127.0.0.1:4173';
}

async function ensureStripeCustomerId(
  stripe: ReturnType<typeof getStripeTestClient>,
  serviceClient: any,
  user: { id: string; email?: string }
): Promise<string> {
  const { data: prof } = await serviceClient
    .from('profiles')
    .select('stripe_customer_id, display_name')
    .eq('id', user.id)
    .maybeSingle();

  if (prof?.stripe_customer_id) {
    return prof.stripe_customer_id;
  }

  const customer = await stripe.customers.create({
    email: user.email || undefined,
    name: prof?.display_name || undefined,
    metadata: { user_id: user.id }
  });

  await serviceClient
    .from('profiles')
    .update({ stripe_customer_id: customer.id })
    .eq('id', user.id);

  return customer.id;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method Not Allowed' }, 405);

  const auth = await requireAuthenticatedUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
  const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
  const planId = typeof body.planId === 'string' ? body.planId.trim() : '';

  if (!productId && !slug) {
    return jsonResponse({ error: 'productId or slug is required.' }, 400);
  }
  if (productId && !UUID_RE.test(productId)) {
    return jsonResponse({ error: 'Invalid productId format.' }, 400);
  }
  if (slug && !SLUG_RE.test(slug)) {
    return jsonResponse({ error: 'Invalid product slug format.' }, 400);
  }
  if (planId && !UUID_RE.test(planId)) {
    return jsonResponse({ error: 'Invalid planId format.' }, 400);
  }

  // Always retrieve authoritative product record from PostgreSQL; ignore client price/currency/title.
  let query = auth.serviceClient
    .from('products')
    .select('id, slug, title, summary, currency, price_pence, is_free, published, release_status, billing_model')
    .eq('published', true);

  query = productId ? query.eq('id', productId) : query.eq('slug', slug);
  const { data: product, error: prodErr } = await query.maybeSingle();

  if (prodErr) return jsonResponse({ error: 'Failed to load product.' }, 500);
  if (!product) return jsonResponse({ error: 'Product not found or not published.' }, 404);
  if (product.release_status === 'coming_soon') {
    return jsonResponse({ error: 'This product is coming soon and not yet available for purchase.' }, 400);
  }
  if (product.is_free) {
    return jsonResponse({ error: 'Free products cannot use paid checkout. Use claim-free-product instead.' }, 400);
  }

  let stripe;
  try {
    stripe = getStripeTestClient();
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status || 503;
    const message = err instanceof Error ? err.message : 'Stripe is not configured.';
    return jsonResponse({ error: message }, status);
  }

  const baseUrl = resolveSafeRedirectBase(req, typeof body.returnOrigin === 'string' ? body.returnOrigin : undefined);

  // --- SUBSCRIPTION CHECKOUT MODE ---
  if (planId) {
    const { data: plan, error: planErr } = await auth.serviceClient
      .from('subscription_plans')
      .select('id, product_id, name, billing_interval, currency, price_pence, stripe_price_id, trial_days, active')
      .eq('id', planId)
      .eq('product_id', product.id)
      .eq('active', true)
      .maybeSingle();

    if (planErr) return jsonResponse({ error: 'Failed to load subscription plan.' }, 500);
    if (!plan) return jsonResponse({ error: 'Subscription plan not found or inactive.' }, 404);
    if (String(plan.currency).toUpperCase() !== 'GBP' || !Number.isInteger(plan.price_pence) || plan.price_pence <= 0) {
      return jsonResponse({ error: 'Invalid GBP subscription plan pricing.' }, 400);
    }

    const { data: activeSub } = await auth.serviceClient
      .from('subscriptions')
      .select('id, status')
      .eq('user_id', auth.user.id)
      .eq('product_id', product.id)
      .in('status', ['active', 'trialing', 'past_due'])
      .maybeSingle();

    if (activeSub) {
      return jsonResponse({ error: 'You already have an active subscription for this product.' }, 409);
    }

    try {
      const customerId = await ensureStripeCustomerId(stripe, auth.serviceClient, auth.user);
      const lineItem = plan.stripe_price_id
        ? { price: plan.stripe_price_id, quantity: 1 }
        : {
            quantity: 1,
            price_data: {
              currency: 'gbp',
              unit_amount: plan.price_pence,
              recurring: { interval: plan.billing_interval as 'month' | 'year' },
              product_data: {
                name: `${product.title} — ${plan.name}`,
                description: product.summary || undefined
              }
            }
          };

      const clientIdem = typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim().slice(0, 64)
        : `${Math.floor(Date.now() / 60000)}`;

      const session = await stripe.checkout.sessions.create(
        {
          mode: 'subscription',
          customer: customerId,
          line_items: [lineItem],
          metadata: {
            mode: 'subscription',
            user_id: auth.user.id,
            product_id: product.id,
            plan_id: plan.id
          },
          subscription_data: {
            metadata: {
              user_id: auth.user.id,
              product_id: product.id,
              plan_id: plan.id
            },
            ...(plan.trial_days > 0 ? { trial_period_days: plan.trial_days } : {})
          },
          success_url: `${baseUrl}/store/checkout/success?session_id={CHECKOUT_SESSION_ID}&mode=subscription`,
          cancel_url: `${baseUrl}/store/checkout/cancel?product=${encodeURIComponent(product.slug)}&mode=subscription`
        },
        {
          idempotencyKey: `bzr_sub_${auth.user.id}_${plan.id}_${clientIdem}`
        }
      );

      return jsonResponse({
        ok: true,
        mode: 'subscription',
        url: session.url,
        sessionId: session.id
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Stripe subscription checkout creation failed.';
      return jsonResponse({ error: message }, 502);
    }
  }

  // --- ONE-TIME PAYMENT CHECKOUT MODE ---
  if (String(product.currency).toUpperCase() !== 'GBP') {
    return jsonResponse({ error: 'Only GBP storefront products are supported.' }, 400);
  }
  if (!Number.isInteger(product.price_pence) || product.price_pence <= 0) {
    return jsonResponse({ error: 'Product has an invalid price_pence configuration.' }, 400);
  }

  const { data: existingEnt } = await auth.serviceClient
    .from('entitlements')
    .select('id, status')
    .eq('user_id', auth.user.id)
    .eq('product_id', product.id)
    .eq('status', 'active')
    .maybeSingle();

  if (existingEnt) {
    return jsonResponse({ error: 'You already own this product.' }, 409);
  }

  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: recentPending } = await auth.serviceClient
    .from('orders')
    .select('id, stripe_checkout_session_id, total_pence, items:order_items!inner(product_id)')
    .eq('user_id', auth.user.id)
    .eq('status', 'pending')
    .eq('order_items.product_id', product.id)
    .gte('created_at', tenMinutesAgo)
    .not('stripe_checkout_session_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1);

  if (recentPending && recentPending.length > 0 && recentPending[0].stripe_checkout_session_id) {
    try {
      const existingSession = await stripe.checkout.sessions.retrieve(recentPending[0].stripe_checkout_session_id);
      if (existingSession.status === 'open' && existingSession.url) {
        return jsonResponse({
          ok: true,
          mode: 'payment',
          reused: true,
          url: existingSession.url,
          sessionId: existingSession.id,
          orderId: recentPending[0].id
        });
      }
    } catch {
      // Fall through to create a fresh order + session
    }
  }

  const { data: order, error: ordErr } = await auth.serviceClient
    .from('orders')
    .insert({
      user_id: auth.user.id,
      currency: 'GBP',
      total_pence: product.price_pence,
      status: 'pending'
    })
    .select('id')
    .single();

  if (ordErr || !order) {
    return jsonResponse({ error: 'Unable to create pending order.' }, 500);
  }

  const { error: itemErr } = await auth.serviceClient.from('order_items').insert({
    order_id: order.id,
    product_id: product.id,
    quantity: 1,
    unit_price_pence: product.price_pence,
    currency: 'GBP'
  });

  if (itemErr) {
    await auth.serviceClient
      .from('orders')
      .update({ status: 'failed', failure_reason: 'order_item_insert_failed' })
      .eq('id', order.id);
    return jsonResponse({ error: 'Unable to record order item.' }, 500);
  }

  const successUrl = `${baseUrl}/store/checkout/success?session_id={CHECKOUT_SESSION_ID}&order_id=${order.id}`;
  const cancelUrl = `${baseUrl}/store/checkout/cancel?order_id=${order.id}&product=${encodeURIComponent(product.slug)}`;
  const clientIdem = typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
    ? body.idempotencyKey.trim().slice(0, 64)
    : order.id;

  try {
    const customerId = await ensureStripeCustomerId(stripe, auth.serviceClient, auth.user);
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        customer: customerId,
        client_reference_id: order.id,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'gbp',
              unit_amount: product.price_pence,
              product_data: {
                name: product.title,
                description: product.summary || undefined
              }
            }
          }
        ],
        metadata: {
          mode: 'payment',
          order_id: order.id,
          user_id: auth.user.id,
          product_id: product.id,
          product_slug: product.slug
        },
        payment_intent_data: {
          metadata: {
            order_id: order.id,
            user_id: auth.user.id,
            product_id: product.id
          }
        },
        success_url: successUrl,
        cancel_url: cancelUrl
      },
      {
        idempotencyKey: `bzr_chk_${auth.user.id}_${product.id}_${clientIdem}`
      }
    );

    await auth.serviceClient
      .from('orders')
      .update({
        stripe_checkout_session_id: session.id,
        stripe_payment_status: session.payment_status || 'unpaid'
      })
      .eq('id', order.id);

    return jsonResponse({
      ok: true,
      mode: 'payment',
      reused: false,
      url: session.url,
      sessionId: session.id,
      orderId: order.id
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Stripe Checkout Session creation failed.';
    await auth.serviceClient
      .from('orders')
      .update({
        status: 'failed',
        failure_reason: 'stripe_session_creation_failed'
      })
      .eq('id', order.id);

    return jsonResponse({ error: message, orderId: order.id }, 502);
  }
});
