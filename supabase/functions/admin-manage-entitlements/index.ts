import { corsHeaders, requireAdminUser } from '../_shared/supabaseAuth.ts';

function generateLicenceKey(productId: string) {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const prefix = productId.slice(0, 4).toUpperCase().replace(/[^A-Z0-9]/g, 'B');
  return `BZR-${prefix}-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });

  const auth = await requireAdminUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const action = String(body?.action || '').trim();
  const productId = String(body?.productId || '').trim();
  let userId = String(body?.userId || '').trim();
  const userEmail = String(body?.userEmail || '').trim().toLowerCase();

  if (!['grant', 'revoke'].includes(action) || !productId || (!userId && !userEmail)) {
    return new Response(
      JSON.stringify({ error: 'action (grant|revoke), productId, and userId or userEmail are required.' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  if (!userId && userEmail) {
    const { data: prof } = await auth.serviceClient
      .from('profiles')
      .select('id')
      .ilike('email', userEmail)
      .maybeSingle();
    if (!prof) {
      return new Response(JSON.stringify({ error: 'Customer profile not found for email.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    userId = prof.id;
  }

  const { data: product } = await auth.serviceClient
    .from('products')
    .select('id, requires_licence')
    .eq('id', productId)
    .maybeSingle();

  if (!product) {
    return new Response(JSON.stringify({ error: 'Product not found.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  if (action === 'grant') {
    const { data: entitlement, error: entErr } = await auth.serviceClient
      .from('entitlements')
      .upsert(
        {
          user_id: userId,
          product_id: productId,
          grant_type: 'admin_grant',
          status: 'active',
          granted_at: new Date().toISOString(),
          revoked_at: null
        },
        { onConflict: 'user_id,product_id' }
      )
      .select('*')
      .single();

    if (entErr) {
      return new Response(JSON.stringify({ error: entErr.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    let licenceKey = null;
    if (product.requires_licence) {
      const { data: licRow } = await auth.serviceClient
        .from('licences')
        .upsert(
          {
            entitlement_id: entitlement.id,
            user_id: userId,
            product_id: productId,
            licence_key: generateLicenceKey(productId),
            status: 'active',
            revoked_at: null
          },
          { onConflict: 'entitlement_id', ignoreDuplicates: false }
        )
        .select('licence_key')
        .single();
      licenceKey = licRow?.licence_key || null;
    }

    await auth.serviceClient.from('admin_audit_logs').insert({
      admin_user_id: auth.user.id,
      action: 'grant_entitlement',
      target_table: 'entitlements',
      target_id: entitlement.id,
      details: { user_id: userId, product_id: productId }
    });

    return new Response(JSON.stringify({ ok: true, entitlement, licenceKey }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // Revoke
  const { data: revoked, error: revErr } = await auth.serviceClient
    .from('entitlements')
    .update({ status: 'revoked', revoked_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('product_id', productId)
    .select('*')
    .maybeSingle();

  if (revErr) {
    return new Response(JSON.stringify({ error: revErr.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (!revoked) {
    return new Response(JSON.stringify({ error: 'Entitlement not found.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  await auth.serviceClient
    .from('licences')
    .update({ status: 'revoked', revoked_at: new Date().toISOString() })
    .eq('entitlement_id', revoked.id);

  await auth.serviceClient.from('admin_audit_logs').insert({
    admin_user_id: auth.user.id,
    action: 'revoke_entitlement',
    target_table: 'entitlements',
    target_id: revoked.id,
    details: { user_id: userId, product_id: productId }
  });

  return new Response(JSON.stringify({ ok: true, entitlement: revoked }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
});
