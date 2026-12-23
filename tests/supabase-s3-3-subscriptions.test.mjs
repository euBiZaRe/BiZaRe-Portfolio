/**
 * BiZaRe Phase S3.3 — iRacing Storefront Categories, Subscription Plans,
 * Stripe Subscription Checkout, Renewal/Cancellation/Expiry Webhooks & RLS Tests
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

const envText = fs.readFileSync(path.resolve(process.cwd(), 'supabase/.env'), 'utf8');
const WEBHOOK_SECRET = envText.match(/^STRIPE_WEBHOOK_SECRET=(.+)$/m)?.[1]?.trim() || '';
assert.ok(WEBHOOK_SECRET.startsWith('whsec_'), 'STRIPE_WEBHOOK_SECRET must be set in supabase/.env');

const serviceClient = createClient(API_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function makeAnon() {
  return createClient(API_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function signIn(email, password) {
  const client = makeAnon();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return { client, user: data.user, token: data.session.access_token };
}

function signStripePayload(rawBody) {
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${ts}.${rawBody}`, 'utf8').digest('hex');
  return `t=${ts},v1=${sig}`;
}

async function postWebhook(eventObj) {
  const rawBody = JSON.stringify(eventObj);
  const res = await fetch(`${API_URL}/functions/v1/stripe-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'stripe-signature': signStripePayload(rawBody) },
    body: rawBody
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

const runId = Date.now();
const custAEmail = `s33-sub-a-${runId}@example.com`;
const custBEmail = `s33-sub-b-${runId}@example.com`;
const adminEmail = `s33-admin-${runId}@example.com`;
const pw = 'TestPassword123!';

let custA, custB, admin;
let overlayProductId, monthlyPlanId, annualPlanId;
const stripeSubId = `sub_test_${runId}`;
const stripeCustId = `cus_test_${runId}`;

test('S3.3 Setup: verify 5 iRacing categories, subscription plans, and provision users', async () => {
  await makeAnon().auth.signUp({ email: custAEmail, password: pw });
  await makeAnon().auth.signUp({ email: custBEmail, password: pw });
  const { data: adm } = await serviceClient.auth.admin.createUser({ email: adminEmail, password: pw, email_confirm: true });
  await serviceClient.from('user_roles').update({ role: 'admin' }).eq('user_id', adm.user.id);

  custA = await signIn(custAEmail, pw);
  custB = await signIn(custBEmail, pw);
  admin = await signIn(adminEmail, pw);

  const { data: cats } = await makeAnon().from('product_categories').select('slug');
  assert.equal(cats.length, 5);

  const { data: prod } = await makeAnon()
    .from('products')
    .select('id, subscription_plans(id, billing_interval, price_pence)')
    .eq('slug', 'bizare-iracing-overlay-v2')
    .single();
  assert.ok(prod?.id);
  overlayProductId = prod.id;
  monthlyPlanId = prod.subscription_plans.find((p) => p.billing_interval === 'month')?.id;
  annualPlanId = prod.subscription_plans.find((p) => p.billing_interval === 'year')?.id;
  assert.ok(monthlyPlanId && annualPlanId, 'Monthly and Annual plans must be seeded');

  // Upload test binary for overlayProductId so signed download can be verified
  const sp = `${overlayProductId}/v2.1.0-sub-${runId}/overlay-sub.zip`;
  await serviceClient.storage.from('product-downloads').upload(sp, Buffer.from(`PK-SUB-${runId}`), {
    contentType: 'application/zip',
    upsert: true
  });
  await serviceClient.from('product_versions').upsert({
    product_id: overlayProductId,
    version: `v2.1.0-sub-${runId}`,
    changelog: 'Subscription release',
    storage_bucket: 'product-downloads',
    storage_path: sp,
    file_name: 'overlay-sub.zip',
    file_size_bytes: 20,
    sha256: crypto.createHash('sha256').update(`PK-SUB-${runId}`).digest('hex'),
    published: true
  }, { onConflict: 'product_id,version' });
});

test('S3.3 Live Stripe Sandbox Subscription Checkout (Monthly & Annual)', async () => {
  for (const planId of [monthlyPlanId, annualPlanId]) {
    const res = await fetch(`${API_URL}/functions/v1/create-checkout-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custA.token}` },
      body: JSON.stringify({ productId: overlayProductId, planId })
    });
    const json = await res.json();
    assert.equal(res.status, 200, `Subscription checkout failed: ${JSON.stringify(json)}`);
    assert.equal(json.mode, 'subscription');
    assert.ok(json.url?.startsWith('https://checkout.stripe.com/'));
  }
});

test('S3.3 Admin Plan Management & Authz', async () => {
  const custRes = await fetch(`${API_URL}/functions/v1/admin-manage-subscription-plans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custA.token}` },
    body: JSON.stringify({ action: 'create', productId: overlayProductId, slug: `x-${runId}`, name: 'Blocked', pricePence: 999 })
  });
  assert.equal(custRes.status, 403);

  const admRes = await fetch(`${API_URL}/functions/v1/admin-manage-subscription-plans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
    body: JSON.stringify({
      action: 'create',
      productId: overlayProductId,
      slug: `team-tier-${runId}`,
      name: 'Team Monthly',
      tierLabel: 'Team',
      billingInterval: 'month',
      pricePence: 999,
      active: false
    })
  });
  assert.equal(admRes.status, 201);
});

test('S3.3 Subscription Webhook Lifecycle: Created, Renewal, Failed Renewal, Period-End Cancel, Expiry & Signed Download', async () => {
  const nowSec = Math.floor(Date.now() / 1000);

  // 1. customer.subscription.created -> active + entitlement + BZR- licence
  const createdRes = await postWebhook({
    id: `evt_sub_create_${runId}`,
    type: 'customer.subscription.created',
    data: {
      object: {
        id: stripeSubId,
        customer: stripeCustId,
        status: 'active',
        cancel_at_period_end: false,
        current_period_start: nowSec,
        current_period_end: nowSec + 30 * 86400,
        metadata: { user_id: custA.user.id, product_id: overlayProductId, plan_id: monthlyPlanId },
        items: { data: [{ price: { id: `price_m_${runId}`, recurring: { interval: 'month' } } }] }
      }
    }
  });
  assert.equal(createdRes.status, 200);
  assert.equal(createdRes.json.grants_access, true);

  // Duplicate delivery is idempotent
  const dupRes = await postWebhook({
    id: `evt_sub_create_${runId}`,
    type: 'customer.subscription.created',
    data: {
      object: {
        id: stripeSubId,
        customer: stripeCustId,
        status: 'active',
        metadata: { user_id: custA.user.id, product_id: overlayProductId, plan_id: monthlyPlanId }
      }
    }
  });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.json.idempotent, true);

  // Signed download works while active
  const dl1 = await fetch(`${API_URL}/functions/v1/get-download-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custA.token}` },
    body: JSON.stringify({ productId: overlayProductId })
  });
  assert.equal(dl1.status, 200);

  // 2. invoice.paid (renewal)
  const invPaid = await postWebhook({
    id: `evt_inv_paid_${runId}`,
    type: 'invoice.paid',
    data: {
      object: {
        id: `in_paid_${runId}`,
        subscription: stripeSubId,
        currency: 'gbp',
        amount_paid: 499,
        amount_due: 499,
        status: 'paid',
        status_transitions: { paid_at: nowSec }
      }
    }
  });
  assert.equal(invPaid.status, 200);

  // 3. invoice.payment_failed -> past_due
  const invFail = await postWebhook({
    id: `evt_inv_fail_${runId}`,
    type: 'invoice.payment_failed',
    data: {
      object: {
        id: `in_fail_${runId}`,
        subscription: stripeSubId,
        currency: 'gbp',
        amount_paid: 0,
        amount_due: 499,
        status: 'open'
      }
    }
  });
  assert.equal(invFail.status, 200);
  const { data: pastDueSub } = await custA.client.from('subscriptions').select('id, status').eq('stripe_subscription_id', stripeSubId).single();
  assert.equal(pastDueSub.status, 'past_due');

  // 3b. Recovery / Reactivation via invoice.paid -> status 'active' & duplicate checkout blocked (409)
  const invRecover = await postWebhook({
    id: `evt_inv_recover_${runId}`,
    type: 'invoice.paid',
    data: {
      object: {
        id: `in_recover_${runId}`,
        subscription: stripeSubId,
        currency: 'gbp',
        amount_paid: 499,
        amount_due: 499,
        status: 'paid',
        status_transitions: { paid_at: nowSec }
      }
    }
  });
  assert.equal(invRecover.status, 200);
  const { data: recoveredSub } = await custA.client.from('subscriptions').select('status').eq('id', pastDueSub.id).single();
  assert.equal(recoveredSub.status, 'active');

  const dupActiveCheckout = await fetch(`${API_URL}/functions/v1/create-checkout-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custA.token}` },
    body: JSON.stringify({ productId: overlayProductId, planId: annualPlanId })
  });
  assert.equal(dupActiveCheckout.status, 409);

  // 4. Cancel at period end while still active -> preserves access
  const cancelEnd = await postWebhook({
    id: `evt_sub_cpe_${runId}`,
    type: 'customer.subscription.updated',
    data: {
      object: {
        id: stripeSubId,
        customer: stripeCustId,
        status: 'active',
        cancel_at_period_end: true,
        current_period_start: nowSec,
        current_period_end: nowSec + 30 * 86400,
        canceled_at: nowSec,
        metadata: { user_id: custA.user.id, product_id: overlayProductId, plan_id: monthlyPlanId },
        items: { data: [{ price: { id: `price_m_${runId}`, recurring: { interval: 'month' } } }] }
      }
    }
  });
  assert.equal(cancelEnd.status, 200);
  assert.equal(cancelEnd.json.grants_access, true);

  // 5. customer.subscription.deleted (expired/cancelled) -> revokes entitlement & blocks download
  const deletedRes = await postWebhook({
    id: `evt_sub_del_${runId}`,
    type: 'customer.subscription.deleted',
    data: {
      object: {
        id: stripeSubId,
        customer: stripeCustId,
        status: 'canceled',
        ended_at: nowSec + 30 * 86400,
        metadata: { user_id: custA.user.id, product_id: overlayProductId, plan_id: monthlyPlanId },
        items: { data: [{ price: { id: `price_m_${runId}`, recurring: { interval: 'month' } } }] }
      }
    }
  });
  assert.equal(deletedRes.status, 200);
  assert.equal(deletedRes.json.grants_access, false);

  const dlBlocked = await fetch(`${API_URL}/functions/v1/get-download-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custA.token}` },
    body: JSON.stringify({ productId: overlayProductId })
  });
  assert.equal(dlBlocked.status, 403);
});

test('S3.3 Security: Cross-customer subscription/invoice isolation & stripe_customer_id protection', async () => {
  const { data: bSubs } = await custB.client.from('subscriptions').select('id').eq('stripe_subscription_id', stripeSubId);
  assert.equal(bSubs.length, 0);

  const { data: bInvs } = await custB.client.from('subscription_invoices').select('id');
  assert.equal(bInvs.length, 0);

  const { error: tamperProfErr } = await custB.client
    .from('profiles')
    .update({ stripe_customer_id: 'cus_forged_123' })
    .eq('id', custB.user.id);
  assert.ok(tamperProfErr, 'Customer must NOT be able to modify stripe_customer_id');

  // Cross-customer manage-subscription & customer cancel_immediately must return 403
  const { data: aSub } = await serviceClient.from('subscriptions').select('id').eq('stripe_subscription_id', stripeSubId).single();
  const crossManage = await fetch(`${API_URL}/functions/v1/manage-subscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custB.token}` },
    body: JSON.stringify({ subscriptionId: aSub.id, action: 'cancel_at_period_end' })
  });
  assert.equal(crossManage.status, 403);

  const custImmCancel = await fetch(`${API_URL}/functions/v1/manage-subscription`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custA.token}` },
    body: JSON.stringify({ subscriptionId: aSub.id, action: 'cancel_immediately' })
  });
  assert.equal(custImmCancel.status, 403);

  const anonPortal = await fetch(`${API_URL}/functions/v1/create-billing-portal-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  assert.equal(anonPortal.status, 401);
});
