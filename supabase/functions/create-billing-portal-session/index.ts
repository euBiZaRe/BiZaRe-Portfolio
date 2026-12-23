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

  const { data: prof, error: profErr } = await auth.serviceClient
    .from('profiles')
    .select('stripe_customer_id')
    .eq('id', auth.user.id)
    .maybeSingle();

  if (profErr) return jsonResponse({ error: 'Unable to load billing profile.' }, 500);
  if (!prof?.stripe_customer_id) {
    return jsonResponse({ error: 'No Stripe billing profile is linked to your account yet.' }, 404);
  }

  let stripe;
  try {
    stripe = getStripeTestClient();
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status || 503;
    return jsonResponse({ error: err instanceof Error ? err.message : 'Stripe not configured.' }, status);
  }

  const body = await req.json().catch(() => ({}));
  const returnOrigin = typeof body?.returnOrigin === 'string' && /^https?:\/\//i.test(body.returnOrigin)
    ? new URL(body.returnOrigin).origin
    : (Deno.env.get('SITE_URL') || 'http://127.0.0.1:4173');

  try {
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: prof.stripe_customer_id,
      return_url: `${returnOrigin}/account`
    });
    return jsonResponse({ ok: true, url: portalSession.url });
  } catch (err: unknown) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to create Stripe Billing Portal session.' },
      502
    );
  }
});
