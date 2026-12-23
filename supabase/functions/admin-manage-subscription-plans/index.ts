import { corsHeaders, requireAdminUser } from '../_shared/supabaseAuth.ts';

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method Not Allowed' }, 405);

  const auth = await requireAdminUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400);
  }

  const action = String(body.action || 'create').trim();
  if (!['create', 'update'].includes(action)) {
    return jsonResponse({ error: 'action must be create or update.' }, 400);
  }

  if (action === 'create') {
    const productId = String(body.productId || '').trim();
    const slug = String(body.slug || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const tierLabel = String(body.tierLabel || 'Standard').trim();
    const billingInterval = String(body.billingInterval || 'month').trim();
    const pricePence = Number(body.pricePence ?? 0);
    const trialDays = Number(body.trialDays ?? 0);
    const stripePriceId = body.stripePriceId ? String(body.stripePriceId).trim() : null;

    if (!productId || !/^[a-z0-9-]+$/.test(slug) || name.length < 2) {
      return jsonResponse({ error: 'productId, kebab-case slug, and name are required.' }, 400);
    }
    if (!['month', 'year'].includes(billingInterval)) {
      return jsonResponse({ error: 'billingInterval must be month or year.' }, 400);
    }
    if (!Number.isInteger(pricePence) || pricePence <= 0) {
      return jsonResponse({ error: 'pricePence must be a positive integer.' }, 400);
    }
    if (!Number.isInteger(trialDays) || trialDays < 0) {
      return jsonResponse({ error: 'trialDays must be a non-negative integer.' }, 400);
    }

    const { data: plan, error } = await auth.serviceClient
      .from('subscription_plans')
      .insert({
        product_id: productId,
        slug,
        name,
        tier_label: tierLabel,
        billing_interval: billingInterval,
        currency: 'GBP',
        price_pence: pricePence,
        stripe_price_id: stripePriceId,
        trial_days: trialDays,
        active: body.active !== false
      })
      .select('*')
      .single();

    if (error) return jsonResponse({ error: error.message }, error.code === '23505' ? 409 : 400);

    await auth.serviceClient.from('admin_audit_logs').insert({
      admin_user_id: auth.user.id,
      action: 'create_subscription_plan',
      target_table: 'subscription_plans',
      target_id: plan.id,
      details: { product_id: productId, slug, billing_interval: billingInterval, price_pence: pricePence, stripe_price_id: stripePriceId }
    });

    return jsonResponse({ ok: true, plan }, 201);
  }

  // update
  const id = String(body.id || '').trim();
  if (!id) return jsonResponse({ error: 'Plan id is required.' }, 400);

  const patch: Record<string, unknown> = {};
  if (typeof body.name === 'string') patch.name = body.name.trim();
  if (typeof body.active === 'boolean') patch.active = body.active;
  if (body.stripePriceId !== undefined) patch.stripe_price_id = body.stripePriceId ? String(body.stripePriceId).trim() : null;
  if (body.pricePence !== undefined) {
    const pp = Number(body.pricePence);
    if (!Number.isInteger(pp) || pp <= 0) return jsonResponse({ error: 'pricePence must be a positive integer.' }, 400);
    patch.price_pence = pp;
  }

  const { data: updated, error: updErr } = await auth.serviceClient
    .from('subscription_plans')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (updErr) return jsonResponse({ error: updErr.message }, 400);

  await auth.serviceClient.from('admin_audit_logs').insert({
    admin_user_id: auth.user.id,
    action: 'update_subscription_plan',
    target_table: 'subscription_plans',
    target_id: id,
    details: patch
  });

  return jsonResponse({ ok: true, plan: updated }, 200);
});
