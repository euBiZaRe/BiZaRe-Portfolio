import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Supabase config and environment templates exist without secrets', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'supabase/config.jsonc')));
  const envExample = read('.env.example');
  const envLocalExample = read('.env.local.example');
  assert.match(envExample, /VITE_SUPABASE_URL=/);
  assert.match(envExample, /VITE_SUPABASE_PUBLISHABLE_KEY=/);
  assert.doesNotMatch(envExample, /VITE_FIREBASE_/);
  assert.doesNotMatch(envExample, /SERVICE_ROLE|STRIPE_SECRET_KEY=/);
  assert.match(envLocalExample, /127\.0\.0\.1:54321/);
});

test('Initial PostgreSQL schema defines all 15 required tables and GBP integer minor units', () => {
  const sql = read('supabase/migrations/20261218000100_initial_schema.sql');
  const tables = [
    'profiles', 'user_roles',
    'product_categories', 'products', 'product_versions',
    'orders', 'order_items', 'entitlements', 'licences',
    'enquiries', 'support_tickets', 'support_messages',
    'site_content', 'admin_audit_logs',
    'stripe_events'
  ];
  for (const t of tables) {
    assert.match(sql, new RegExp(`CREATE TABLE public\\.${t}\\b`), `Missing table: ${t}`);
  }
  assert.match(sql, /price_pence integer NOT NULL DEFAULT 0/);
  assert.match(sql, /total_pence integer NOT NULL/);
  assert.match(sql, /unit_price_pence integer NOT NULL/);
  assert.match(sql, /currency text NOT NULL DEFAULT 'GBP' CHECK \(currency = 'GBP'\)/);
  assert.match(sql, /SET search_path = public, auth, pg_temp/);
  assert.doesNotMatch(sql, /user_metadata.*admin/i);
});

test('RLS migration enables Row Level Security on all 15 tables with default-deny', () => {
  const rls = read('supabase/migrations/20261218000200_rls_policies.sql');
  const tables = [
    'profiles', 'user_roles',
    'product_categories', 'products', 'product_versions',
    'orders', 'order_items', 'entitlements', 'licences',
    'enquiries', 'support_tickets', 'support_messages',
    'site_content', 'admin_audit_logs',
    'stripe_events'
  ];
  for (const t of tables) {
    assert.match(rls, new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`), `RLS not enabled on ${t}`);
  }
  // Ensure no client write policies exist on orders, entitlements, licences, user_roles, or stripe_events
  assert.doesNotMatch(rls, /ON public\.orders FOR (INSERT|UPDATE|DELETE)/);
  assert.doesNotMatch(rls, /ON public\.entitlements FOR (INSERT|UPDATE|DELETE)/);
  assert.doesNotMatch(rls, /ON public\.licences FOR (INSERT|UPDATE|DELETE)/);
  assert.doesNotMatch(rls, /ON public\.user_roles FOR (INSERT|UPDATE|DELETE)/);
  assert.doesNotMatch(rls, /ON public\.stripe_events FOR (SELECT|INSERT|UPDATE|DELETE)/);
});

test('Storage migration defines 4 buckets with private product-downloads and customer-files', () => {
  const storageSql = read('supabase/migrations/20261218000300_storage_buckets_and_policies.sql');
  assert.match(storageSql, /'product-downloads', 'product-downloads', false/);
  assert.match(storageSql, /'product-previews', 'product-previews', true/);
  assert.match(storageSql, /'site-assets', 'site-assets', true/);
  assert.match(storageSql, /'customer-files', 'customer-files', false/);
  assert.doesNotMatch(storageSql, /ON storage\.objects FOR SELECT[\s\S]*product-downloads/);
});

test('All 8 planned Edge Functions are scaffolded', () => {
  const fns = [
    'create-checkout-session',
    'stripe-webhook',
    'claim-free-product',
    'get-download-url',
    'admin-create-product',
    'admin-update-product',
    'admin-upload-product-version',
    'admin-manage-entitlements'
  ];
  for (const fn of fns) {
    assert.ok(fs.existsSync(path.join(ROOT, 'supabase/functions', fn, 'index.ts')), `Missing Edge Function: ${fn}`);
  }
});
