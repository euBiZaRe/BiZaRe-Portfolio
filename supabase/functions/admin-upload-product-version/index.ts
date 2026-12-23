import { corsHeaders, requireAdminUser } from '../_shared/supabaseAuth.ts';

const ALLOWED_MIMES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'application/x-msdownload',
  'application/octet-stream'
]);
const MAX_BYTES = 500 * 1024 * 1024;

function sanitizeSegment(val: string) {
  return val.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_');
}

async function sha256Hex(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });

  const auth = await requireAdminUser(req);
  if ('error' in auth && auth.error) return auth.error;

  const form = await req.formData().catch(() => null);
  if (!form) {
    return new Response(JSON.stringify({ error: 'multipart/form-data required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const productId = String(form.get('productId') || '').trim();
  const version = String(form.get('version') || '').trim();
  const changelog = String(form.get('changelog') || '').trim();
  const published = String(form.get('published') ?? 'true') === 'true';
  const file = form.get('file');

  if (!productId || !version || !(file instanceof File)) {
    return new Response(JSON.stringify({ error: 'productId, version, and binary file are required.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return new Response(JSON.stringify({ error: 'File size must be between 1 byte and 500 MB.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const mime = file.type || 'application/octet-stream';
  if (!ALLOWED_MIMES.has(mime)) {
    return new Response(JSON.stringify({ error: `Unsupported binary MIME type: ${mime}` }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const { data: prod } = await auth.serviceClient.from('products').select('id').eq('id', productId).maybeSingle();
  if (!prod) {
    return new Response(JSON.stringify({ error: 'Target product not found.' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const safeVersion = sanitizeSegment(version);
  const safeName = sanitizeSegment(file.name || 'release.zip');
  const storagePath = `${productId}/${safeVersion}/${safeName}`;
  const buffer = await file.arrayBuffer();
  const sha256 = await sha256Hex(buffer);

  const { error: uploadErr } = await auth.serviceClient.storage
    .from('product-downloads')
    .upload(storagePath, buffer, { contentType: mime, upsert: true });

  if (uploadErr) {
    return new Response(JSON.stringify({ error: uploadErr.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  const { data: versionRow, error: dbErr } = await auth.serviceClient
    .from('product_versions')
    .upsert(
      {
        product_id: productId,
        version,
        changelog,
        storage_bucket: 'product-downloads',
        storage_path: storagePath,
        file_name: safeName,
        file_size_bytes: file.size,
        sha256,
        published,
        released_at: new Date().toISOString()
      },
      { onConflict: 'product_id,version' }
    )
    .select('*')
    .single();

  if (dbErr) {
    return new Response(JSON.stringify({ error: dbErr.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }

  await auth.serviceClient.from('admin_audit_logs').insert({
    admin_user_id: auth.user.id,
    action: 'upload_product_version',
    target_table: 'product_versions',
    target_id: versionRow.id,
    details: { product_id: productId, version, storage_path: storagePath, sha256 }
  });

  return new Response(JSON.stringify({ ok: true, version: versionRow }), {
    status: 201,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
});
