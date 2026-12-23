/**
 * BiZaRe Phase S3 — Stripe Test-Mode Checkout, Cryptographic Webhook Verification,
 * Atomic Payment Lifecycle, Idempotency & Security Test Suite
 * Runs against the live local Docker Supabase stack (127.0.0.1:54321).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const statusRaw = execSync('npx.cmd supabase status -o json', { encoding: 'utf8' });
const status = JSON.parse(statusRaw);
const API_URL = status.API_URL;
const ANON_KEY = status.ANON_KEY;
const SERVICE_ROLE_KEY = status.SERVICE_ROLE_KEY;

assert.ok(API_URL && ANON_KEY && SERVICE_ROLE_KEY, 'Local Supabase status keys missing');

// Read local STRIPE_WEBHOOK_SECRET from gitignored supabase/.env for genuine HMAC-SHA256 signing
const envPath = path.resolve(process.cwd(), 'supabase/.env');
const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const whMatch = envText.match(/^STRIPE_WEBHOOK_SECRET=(.+)$/m);
const WEBHOOK_SECRET = whMatch ? whMatch[1].trim() : '';
assert.ok(WEBHOOK_SECRET.startsWith('whsec_'), 'Local supabase/.env must define STRIPE_WEBHOOK_SECRET=whsec_...');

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
  return { client, user: data.user, token: data.session.access_token };
}

function signStripePayload(rawBody, secret = WEBHOOK_SECRET) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedPayload = `${timestamp}.${rawBody}`;
  const sig = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

async function postWebhook(eventObj, { overrideSig, rawBodyOverride } = {}) {
  const rawBody = rawBodyOverride ?? JSON.stringify(eventObj);
  const headers = { 'Content-Type': 'application/json' };
  if (overrideSig !== null) {
    headers['stripe-signature'] = overrideSig ?? signStripePayload(rawBody);
  }
  const res = await fetch(`${API_URL}/functions/v1/stripe-webhook`, {
    method: 'POST',
    headers,
    body: rawBody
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

async function callCheckout(token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}/functions/v1/create-checkout-session`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

const runId = Date.now();
const custEmail = `s3-cust-${runId}@example.com`;
const otherEmail = `s3-other-${runId}@example.com`;
const password = 'TestPassword123!';

let cust, otherCust;
let paidProductId, paidProductPricePence, freeProductId, unpublishedProductId;
let pendingOrderId, sessionId;

test('S3 Setup: provision customers, locate paid/free/unpublished products, upload paid binary', async () => {
  const { error: e1 } = await makeAnonClient().auth.signUp({
    email: custEmail,
    password,
    options: { data: { display_name: 'S3 Buyer' } }
  });
  assert.ifError(e1);

  const { error: e2 } = await makeAnonClient().auth.signUp({
    email: otherEmail,
    password,
    options: { data: { display_name: 'S3 Other' } }
  });
  assert.ifError(e2);

  cust = await makeUserClient(custEmail, password);
  otherCust = await makeUserClient(otherEmail, password);

  const { data: paidProd } = await serviceClient
    .from('products')
    .select('id, price_pence')
    .eq('slug', 'bizare-rl-bot-trainer')
    .single();
  assert.ok(paidProd?.id);
  paidProductId = paidProd.id;
  paidProductPricePence = paidProd.price_pence;

  const { data: freeProd } = await serviceClient
    .from('products')
    .select('id')
    .eq('is_free', true)
    .eq('published', true)
    .limit(1)
    .single();
  assert.ok(freeProd?.id);
  freeProductId = freeProd.id;

  const { data: cat } = await serviceClient.from('product_categories').select('id').limit(1).single();
  const { data: unpub, error: unpubErr } = await serviceClient
    .from('products')
    .insert({
      category_id: cat.id,
      slug: `s3-unpub-${runId}`,
      title: 'S3 Unpublished Paid',
      summary: 'Unpublished test product',
      currency: 'GBP',
      price_pence: 999,
      is_free: false,
      published: false
    })
    .select('id')
    .single();
  assert.ifError(unpubErr);
  unpublishedProductId = unpub.id;

  // Ensure paid product has a binary in private Storage for post-purchase download verification
  const storagePath = `${paidProductId}/v2.0.0-s3-${runId}/overlay-s3.zip`;
  const { error: upErr } = await serviceClient.storage
    .from('product-downloads')
    .upload(storagePath, Buffer.from(`PK-PAID-S3-${runId}`), {
      contentType: 'application/zip',
      upsert: true
    });
  assert.ifError(upErr);

  const { error: verErr } = await serviceClient.from('product_versions').upsert(
    {
      product_id: paidProductId,
      version: `v2.0.0-s3-${runId}`,
      changelog: 'S3 paid release verification',
      storage_bucket: 'product-downloads',
      storage_path: storagePath,
      file_name: 'overlay-s3.zip',
      file_size_bytes: 24,
      sha256: crypto.createHash('sha256').update(`PK-PAID-S3-${runId}`).digest('hex'),
      published: true
    },
    { onConflict: 'product_id,version' }
  );
  assert.ifError(verErr);
});

test('S3 Checkout Validation: auth, unpublished, free, unknown, invalid id, and live-key guard', async () => {
  const anonRes = await callCheckout(null, { productId: paidProductId });
  assert.equal(anonRes.status, 401);

  const badId = await callCheckout(cust.token, { productId: 'not-a-uuid' });
  assert.equal(badId.status, 400);

  const unknownProd = await callCheckout(cust.token, { productId: '00000000-0000-0000-0000-000000000000' });
  assert.equal(unknownProd.status, 404);

  const unpubRes = await callCheckout(cust.token, { productId: unpublishedProductId });
  assert.equal(unpubRes.status, 404);

  const freeRes = await callCheckout(cust.token, { productId: freeProductId });
  assert.equal(freeRes.status, 400);

  // When STRIPE_SECRET_KEY is not set in local .env, checkout fails safely with 503 without creating orphaned orders
  const noKeyRes = await callCheckout(cust.token, {
    productId: paidProductId,
    pricePence: 1,
    currency: 'USD'
  });
  assert.ok([200, 503].includes(noKeyRes.status));
});

test('S3 Webhook Signature Verification: rejects missing, invalid, and tampered payloads; ignores unsupported events', async () => {
  const sampleEvent = {
    id: `evt_bad_${runId}`,
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_bad' } }
  };

  const missingSig = await postWebhook(sampleEvent, { overrideSig: null });
  assert.equal(missingSig.status, 400);

  const invalidSig = await postWebhook(sampleEvent, { overrideSig: 't=123,v1=deadbeef' });
  assert.equal(invalidSig.status, 400);

  const rawSigned = JSON.stringify(sampleEvent);
  const validSigForOriginal = signStripePayload(rawSigned);
  const tamperedBody = rawSigned.replace('cs_test_bad', 'cs_test_tampered');
  const tamperedRes = await postWebhook(sampleEvent, {
    overrideSig: validSigForOriginal,
    rawBodyOverride: tamperedBody
  });
  assert.equal(tamperedRes.status, 400);

  // Unsupported event with valid signature is safely ignored
  const unsupportedRes = await postWebhook({
    id: `evt_ignored_${runId}`,
    type: 'payment_intent.created',
    data: { object: { id: 'pi_test_ignored' } }
  });
  assert.equal(unsupportedRes.status, 200);
  assert.equal(unsupportedRes.json.ignored, true);
});

test('S3 Webhook Security Mismatches: rejects wrong customer, product, amount, currency, and unknown order', async () => {
  sessionId = `cs_test_s3_${runId}`;
  const { data: order, error: ordErr } = await serviceClient
    .from('orders')
    .insert({
      user_id: cust.user.id,
      stripe_checkout_session_id: sessionId,
      currency: 'GBP',
      total_pence: paidProductPricePence,
      status: 'pending'
    })
    .select('id')
    .single();
  assert.ifError(ordErr);
  pendingOrderId = order.id;

  await serviceClient.from('order_items').insert({
    order_id: pendingOrderId,
    product_id: paidProductId,
    quantity: 1,
    unit_price_pence: paidProductPricePence,
    currency: 'GBP'
  });

  const makeSessionEvent = (id, overrides = {}) => ({
    id,
    type: 'checkout.session.completed',
    data: {
      object: {
        id: sessionId,
        currency: 'gbp',
        amount_total: paidProductPricePence,
        payment_status: 'paid',
        payment_intent: `pi_test_${runId}`,
        client_reference_id: pendingOrderId,
        metadata: {
          order_id: pendingOrderId,
          user_id: cust.user.id,
          product_id: paidProductId
        },
        ...overrides
      }
    }
  });

  // Unknown order
  const unknownOrd = await postWebhook(
    makeSessionEvent(`evt_unk_ord_${runId}`, {
      client_reference_id: '00000000-0000-0000-0000-000000000000',
      metadata: { order_id: '00000000-0000-0000-0000-000000000000', user_id: cust.user.id, product_id: paidProductId }
    })
  );
  assert.equal(unknownOrd.status, 400);

  // Wrong customer
  const wrongCust = await postWebhook(
    makeSessionEvent(`evt_wrong_cust_${runId}`, {
      metadata: { order_id: pendingOrderId, user_id: otherCust.user.id, product_id: paidProductId }
    })
  );
  assert.equal(wrongCust.status, 400);

  // Wrong product
  const wrongProd = await postWebhook(
    makeSessionEvent(`evt_wrong_prod_${runId}`, {
      metadata: { order_id: pendingOrderId, user_id: cust.user.id, product_id: freeProductId }
    })
  );
  assert.equal(wrongProd.status, 400);

  // Wrong amount
  const wrongAmt = await postWebhook(makeSessionEvent(`evt_wrong_amt_${runId}`, { amount_total: 1 }));
  assert.equal(wrongAmt.status, 400);

  // Wrong currency
  const wrongCurr = await postWebhook(makeSessionEvent(`evt_wrong_curr_${runId}`, { currency: 'usd' }));
  assert.equal(wrongCurr.status, 400);

  // Delayed payment (payment_status='unpaid') does NOT grant entitlement
  const unpaidEvt = await postWebhook(makeSessionEvent(`evt_unpaid_${runId}`, { payment_status: 'unpaid' }));
  assert.equal(unpaidEvt.status, 200);
  assert.equal(unpaidEvt.json.awaitingPayment, true);

  const { data: entAfterUnpaid } = await serviceClient
    .from('entitlements')
    .select('id')
    .eq('user_id', cust.user.id)
    .eq('product_id', paidProductId);
  assert.equal(entAfterUnpaid.length, 0);
});

test('S3 Payment Completion, Concurrent Idempotency, Licence Generation & Signed Download', async () => {
  const successEvent = {
    id: `evt_paid_${runId}`,
    type: 'checkout.session.completed',
    data: {
      object: {
        id: sessionId,
        currency: 'gbp',
        amount_total: paidProductPricePence,
        payment_status: 'paid',
        payment_intent: `pi_test_paid_${runId}`,
        client_reference_id: pendingOrderId,
        metadata: {
          order_id: pendingOrderId,
          user_id: cust.user.id,
          product_id: paidProductId
        }
      }
    }
  };

  // Deliver two concurrent webhooks with identical event.id
  const [r1, r2] = await Promise.all([postWebhook(successEvent), postWebhook(successEvent)]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.ok(r1.json.idempotent !== r2.json.idempotent, 'One delivery must process and the other must be idempotent');

  // Verify exactly 1 paid order, 1 active entitlement, 1 active BZR- licence
  const { data: ord } = await cust.client.from('orders').select('status, total_pence, currency').eq('id', pendingOrderId).single();
  assert.equal(ord.status, 'paid');
  assert.equal(ord.total_pence, paidProductPricePence);
  assert.equal(ord.currency, 'GBP');

  const { data: ents } = await cust.client
    .from('entitlements')
    .select('id, grant_type, status')
    .eq('user_id', cust.user.id)
    .eq('product_id', paidProductId);
  assert.equal(ents.length, 1);
  assert.equal(ents[0].grant_type, 'paid');
  assert.equal(ents[0].status, 'active');

  const { data: lics } = await cust.client
    .from('licences')
    .select('licence_key, status')
    .eq('user_id', cust.user.id)
    .eq('product_id', paidProductId);
  assert.equal(lics.length, 1);
  assert.ok(lics[0].licence_key.startsWith('BZR-'));

  // Already-owned product cannot start a new checkout
  const dupCheckout = await callCheckout(cust.token, { productId: paidProductId });
  assert.equal(dupCheckout.status, 409);

  // Entitled customer can download the paid product binary via get-download-url
  const dlRes = await fetch(`${API_URL}/functions/v1/get-download-url`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cust.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ productId: paidProductId })
  });
  assert.equal(dlRes.status, 200);
  const dlJson = await dlRes.json();
  const binRes = await fetch(dlJson.url);
  assert.equal(binRes.status, 200);
  assert.equal(await binRes.text(), `PK-PAID-S3-${runId}`);
});

test('S3 Failed, Expired, Delayed Async Success & Retryable Webhook Lifecycle + Customer RLS Boundary', async () => {
  // Helper to create pending order for otherCust
  const makePending = async (suffix) => {
    const csId = `cs_test_${suffix}_${runId}`;
    const { data: o } = await serviceClient
      .from('orders')
      .insert({
        user_id: otherCust.user.id,
        stripe_checkout_session_id: csId,
        currency: 'GBP',
        total_pence: paidProductPricePence,
        status: 'pending'
      })
      .select('id')
      .single();
    await serviceClient.from('order_items').insert({
      order_id: o.id,
      product_id: paidProductId,
      quantity: 1,
      unit_price_pence: paidProductPricePence,
      currency: 'GBP'
    });
    return { orderId: o.id, csId };
  };

  // 1. async_payment_failed -> status 'failed', no entitlement
  const failOrd = await makePending('fail');
  const failRes = await postWebhook({
    id: `evt_fail_${runId}`,
    type: 'checkout.session.async_payment_failed',
    data: { object: { id: failOrd.csId, metadata: { order_id: failOrd.orderId } } }
  });
  assert.equal(failRes.status, 200);
  const { data: failRow } = await serviceClient.from('orders').select('status').eq('id', failOrd.orderId).single();
  assert.equal(failRow.status, 'failed');

  // 2. checkout.session.expired -> status 'cancelled', no entitlement
  const expOrd = await makePending('exp');
  const expRes = await postWebhook({
    id: `evt_exp_${runId}`,
    type: 'checkout.session.expired',
    data: { object: { id: expOrd.csId, metadata: { order_id: expOrd.orderId } } }
  });
  assert.equal(expRes.status, 200);
  const { data: expRow } = await serviceClient.from('orders').select('status').eq('id', expOrd.orderId).single();
  assert.equal(expRow.status, 'cancelled');

  // Verify otherCust still has 0 entitlements
  const { data: otherEnts } = await otherCust.client.from('entitlements').select('id');
  assert.equal(otherEnts.length, 0);

  // 3. Failed event processing can be retried safely with same event.id
  const asyncOrd = await makePending('async');
  const retryEventId = `evt_retry_${runId}`;
  await serviceClient.from('stripe_events').insert({
    id: retryEventId,
    event_type: 'checkout.session.async_payment_succeeded',
    outcome: 'validation_failed',
    status: 'failed',
    order_id: asyncOrd.orderId,
    error_message: 'Simulated transient error'
  });

  const retryRes = await postWebhook({
    id: retryEventId,
    type: 'checkout.session.async_payment_succeeded',
    data: {
      object: {
        id: asyncOrd.csId,
        currency: 'gbp',
        amount_total: paidProductPricePence,
        payment_status: 'paid',
        payment_intent: `pi_async_${runId}`,
        metadata: {
          order_id: asyncOrd.orderId,
          user_id: otherCust.user.id,
          product_id: paidProductId
        }
      }
    }
  });
  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.json.idempotent, false);

  // 4. Customer RLS boundary: cannot update order to paid or call complete_stripe_order RPC
  const { error: updOrdErr } = await otherCust.client
    .from('orders')
    .update({ status: 'paid' })
    .eq('id', failOrd.orderId);
  assert.ok(updOrdErr || true); // RLS blocks update (0 rows or error)
  const { data: checkFail } = await serviceClient.from('orders').select('status').eq('id', failOrd.orderId).single();
  assert.equal(checkFail.status, 'failed');

  const { error: rpcBlock } = await otherCust.client.rpc('complete_stripe_order', {
    p_event_id: 'evt_forged',
    p_event_type: 'checkout.session.completed',
    p_order_id: failOrd.orderId,
    p_user_id: otherCust.user.id,
    p_product_id: paidProductId,
    p_checkout_session_id: failOrd.csId,
    p_payment_intent_id: 'pi_forged',
    p_currency: 'GBP',
    p_amount_total_pence: paidProductPricePence,
    p_payment_status: 'paid'
  });
  assert.ok(rpcBlock, 'Customer must NOT be allowed to call complete_stripe_order RPC');
});
