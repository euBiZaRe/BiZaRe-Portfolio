import { corsHeaders, requireAdminUser } from '../_shared/supabaseAuth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });

  const auth = await requireAdminUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  if (!body) {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const title = String(body.title || '').trim();
  const slug = String(body.slug || '').trim().toLowerCase();
  const summary = String(body.summary || '').trim();
  const description = String(body.description || '').trim();
  const isFree = Boolean(body.isFree);
  const pricePence = Number(body.pricePence ?? 0);
  const currency = String(body.currency || 'GBP').toUpperCase();
  const published = Boolean(body.published);
  const requiresLicence = Boolean(body.requiresLicence);
  const releaseStatus = ['available', 'in_development', 'coming_soon'].includes(body.releaseStatus)
    ? body.releaseStatus
    : 'available';
  const billingModel = ['free', 'one_time', 'subscription', 'bundle'].includes(body.billingModel)
    ? body.billingModel
    : isFree
      ? 'free'
      : 'one_time';

  if (title.length < 2 || !/^[a-z0-9-]+$/.test(slug) || summary.length < 5) {
    return new Response(
      JSON.stringify({ error: 'title (>=2 chars), kebab-case slug, and summary (>=5 chars) are required.' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
  if (currency !== 'GBP') {
    return new Response(JSON.stringify({ error: 'Storefront only supports GBP.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (!Number.isInteger(pricePence) || pricePence < 0 || (isFree && pricePence !== 0) || (!isFree && pricePence <= 0)) {
    return new Response(
      JSON.stringify({ error: 'Free products must have pricePence=0; paid products must have integer pricePence > 0.' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const { data: created, error } = await auth.serviceClient
    .from('products')
    .insert({
      category_id: body.categoryId || null,
      slug,
      title,
      summary,
      description,
      currency: 'GBP',
      price_pence: pricePence,
      is_free: isFree,
      requires_licence: requiresLicence,
      published,
      release_status: releaseStatus,
      billing_model: billingModel,
      preview_image_path: body.previewImagePath || null,
      min_supported_version: body.minSupportedVersion || null
    })
    .select('*')
    .single();

  if (error) {
    const status = error.code === '23505' ? 409 : 400;
    return new Response(JSON.stringify({ error: error.message }), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  await auth.serviceClient.from('admin_audit_logs').insert({
    admin_user_id: auth.user.id,
    action: 'create_product',
    target_table: 'products',
    target_id: created.id,
    details: { slug: created.slug, title: created.title, price_pence: created.price_pence, published: created.published }
  });

  return new Response(JSON.stringify({ ok: true, product: created }), {
    status: 201,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
});
