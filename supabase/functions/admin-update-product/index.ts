import { corsHeaders, requireAdminUser } from '../_shared/supabaseAuth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });

  const auth = await requireAdminUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const id = String(body?.id || '').trim();
  if (!id) {
    return new Response(JSON.stringify({ error: 'Product id is required.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const updates: Record<string, unknown> = {};
  if (body.title !== undefined) updates.title = String(body.title).trim();
  if (body.summary !== undefined) updates.summary = String(body.summary).trim();
  if (body.description !== undefined) updates.description = String(body.description).trim();
  if (body.categoryId !== undefined) updates.category_id = body.categoryId || null;
  if (body.published !== undefined) updates.published = Boolean(body.published);
  if (body.requiresLicence !== undefined) updates.requires_licence = Boolean(body.requiresLicence);
  if (body.previewImagePath !== undefined) updates.preview_image_path = body.previewImagePath || null;
  if (body.minSupportedVersion !== undefined) updates.min_supported_version = body.minSupportedVersion || null;
  if (['available', 'in_development', 'coming_soon'].includes(body.releaseStatus)) {
    updates.release_status = body.releaseStatus;
  }
  if (['free', 'one_time', 'subscription', 'bundle'].includes(body.billingModel)) {
    updates.billing_model = body.billingModel;
  }

  if (body.currency !== undefined && String(body.currency).toUpperCase() !== 'GBP') {
    return new Response(JSON.stringify({ error: 'Storefront only supports GBP.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  if (body.isFree !== undefined || body.pricePence !== undefined) {
    const { data: existing } = await auth.serviceClient.from('products').select('is_free, price_pence').eq('id', id).maybeSingle();
    if (!existing) {
      return new Response(JSON.stringify({ error: 'Product not found.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const nextFree = body.isFree !== undefined ? Boolean(body.isFree) : existing.is_free;
    const nextPrice = body.pricePence !== undefined ? Number(body.pricePence) : existing.price_pence;
    if (!Number.isInteger(nextPrice) || nextPrice < 0 || (nextFree && nextPrice !== 0) || (!nextFree && nextPrice <= 0)) {
      return new Response(JSON.stringify({ error: 'Invalid isFree / pricePence combination.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    updates.is_free = nextFree;
    updates.price_pence = nextPrice;
  }

  const { data: updated, error } = await auth.serviceClient
    .from('products')
    .update(updates)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (!updated) {
    return new Response(JSON.stringify({ error: 'Product not found.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  await auth.serviceClient.from('admin_audit_logs').insert({
    admin_user_id: auth.user.id,
    action: 'update_product',
    target_table: 'products',
    target_id: id,
    details: updates
  });

  return new Response(JSON.stringify({ ok: true, product: updated }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
});
