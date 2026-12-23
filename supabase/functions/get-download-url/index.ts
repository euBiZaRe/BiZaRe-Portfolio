import { corsHeaders, requireAuthenticatedUser } from '../_shared/supabaseAuth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const auth = await requireAuthenticatedUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const { productId, versionId } = await req.json().catch(() => ({}));
  if (!productId) {
    return new Response(JSON.stringify({ error: 'productId is required' }), { status: 400, headers: corsHeaders });
  }

  const { data: entitlement } = await auth.serviceClient
    .from('entitlements')
    .select('id, status')
    .eq('user_id', auth.user.id)
    .eq('product_id', productId)
    .eq('status', 'active')
    .maybeSingle();

  if (!entitlement) {
    return new Response(JSON.stringify({ error: 'Active entitlement required' }), { status: 403, headers: corsHeaders });
  }

  const versionQuery = auth.serviceClient
    .from('product_versions')
    .select('version, storage_bucket, storage_path, sha256')
    .eq('product_id', productId)
    .eq('published', true);

  const { data: versionRow } = versionId
    ? await versionQuery.eq('id', versionId).maybeSingle()
    : await versionQuery.order('released_at', { ascending: false }).limit(1).maybeSingle();

  if (!versionRow?.storage_path) {
    return new Response(JSON.stringify({ error: 'No published binary available' }), { status: 404, headers: corsHeaders });
  }

  const { data: signed, error: signErr } = await auth.serviceClient.storage
    .from(versionRow.storage_bucket)
    .createSignedUrl(versionRow.storage_path, 60);

  if (signErr || !signed?.signedUrl) {
    return new Response(JSON.stringify({ error: 'Unable to sign download URL' }), { status: 500, headers: corsHeaders });
  }

  // In local Docker Edge Runtime, SUPABASE_URL is http://kong:8000; rewrite to browser-reachable local API URL.
  const publicUrl = signed.signedUrl.startsWith('http://kong:8000')
    ? signed.signedUrl.replace('http://kong:8000', Deno.env.get('SUPABASE_PUBLIC_URL') ?? 'http://127.0.0.1:54321')
    : signed.signedUrl;

  return new Response(
    JSON.stringify({
      url: publicUrl,
      version: versionRow.version,
      sha256: versionRow.sha256,
      expiresInSeconds: 60
    }),
    { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  );
});
