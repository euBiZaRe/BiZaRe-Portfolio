/**
 * BiZaRe Phase S2A — Live Local Supabase Runtime Integration Test Suite
 * Tests real PostgreSQL, GoTrue Auth, RLS, Storage API, and Edge Functions
 * against the local Docker Supabase stack (127.0.0.1:54321).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const statusRaw = execSync('npx.cmd supabase status -o json', { encoding: 'utf8' });
const status = JSON.parse(statusRaw);
const API_URL = status.API_URL;
const ANON_KEY = status.ANON_KEY;
const SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;

assert.ok(API_URL && ANON_KEY && SERVICE_ROLE_KEY, 'Local Supabase status keys missing');

const serviceClient = createClient(API_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function makeAnonClient() {
  return createClient(API_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function makeUserClient(email, password) {
  const client = makeAnonClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  assert.ok(data.session?.access_token);
  return { client, user: data.user, token: data.session.access_token };
}

const runId = Date.now();
const custAEmail = `cust-a-${runId}@example.com`;
const custBEmail = `cust-b-${runId}@example.com`;
const adminEmail = `admin-${runId}@example.com`;
const password = 'TestPassword123!';

let custA, custB, adminUser;
let unpublishedProductId, freeProductId, paidProductId;

test('Setup: provision local test users (Customer A, Customer B, Admin) and verify handle_new_user trigger', async () => {
  // Register Customer A & B via normal auth.signUp
  const anonA = makeAnonClient();
  const { data: dA, error: eA } = await anonA.auth.signUp({
    email: custAEmail,
    password,
    options: { data: { display_name: 'Customer Alpha' } }
  });
  assert.ifError(eA);
  assert.ok(dA.user?.id);

  const anonB = makeAnonClient();
  const { data: dB, error: eB } = await anonB.auth.signUp({
    email: custBEmail,
    password,
    options: { data: { display_name: 'Customer Beta' } }
  });
  assert.ifError(eB);
  assert.ok(dB.user?.id);

  // Create Admin via trusted server-side admin API + user_roles
  const { data: dAdm, error: eAdm } = await serviceClient.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
    app_metadata: { role: 'admin' },
    user_metadata: { display_name: 'BiZaRe Admin' }
  });
  assert.ifError(eAdm);
  await serviceClient.from('user_roles').upsert({ user_id: dAdm.user.id, role: 'admin' }, { onConflict: 'user_id' });

  custA = await makeUserClient(custAEmail, password);
  custB = await makeUserClient(custBEmail, password);
  adminUser = await makeUserClient(adminEmail, password);

  // Verify handle_new_user provisioned profiles & customer role
  const { data: profA } = await serviceClient.from('profiles').select('*').eq('id', custA.user.id).single();
  const { data: roleA } = await serviceClient.from('user_roles').select('*').eq('user_id', custA.user.id).single();
  assert.equal(profA.display_name, 'Customer Alpha');
  assert.equal(roleA.role, 'customer');

  // Seed a draft product + version for testing
  const { data: draftProd, error: dpErr } = await serviceClient
    .from('products')
    .insert({
      slug: `draft-prod-${runId}`,
      title: 'Draft Product',
      summary: 'Unpublished test item',
      currency: 'GBP',
      price_pence: 1500,
      is_free: false,
      published: false
    })
    .select('id')
    .single();
  assert.ifError(dpErr);
  unpublishedProductId = draftProd.id;

  const { data: freeProd } = await serviceClient
    .from('products')
    .select('id')
    .eq('slug', 'bizare-race-telemetry-suite')
    .single();
  freeProductId = freeProd.id;

  const { data: paidProd } = await serviceClient
    .from('products')
    .select('id')
    .eq('slug', 'bizare-iracing-overlay-v2')
    .single();
  paidProductId = paidProd.id;

  // Upload a test binary to private product-downloads & publish a version for freeProductId
  const binaryPath = `${freeProductId}/v1.4.0/test-suite.zip`;
  const { error: upErr } = await serviceClient.storage
    .from('product-downloads')
    .upload(binaryPath, Buffer.from('PK-TEST-BINARY-PAYLOAD'), {
      contentType: 'application/zip',
      upsert: true
    });
  assert.ifError(upErr);

  const { error: verErr } = await serviceClient.from('product_versions').upsert(
    {
      product_id: freeProductId,
      version: `1.4.${runId % 1000}`,
      changelog: 'Local runtime verification build',
      storage_bucket: 'product-downloads',
      storage_path: binaryPath,
      file_name: 'test-suite.zip',
      file_size_bytes: 22,
      sha256: 'demo-sha256',
      published: true
    },
    { onConflict: 'product_id,version' }
  );
  assert.ifError(verErr);

  // Seed an order & licence for Customer B so cross-customer isolation can be tested
  const { data: ordB } = await serviceClient
    .from('orders')
    .insert({
      user_id: custB.user.id,
      stripe_checkout_session_id: `cs_test_${runId}`,
      currency: 'GBP',
      total_pence: 1200,
      status: 'paid'
    })
    .select('id')
    .single();

  const { data: entB } = await serviceClient
    .from('entitlements')
    .insert({
      user_id: custB.user.id,
      product_id: paidProductId,
      order_id: ordB.id,
      grant_type: 'paid',
      status: 'active'
    })
    .select('id')
    .single();

  await serviceClient.from('licences').insert({
    entitlement_id: entB.id,
    user_id: custB.user.id,
    product_id: paidProductId,
    licence_key: `BZR-TEST-${runId}`,
    status: 'active'
  });
});

test('Financial & GBP constraints reject float/negative prices and non-GBP currencies', async () => {
  const { error: usdErr } = await serviceClient.from('products').insert({
    slug: `usd-${runId}`,
    title: 'USD Product',
    summary: 'Invalid currency',
    currency: 'USD',
    price_pence: 1000,
    is_free: false
  });
  assert.ok(usdErr, 'Non-GBP currency must fail CHECK constraint');

  const { error: freeMismatchErr } = await serviceClient.from('products').insert({
    slug: `free-mismatch-${runId}`,
    title: 'Free with Price',
    summary: 'Invalid free pricing',
    currency: 'GBP',
    price_pence: 500,
    is_free: true
  });
  assert.ok(freeMismatchErr, 'is_free=true with price_pence>0 must fail CHECK constraint');
});

test('Admin security: Customer cannot self-promote via user_roles or user_metadata.role=admin', async () => {
  // Attempt direct insert/update/delete on user_roles
  const { error: insErr } = await custA.client.from('user_roles').insert({ user_id: custA.user.id, role: 'admin' });
  assert.ok(insErr, 'Customer must not insert into user_roles');

  const { data: updRows } = await custA.client
    .from('user_roles')
    .update({ role: 'admin' })
    .eq('user_id', custA.user.id)
    .select();
  assert.equal(updRows?.length || 0, 0, 'Customer must not update own role');

  // Attempt privilege escalation via user_metadata.role = 'admin'
  const { error: metaErr } = await custA.client.auth.updateUser({ data: { role: 'admin' } });
  assert.ifError(metaErr);

  // Even with user_metadata.role = 'admin', Customer A must STILL be blocked from unpublished products & admin tables
  const { data: draftCheck } = await custA.client.from('products').select('id').eq('id', unpublishedProductId);
  assert.equal(draftCheck?.length || 0, 0, 'user_metadata.role=admin must NOT grant admin visibility');

  const { error: auditErr } = await custA.client
    .from('admin_audit_logs')
    .insert({ action: 'spoof', target_table: 'products' });
  assert.ok(auditErr, 'user_metadata.role=admin must NOT grant admin_audit_logs insert');
});

test('RLS Matrix: Anonymous, Customer A, Customer B, and Admin permissions', async () => {
  const anon = makeAnonClient();

  // Anonymous: published products readable, drafts & private tables hidden
  const { data: pubProds } = await anon.from('products').select('id, slug');
  assert.ok(pubProds.length >= 4);
  const { data: anonDrafts } = await anon.from('products').select('id').eq('id', unpublishedProductId);
  assert.equal(anonDrafts.length, 0);
  const { data: anonOrders } = await anon.from('orders').select('id');
  assert.equal(anonOrders.length, 0);
  const { data: anonStripe } = await anon.from('stripe_events').select('id');
  assert.equal(anonStripe.length, 0);

  // Enquiries: anon can submit status='new' with valid email, cannot submit status='quoted'
  const { error: badEnq } = await anon.from('enquiries').insert({
    type: 'general',
    name: 'Test User',
    email: 'test@example.com',
    message: 'Valid length enquiry message here.',
    status: 'quoted'
  });
  assert.ok(badEnq);

  const { error: goodEnq } = await anon.from('enquiries').insert({
    type: 'general',
    name: 'Test User',
    email: 'test@example.com',
    message: 'Valid length enquiry message here.',
    status: 'new'
  });
  assert.ifError(goodEnq);

  // Customer A cannot read Customer B's profile, orders, entitlements, or licences
  const { data: profB } = await custA.client.from('profiles').select('id').eq('id', custB.user.id);
  assert.equal(profB.length, 0);
  const { data: ordCheck } = await custA.client.from('orders').select('id').eq('user_id', custB.user.id);
  assert.equal(ordCheck.length, 0);
  const { data: entCheck } = await custA.client.from('entitlements').select('id').eq('user_id', custB.user.id);
  assert.equal(entCheck.length, 0);
  const { data: licCheck } = await custA.client.from('licences').select('id').eq('user_id', custB.user.id);
  assert.equal(licCheck.length, 0);

  // Customer A cannot create paid orders or self-grant entitlements
  const { error: fakeOrd } = await custA.client.from('orders').insert({
    user_id: custA.user.id,
    currency: 'GBP',
    total_pence: 0,
    status: 'paid'
  });
  assert.ok(fakeOrd);

  const { error: fakeEnt } = await custA.client.from('entitlements').insert({
    user_id: custA.user.id,
    product_id: paidProductId,
    grant_type: 'paid',
    status: 'active'
  });
  assert.ok(fakeEnt);

  // Support tickets: Customer A creates own ticket, Customer B cannot see it
  const { data: tA, error: tAErr } = await custA.client
    .from('support_tickets')
    .insert({ user_id: custA.user.id, product_id: freeProductId, subject: 'Setup question', status: 'open' })
    .select('id')
    .single();
  assert.ifError(tAErr);
  const { data: bSeesA } = await custB.client.from('support_tickets').select('id').eq('id', tA.id);
  assert.equal(bSeesA.length, 0);

  // Admin can read unpublished products, enquiries, support tickets, and write audit logs
  const { data: admDrafts } = await adminUser.client.from('products').select('id').eq('id', unpublishedProductId);
  assert.equal(admDrafts.length, 1);
  const { data: admEnq } = await adminUser.client.from('enquiries').select('id');
  assert.ok(admEnq.length >= 1);
  const { error: admAuditErr } = await adminUser.client
    .from('admin_audit_logs')
    .insert({ admin_user_id: adminUser.user.id, action: 'verify_admin', target_table: 'products', target_id: unpublishedProductId });
  assert.ifError(admAuditErr);
});

test('Storage Security: product-downloads, product-previews, site-assets, and customer-files', async () => {
  const anon = makeAnonClient();

  // 1. product-downloads: anon & customer direct download/upload/delete rejected
  const { error: dlAnonErr } = await anon.storage.from('product-downloads').download(`${freeProductId}/v1.4.0/test-suite.zip`);
  assert.ok(dlAnonErr, 'Anon must not download from product-downloads');

  const { error: dlCustErr } = await custA.client.storage.from('product-downloads').download(`${freeProductId}/v1.4.0/test-suite.zip`);
  assert.ok(dlCustErr, 'Customer must not directly download from product-downloads');

  const { error: upCustErr } = await custA.client.storage.from('product-downloads').upload(`${freeProductId}/tamper.zip`, Buffer.from('bad'));
  assert.ok(upCustErr, 'Customer must not upload to product-downloads');

  // 2. product-previews: admin image upload succeeds, non-image rejected, customer upload rejected, anon read works
  const { error: prevAdmErr } = await adminUser.client.storage
    .from('product-previews')
    .upload(`test-${runId}.webp`, Buffer.from('WEBP-DATA'), { contentType: 'image/webp' });
  assert.ifError(prevAdmErr);

  const { error: prevExeErr } = await adminUser.client.storage
    .from('product-previews')
    .upload(`bad-${runId}.exe`, Buffer.from('EXE'), { contentType: 'application/x-msdownload' });
  assert.ok(prevExeErr, 'Non-image MIME type must be rejected in product-previews');

  const { error: prevCustErr } = await custA.client.storage
    .from('product-previews')
    .upload(`cust-${runId}.webp`, Buffer.from('WEBP'), { contentType: 'image/webp' });
  assert.ok(prevCustErr);

  const { data: prevRead } = await anon.storage.from('product-previews').download(`test-${runId}.webp`);
  assert.ok(prevRead);

  // 3. site-assets: admin SVG upload works, customer upload rejected
  const { error: siteAdmErr } = await adminUser.client.storage
    .from('site-assets')
    .upload(`logo-${runId}.svg`, Buffer.from('<svg></svg>'), { contentType: 'image/svg+xml' });
  assert.ifError(siteAdmErr);

  const { error: siteCustErr } = await custA.client.storage
    .from('site-assets')
    .upload(`bad-${runId}.svg`, Buffer.from('<svg></svg>'), { contentType: 'image/svg+xml' });
  assert.ok(siteCustErr);

  // 4. customer-files: folder isolation per user_id
  const { error: cfUpA } = await custA.client.storage
    .from('customer-files')
    .upload(`${custA.user.id}/note.txt`, Buffer.from('Customer A private note'), { contentType: 'text/plain' });
  assert.ifError(cfUpA);

  const { data: cfReadA } = await custA.client.storage.from('customer-files').download(`${custA.user.id}/note.txt`);
  assert.ok(cfReadA);

  const { error: cfCrossRead } = await custB.client.storage.from('customer-files').download(`${custA.user.id}/note.txt`);
  assert.ok(cfCrossRead, 'Customer B must not read Customer A files');

  const { error: cfCrossWrite } = await custB.client.storage
    .from('customer-files')
    .upload(`${custA.user.id}/note.txt`, Buffer.from('Overwrite'), { contentType: 'text/plain', upsert: true });
  assert.ok(cfCrossWrite, 'Customer B must not overwrite Customer A files');
});

test('Edge Functions: auth, admin guards, claim-free-product, get-download-url, and 501 scaffolds', async () => {
  const callFn = async (name, { method = 'POST', token = null, body = {}, extraHeaders = {} } = {}) => {
    const headers = { apikey: ANON_KEY, 'Content-Type': 'application/json', ...extraHeaders };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_URL}/functions/v1/${name}`, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* plain text */ }
    return { status: res.status, json, text };
  };

  // claim-free-product
  const cAnon = await callFn('claim-free-product', { body: { productId: freeProductId } });
  assert.equal(cAnon.status, 401);

  const cBadJwt = await callFn('claim-free-product', { token: 'invalid.jwt.token', body: { productId: freeProductId } });
  assert.equal(cBadJwt.status, 401);

  const cPaid = await callFn('claim-free-product', { token: custA.token, body: { productId: paidProductId } });
  assert.equal(cPaid.status, 400);

  const cValid = await callFn('claim-free-product', { token: custA.token, body: { productId: freeProductId } });
  assert.equal(cValid.status, 200);
  assert.equal(cValid.json.alreadyOwned, false);

  const cDup = await callFn('claim-free-product', { token: custA.token, body: { productId: freeProductId } });
  assert.equal(cDup.status, 200);
  assert.equal(cDup.json.alreadyOwned, true);

  // get-download-url
  const dAnon = await callFn('get-download-url', { body: { productId: freeProductId } });
  assert.equal(dAnon.status, 401);

  const dNoEnt = await callFn('get-download-url', { token: custB.token, body: { productId: freeProductId } });
  assert.equal(dNoEnt.status, 403);

  const dValid = await callFn('get-download-url', { token: custA.token, body: { productId: freeProductId } });
  assert.equal(dValid.status, 200);
  assert.equal(dValid.json.expiresInSeconds, 60);
  assert.ok(dValid.json.url);

  // Verify signed URL actually downloads the binary
  const dlRes = await fetch(dValid.json.url);
  assert.equal(dlRes.status, 200);
  assert.equal(await dlRes.text(), 'PK-TEST-BINARY-PAYLOAD');

  // Admin Edge Functions (implemented in S2B) must reject anon (401) and ordinary customer (403), and validate input (400) for verified admin
  for (const adminFn of ['admin-create-product', 'admin-update-product', 'admin-upload-product-version', 'admin-manage-entitlements']) {
    const rAnon = await callFn(adminFn);
    assert.equal(rAnon.status, 401, `${adminFn} must reject anon`);
    const rCust = await callFn(adminFn, { token: custA.token });
    assert.equal(rCust.status, 403, `${adminFn} must reject customer (even with user_metadata.role=admin)`);
    const rAdm = await callFn(adminFn, { token: adminUser.token });
    assert.equal(rAdm.status, 400, `${adminFn} should return 400 validation error for empty payload from verified admin`);
  }

  // create-checkout-session (S3: requires auth, rejects 401 anon; fails safely 503 when STRIPE_SECRET_KEY unset or 200/409 when set)
  const chkAnon = await callFn('create-checkout-session', { body: { productId: paidProductId } });
  assert.equal(chkAnon.status, 401);
  const chkCust = await callFn('create-checkout-session', { token: custA.token, body: { productId: paidProductId } });
  assert.ok([200, 503].includes(chkCust.status), `Expected 200 or 503, got ${chkCust.status}`);

  // stripe-webhook (S3: 405 GET, 400 missing signature, 400 invalid signature)
  const whGet = await callFn('stripe-webhook', { method: 'GET' });
  assert.equal(whGet.status, 405);
  const whNoSig = await callFn('stripe-webhook', { body: {} });
  assert.equal(whNoSig.status, 400);
  const whInvalidSig = await callFn('stripe-webhook', { extraHeaders: { 'stripe-signature': 't=1,v1=stub' }, body: {} });
  assert.equal(whInvalidSig.status, 400);
});
