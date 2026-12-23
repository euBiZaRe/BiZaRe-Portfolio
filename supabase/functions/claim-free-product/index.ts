import { corsHeaders, requireAuthenticatedUser } from '../_shared/supabaseAuth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const auth = await requireAuthenticatedUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const { productId } = await req.json().catch(() => ({}));
  if (!productId) {
    return new Response(JSON.stringify({ error: 'productId is required' }), { status: 400, headers: corsHeaders });
  }

  const { data: product, error: prodErr } = await auth.serviceClient
    .from('products')
    .select('id, published, is_free, price_pence')
    .eq('id', productId)
    .maybeSingle();

  if (prodErr || !product || !product.published || !product.is_free || product.price_pence !== 0) {
    return new Response(JSON.stringify({ error: 'Product is not eligible for free claim' }), { status: 400, headers: corsHeaders });
  }

  const { data: existing } = await auth.serviceClient
    .from('entitlements')
    .select('id, status')
    .eq('user_id', auth.user.id)
    .eq('product_id', product.id)
    .maybeSingle();

  if (existing?.status === 'active') {
    return new Response(JSON.stringify({ ok: true, alreadyOwned: true, entitlementId: existing.id }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const { data: created, error: insErr } = await auth.serviceClient
    .from('entitlements')
    .insert({ user_id: auth.user.id, product_id: product.id, grant_type: 'free', status: 'active' })
    .select('id')
    .single();

  if (insErr) {
    return new Response(JSON.stringify({ error: insErr.message }), { status: 500, headers: corsHeaders });
  }

  return new Response(JSON.stringify({ ok: true, alreadyOwned: false, entitlementId: created.id }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
});
