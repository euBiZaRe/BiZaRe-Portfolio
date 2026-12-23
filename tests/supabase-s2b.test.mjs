/**
 * BiZaRe Phase S2B — Storefront, Customer Library, Admin Edge Functions,
 * Support Tickets & Enquiries Integration Test Suite
 * Runs against the live local Docker Supabase stack (127.0.0.1:54321).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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

async function callEdge(fnName, token, body, isFormData = false) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isFormData) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_URL}/functions/v1/${fnName}`, {
    method: 'POST',
    headers,
    body: isFormData ? body : JSON.stringify(body)
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

const runId = Date.now();
const custAEmail = `s2b-cust-a-${runId}@example.com`;
const custBEmail = `s2b-cust-b-${runId}@example.com`;
const adminEmail = `s2b-admin-${runId}@example.com`;
const password = 'TestPassword123!';

let custA, custB, adminUser;
let categoryId;
let createdProductId;
let createdProductSlug = `s2b-telemetry-pack-${runId}`;
let createdVersionId;
let createdTicketId;
let createdEnquiryId;

test('S2B Setup: provision Customer A, Customer B, and Admin user', async () => {
  const { error: eA } = await makeAnonClient().auth.signUp({
    email: custAEmail,
    password,
    options: { data: { display_name: 'S2B Customer A' } }
  });
  assert.ifError(eA);

  const { error: eB } = await makeAnonClient().auth.signUp({
    email: custBEmail,
    password,
    options: { data: { display_name: 'S2B Customer B' } }
  });
  assert.ifError(eB);

  const { data: admCreated, error: eAdm } = await serviceClient.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
    user_metadata: { display_name: 'S2B Admin' }
  });
  assert.ifError(eAdm);

  const { error: roleErr } = await serviceClient
    .from('user_roles')
    .update({ role: 'admin' })
    .eq('user_id', admCreated.user.id);
  assert.ifError(roleErr);

  custA = await makeUserClient(custAEmail, password);
  custB = await makeUserClient(custBEmail, password);
  adminUser = await makeUserClient(adminEmail, password);

  const { data: cats, error: catErr } = await serviceClient
    .from('product_categories')
    .select('id, slug')
    .limit(1);
  assert.ifError(catErr);
  assert.ok(cats.length >= 1, 'Expected seeded product_categories');
  categoryId = cats[0].id;
});

test('S2B Admin Authz: anonymous and ordinary customers are rejected by all 4 Admin Edge Functions', async () => {
  const payload = {
    title: 'Unauthorized Product',
    slug: `unauth-prod-${runId}`,
    categoryId,
    summary: 'Should be blocked',
    isFree: true,
    pricePence: 0
  };

  for (const fn of ['admin-create-product', 'admin-update-product', 'admin-manage-entitlements']) {
    const anonRes = await callEdge(fn, null, payload);
    assert.equal(anonRes.status, 401, `${fn} must reject unauthenticated caller with 401`);

    const custRes = await callEdge(fn, custA.token, payload);
    assert.equal(custRes.status, 403, `${fn} must reject non-admin customer with 403`);
  }

  const fd = new FormData();
  fd.append('productId', '00000000-0000-0000-0000-000000000000');
  fd.append('version', 'v1.0.0');
  fd.append('file', new Blob(['dummy'], { type: 'application/zip' }), 'dummy.zip');

  const uploadAnon = await callEdge('admin-upload-product-version', null, fd, true);
  assert.equal(uploadAnon.status, 401);

  const uploadCust = await callEdge('admin-upload-product-version', custA.token, fd, true);
  assert.equal(uploadCust.status, 403);
});

test('S2B Admin Product Lifecycle: create unpublished product, validate GBP/inputs, and publish via Edge Functions', async () => {
  // Reject non-GBP currency
  const badCurrency = await callEdge('admin-create-product', adminUser.token, {
    title: 'Bad Currency',
    slug: `bad-curr-${runId}`,
    categoryId,
    summary: 'Should reject USD',
    currency: 'USD',
    isFree: false,
    pricePence: 500
  });
  assert.equal(badCurrency.status, 400);

  // Create valid free product (initially unpublished)
  const createRes = await callEdge('admin-create-product', adminUser.token, {
    title: 'S2B Telemetry Pack',
    slug: createdProductSlug,
    categoryId,
    summary: 'Verified S2B test telemetry pack.',
    description: 'End-to-end verified free release package.',
    isFree: true,
    pricePence: 0,
    requiresLicence: true,
    published: false
  });
  assert.equal(createRes.status, 201, `Create failed: ${JSON.stringify(createRes.json)}`);
  assert.ok(createRes.json.product?.id);
  createdProductId = createRes.json.product.id;

  // Anonymous storefront cannot see unpublished product
  const { data: anonBefore } = await makeAnonClient()
    .from('products')
    .select('id')
    .eq('id', createdProductId);
  assert.equal(anonBefore.length, 0);

  // Publish product via admin-update-product
  const pubRes = await callEdge('admin-update-product', adminUser.token, {
    id: createdProductId,
    published: true
  });
  assert.equal(pubRes.status, 200, `Publish failed: ${JSON.stringify(pubRes.json)}`);
  assert.equal(pubRes.json.product.published, true);

  // Anonymous storefront now sees published product
  const { data: anonAfter, error: anonErr } = await makeAnonClient()
    .from('products')
    .select('id, slug, currency, price_pence')
    .eq('id', createdProductId);
  assert.ifError(anonErr);
  assert.equal(anonAfter.length, 1);
  assert.equal(anonAfter[0].currency, 'GBP');
});

test('S2B Admin Version Upload: upload real archive to private Storage, compute SHA-256, and reject invalid MIME', async () => {
  // Reject disallowed MIME type (e.g. text/html)
  const badFd = new FormData();
  badFd.append('productId', createdProductId);
  badFd.append('version', 'v0.0.1');
  badFd.append('file', new Blob(['<html></html>'], { type: 'text/html' }), 'bad.html');
  const badRes = await callEdge('admin-upload-product-version', adminUser.token, badFd, true);
  assert.equal(badRes.status, 400);

  // Upload valid .zip archive
  const archiveBytes = Buffer.from(`PK-S2B-ARCHIVE-${runId}`);
  const expectedSha = crypto.createHash('sha256').update(archiveBytes).digest('hex');

  const fd = new FormData();
  fd.append('productId', createdProductId);
  fd.append('version', 'v1.0.0');
  fd.append('changelog', 'Initial S2B verified release');
  fd.append('published', 'true');
  fd.append('file', new Blob([archiveBytes], { type: 'application/zip' }), `s2b-pack-${runId}.zip`);

  const uploadRes = await callEdge('admin-upload-product-version', adminUser.token, fd, true);
  assert.equal(uploadRes.status, 201, `Upload failed: ${JSON.stringify(uploadRes.json)}`);
  assert.equal(uploadRes.json.version.sha256, expectedSha);
  assert.equal(uploadRes.json.version.storage_bucket, 'product-downloads');
  createdVersionId = uploadRes.json.version.id;
});

test('S2B Customer Claim & Signed Download: claim-free-product -> get-download-url -> download actual binary', async () => {
  // Customer B without entitlement cannot get download URL
  const unentitledDl = await callEdge('get-download-url', custB.token, {
    productId: createdProductId,
    versionId: createdVersionId
  });
  assert.equal(unentitledDl.status, 403);

  // Customer A claims free product
  const claimRes = await callEdge('claim-free-product', custA.token, { productId: createdProductId });
  assert.equal(claimRes.status, 200, `Claim failed: ${JSON.stringify(claimRes.json)}`);
  assert.equal(claimRes.json.alreadyOwned, false);

  // Duplicate claim is idempotent
  const dupClaimRes = await callEdge('claim-free-product', custA.token, { productId: createdProductId });
  assert.equal(dupClaimRes.status, 200);
  assert.equal(dupClaimRes.json.alreadyOwned, true);

  // Customer A requests signed download URL
  const dlRes = await callEdge('get-download-url', custA.token, {
    productId: createdProductId,
    versionId: createdVersionId
  });
  assert.equal(dlRes.status, 200, `Download URL failed: ${JSON.stringify(dlRes.json)}`);
  assert.ok(dlRes.json.url);
  assert.equal(dlRes.json.expiresInSeconds, 60);

  // Fetch the signed URL and verify exact binary payload
  const binRes = await fetch(dlRes.json.url);
  assert.equal(binRes.status, 200);
  const downloadedText = await binRes.text();
  assert.equal(downloadedText, `PK-S2B-ARCHIVE-${runId}`);
});

test('S2B Admin Entitlement Management: grant with licence key, revoke blocks download, audit logs recorded', async () => {
  // Grant entitlement to Customer B via email
  const grantRes = await callEdge('admin-manage-entitlements', adminUser.token, {
    action: 'grant',
    userEmail: custBEmail,
    productId: createdProductId,
    grantType: 'admin_grant',
    reason: 'S2B test grant'
  });
  assert.equal(grantRes.status, 200, `Grant failed: ${JSON.stringify(grantRes.json)}`);
  assert.equal(grantRes.json.entitlement?.status, 'active');
  assert.ok(grantRes.json.licenceKey?.startsWith('BZR-'));

  // Customer B can now get signed download URL
  const dlOk = await callEdge('get-download-url', custB.token, { productId: createdProductId });
  assert.equal(dlOk.status, 200);

  // Revoke entitlement
  const revokeRes = await callEdge('admin-manage-entitlements', adminUser.token, {
    action: 'revoke',
    userEmail: custBEmail,
    productId: createdProductId,
    reason: 'S2B test revoke'
  });
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.json.entitlement?.status, 'revoked');

  // Customer B is blocked from downloading after revocation
  const dlBlocked = await callEdge('get-download-url', custB.token, { productId: createdProductId });
  assert.equal(dlBlocked.status, 403);

  // Verify admin_audit_logs recorded the actions
  const { data: logs, error: logErr } = await adminUser.client
    .from('admin_audit_logs')
    .select('action, target_table')
    .order('created_at', { ascending: false })
    .limit(10);
  assert.ifError(logErr);
  const actions = logs.map((l) => l.action);
  assert.ok(actions.includes('create_product'));
  assert.ok(actions.includes('upload_product_version'));
  assert.ok(actions.includes('grant_entitlement'));
  assert.ok(actions.includes('revoke_entitlement'));
});

test('S2B Enquiries & Support Tickets: customer submits enquiry & ticket, admin updates status & replies, cross-customer isolated', async () => {
  // Submit enquiry as Customer A / public (without .select(), since enquiries are admin-readable only)
  const { error: enqErr } = await custA.client
    .from('enquiries')
    .insert({
      type: 'website_quote',
      name: 'S2B Enquiry Tester',
      email: custAEmail,
      topic: 'Portfolio Website',
      message: 'Looking for a custom motorsport portfolio and storefront build.',
      status: 'new'
    });
  assert.ifError(enqErr);

  const { data: adminEnqList, error: adminEnqListErr } = await adminUser.client
    .from('enquiries')
    .select('id')
    .eq('email', custAEmail)
    .order('created_at', { ascending: false })
    .limit(1);
  assert.ifError(adminEnqListErr);
  assert.equal(adminEnqList.length, 1);
  createdEnquiryId = adminEnqList[0].id;

  // Admin updates enquiry status
  const { data: enqUpd, error: enqUpdErr } = await adminUser.client
    .from('enquiries')
    .update({ status: 'reviewing' })
    .eq('id', createdEnquiryId)
    .select('status')
    .single();
  assert.ifError(enqUpdErr);
  assert.equal(enqUpd.status, 'reviewing');

  // Customer A creates support ticket + message
  const { data: ticket, error: tickErr } = await custA.client
    .from('support_tickets')
    .insert({
      user_id: custA.user.id,
      product_id: createdProductId,
      subject: 'S2B Installer question',
      status: 'open'
    })
    .select('id')
    .single();
  assert.ifError(tickErr);
  createdTicketId = ticket.id;

  const { error: msgErr } = await custA.client
    .from('support_messages')
    .insert({
      ticket_id: createdTicketId,
      sender_id: custA.user.id,
      is_admin_reply: false,
      body: 'How do I verify the SHA-256 checksum?'
    });
  assert.ifError(msgErr);

  // Customer B cannot read Customer A's ticket or messages
  const { data: custBRead } = await custB.client
    .from('support_tickets')
    .select('id')
    .eq('id', createdTicketId);
  assert.equal(custBRead.length, 0);

  // Admin replies to Customer A's ticket
  const { error: admReplyErr } = await adminUser.client
    .from('support_messages')
    .insert({
      ticket_id: createdTicketId,
      sender_id: adminUser.user.id,
      is_admin_reply: true,
      body: 'You can verify it via Get-FileHash in PowerShell.'
    });
  assert.ifError(admReplyErr);

  // Customer A sees both messages
  const { data: msgs, error: readMsgsErr } = await custA.client
    .from('support_messages')
    .select('is_admin_reply, body')
    .eq('ticket_id', createdTicketId)
    .order('created_at', { ascending: true });
  assert.ifError(readMsgsErr);
  assert.equal(msgs.length, 2);
  assert.equal(msgs[1].is_admin_reply, true);
});
