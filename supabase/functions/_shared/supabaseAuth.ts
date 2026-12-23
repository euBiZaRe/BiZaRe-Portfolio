import { createClient } from 'jsr:@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export function createServiceClient() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireAuthenticatedUser(req: Request) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { error: new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401, headers: corsHeaders }) };
  }

  const token = authHeader.replace('Bearer ', '').trim();
  const serviceClient = createServiceClient();
  const { data, error } = await serviceClient.auth.getUser(token);
  if (error || !data?.user) {
    return { error: new Response(JSON.stringify({ error: 'Invalid or expired session' }), { status: 401, headers: corsHeaders }) };
  }

  return { user: data.user, serviceClient };
}

export async function requireAdminUser(req: Request) {
  const authRes = await requireAuthenticatedUser(req);
  if ('error' in authRes && authRes.error) return authRes;

  const { user, serviceClient } = authRes;
  const appRole = user.app_metadata?.role;
  const { data: roleRow } = await serviceClient
    .from('user_roles')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle();

  if (appRole !== 'admin' && roleRow?.role !== 'admin') {
    return { error: new Response(JSON.stringify({ error: 'Administrator privileges required' }), { status: 403, headers: corsHeaders }) };
  }

  return { user, serviceClient };
}
