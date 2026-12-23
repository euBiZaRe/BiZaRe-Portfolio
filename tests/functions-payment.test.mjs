import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Stripe = require('../functions/node_modules/stripe');
import { createCheckoutSessionHandler } from '../functions/src/stripeCheckout.js';
import { processStripeEvent } from '../functions/src/stripeWebhook.js';
import { claimFreeProductHandler, getDownloadUrlHandler } from '../functions/src/entitlements.js';
import { assertAdmin, assertAuthenticated } from '../functions/src/adminGuard.js';

function createMockDb(seed = {}) {
  const store = new Map();
  for (const [col, docs] of Object.entries(seed)) {
    const colMap = new Map();
    for (const [id, data] of Object.entries(docs)) {
      colMap.set(id, structuredClone(data));
    }
    store.set(col, colMap);
  }

  const getCol = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };

  const makeDocRef = (colName, id) => ({
    colName,
    id,
    async get() {
      const data = getCol(colName).get(id);
      return {
        exists: data !== undefined,
        id,
        ref: makeDocRef(colName, id),
        data: () => (data !== undefined ? structuredClone(data) : undefined)
      };
    }
  });

  const makeQuery = (colName, filters = []) => ({
    where(field, op, val) {
      return makeQuery(colName, [...filters, { field, op, val }]);
    },
    orderBy() {
      return makeQuery(colName, filters);
    },
    limit(n) {
      return {
        _filters: filters,
        _colName: colName,
        _limit: n,
        async get() {
          const docs = [];
          for (const [id, data] of getCol(colName).entries()) {
            const matches = filters.every((f) => f.op === '==' && data[f.field] === f.val);
            if (matches) {
              docs.push({ id, ref: makeDocRef(colName, id), data: () => structuredClone(data) });
            }
          }
          const sliced = docs.slice(0, n);
          return { empty: sliced.length === 0, docs: sliced };
        }
      };
    }
  });

  const db = {
    _store: store,
    collection(name) {
      return {
        doc: (id) => makeDocRef(name, id),
        where: (field, op, val) => makeQuery(name, [{ field, op, val }])
      };
    },
    async runTransaction(fn) {
      const tx = {
        async get(target) {
          return target.get();
        },
        set(ref, data, opts = {}) {
          const col = getCol(ref.colName);
          if (opts.merge && col.has(ref.id)) {
            col.set(ref.id, { ...col.get(ref.id), ...structuredClone(data) });
          } else {
            col.set(ref.id, structuredClone(data));
          }
        },
        update(ref, data) {
          const col = getCol(ref.colName);
          if (!col.has(ref.id)) throw new Error('Document does not exist');
          col.set(ref.id, { ...col.get(ref.id), ...structuredClone(data) });
        }
      };
      return fn(tx);
    }
  };

  return db;
}

const seedData = {
  products: {
    'paid-overlay': {
      title: 'BiZaRe iRacing Overlay V2',
      slug: 'bizare-iracing-overlay-v2',
      summary: 'Modular overlay',
      published: true,
      isFree: false,
      currency: 'GBP',
      pricePence: 1200
    },
    'free-tool': {
      title: 'BiZaRe Telemetry Logger',
      slug: 'bizare-stint-logger',
      published: true,
      isFree: true,
      currency: 'GBP',
      pricePence: 0
    },
    'draft-tool': {
      title: 'Unpublished Draft',
      slug: 'draft-tool',
      published: false,
      isFree: false,
      currency: 'GBP',
      pricePence: 1500
    }
  },
  productVersions: {
    'v-paid-1': {
      productId: 'paid-overlay',
      version: '2.0.0',
      published: true,
      storagePath: 'products/paid-overlay/v2.0.0/setup.exe',
      sha256: 'abc123',
      releasedAt: 200
    }
  },
  entitlements: {
    'owner1_paid-overlay': {
      uid: 'owner1',
      productId: 'paid-overlay',
      type: 'paid',
      status: 'active'
    }
  }
};

test('AdminGuard: rejects unauthenticated and non-admin callers', () => {
  assert.throws(() => assertAuthenticated({ auth: null }), /Authentication is required/);
  assert.throws(() => assertAdmin({ auth: { uid: 'u1', token: { admin: false } } }), /Administrator privileges/);
  assert.doesNotThrow(() => assertAdmin({ auth: { uid: 'a1', token: { admin: true } } }));
});

test('1. Valid checkout request uses authoritative GBP price from Firestore', async () => {
  const db = createMockDb(seedData);
  let capturedStripeArgs = null;
  const mockStripe = {
    checkout: {
      sessions: {
        create: async (args) => {
          capturedStripeArgs = args;
          return { id: 'cs_test_123', url: 'https://checkout.stripe.com/pay/cs_test_123' };
        }
      }
    }
  };

  const res = await createCheckoutSessionHandler({
    request: { auth: { uid: 'cust1', token: { email: 'cust1@example.com' } }, data: { productId: 'paid-overlay' } },
    db,
    stripeClient: mockStripe,
    siteUrl: 'https://bizare.shop'
  });

  assert.equal(res.sessionId, 'cs_test_123');
  assert.equal(capturedStripeArgs.line_items[0].price_data.currency, 'gbp');
  assert.equal(capturedStripeArgs.line_items[0].price_data.unit_amount, 1200);
  assert.deepEqual(capturedStripeArgs.metadata, { uid: 'cust1', productId: 'paid-overlay' });
});

test('Currency integrity: ignores client price/currency and rejects non-GBP or float pricePence', async () => {
  const db = createMockDb({
    ...seedData,
    products: {
      ...seedData.products,
      'usd-product': { title: 'USD Item', published: true, isFree: false, currency: 'USD', pricePence: 1200 },
      'float-product': { title: 'Float Item', published: true, isFree: false, currency: 'GBP', pricePence: 12.99 }
    }
  });

  let capturedStripeArgs = null;
  const mockStripe = {
    checkout: {
      sessions: {
        create: async (args) => {
          capturedStripeArgs = args;
          return { id: 'cs_gbp_only', url: 'https://checkout.stripe.com/pay/cs_gbp_only' };
        }
      }
    }
  };

  // Client attempts to pass currency='USD' and unit_amount=1 -> must be ignored
  await createCheckoutSessionHandler({
    request: { auth: { uid: 'cust1' }, data: { productId: 'paid-overlay', currency: 'USD', pricePence: 1 } },
    db,
    stripeClient: mockStripe,
    siteUrl: 'https://bizare.shop'
  });
  assert.equal(capturedStripeArgs.line_items[0].price_data.currency, 'gbp');
  assert.equal(capturedStripeArgs.line_items[0].price_data.unit_amount, 1200);

  // Non-GBP product rejected
  await assert.rejects(
    () => createCheckoutSessionHandler({ request: { auth: { uid: 'cust1' }, data: { productId: 'usd-product' } }, db, stripeClient: mockStripe }),
    /only supports GBP/
  );

  // Float pricePence rejected
  await assert.rejects(
    () => createCheckoutSessionHandler({ request: { auth: { uid: 'cust1' }, data: { productId: 'float-product' } }, db, stripeClient: mockStripe }),
    /Use claimFreeProduct/
  );
});

test('2. Unauthenticated checkout request is rejected', async () => {
  const db = createMockDb(seedData);
  await assert.rejects(
    () => createCheckoutSessionHandler({ request: { auth: null, data: { productId: 'paid-overlay' } }, db, stripeClient: {} }),
    /Authentication is required/
  );
});

test('3. Unknown product checkout request is rejected', async () => {
  const db = createMockDb(seedData);
  await assert.rejects(
    () => createCheckoutSessionHandler({ request: { auth: { uid: 'cust1' }, data: { productId: 'does-not-exist' } }, db, stripeClient: {} }),
    /Product not found/
  );
});

test('4. Unpublished product checkout request is rejected', async () => {
  const db = createMockDb(seedData);
  await assert.rejects(
    () => createCheckoutSessionHandler({ request: { auth: { uid: 'cust1' }, data: { productId: 'draft-tool' } }, db, stripeClient: {} }),
    /not currently published/
  );
});

test('5. Duplicate purchase attempt is rejected for existing active entitlement', async () => {
  const db = createMockDb(seedData);
  await assert.rejects(
    () => createCheckoutSessionHandler({ request: { auth: { uid: 'owner1' }, data: { productId: 'paid-overlay' } }, db, stripeClient: {} }),
    /already own this product/
  );
});

test('6. Invalid webhook signature is rejected by Stripe constructEvent', () => {
  const stripe = new Stripe('sk_test_mock_key_only');
  assert.throws(() => {
    stripe.webhooks.constructEvent(Buffer.from('{}'), 't=123,v1=invalid', 'whsec_test_secret');
  });
});

test('7-10. Webhook lifecycle: valid payment, duplicate idempotency, refund revocation, and unexpected event', async () => {
  const db = createMockDb(seedData);
  const ts = () => '2026-12-17T00:00:00Z';

  // 7. Valid successful payment event
  const paidEvent = {
    id: 'evt_paid_1',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_live_test_1',
        payment_status: 'paid',
        payment_intent: 'pi_test_1',
        amount_total: 1200,
        currency: 'gbp',
        metadata: { uid: 'buyer1', productId: 'paid-overlay' }
      }
    }
  };
  const r1 = await processStripeEvent(paidEvent, db, ts);
  assert.equal(r1.outcome, 'entitlement_granted');
  assert.equal(r1.duplicate, false);

  const entAfterPay = db._store.get('entitlements').get('buyer1_paid-overlay');
  assert.equal(entAfterPay.status, 'active');
  assert.match(entAfterPay.licenceKey, /^BZR-PAID-/);

  // 8. Duplicate successful payment event
  const r2 = await processStripeEvent(paidEvent, db, ts);
  assert.equal(r2.duplicate, true);
  assert.equal(r2.outcome, 'duplicate');
  assert.equal(db._store.get('orders').size, 1);

  // 9. Refund event revokes entitlement
  const refundEvent = {
    id: 'evt_refund_1',
    type: 'charge.refunded',
    data: { object: { id: 'ch_1', payment_intent: 'pi_test_1' } }
  };
  const r3 = await processStripeEvent(refundEvent, db, ts);
  assert.equal(r3.outcome, 'refund_revoked');
  assert.equal(db._store.get('orders').get('cs_live_test_1').status, 'refunded');
  assert.equal(db._store.get('entitlements').get('buyer1_paid-overlay').status, 'revoked');

  // 10. Unexpected event type handled safely
  const unknownEvent = {
    id: 'evt_other_1',
    type: 'customer.updated',
    data: { object: { id: 'cus_1' } }
  };
  const r4 = await processStripeEvent(unknownEvent, db, ts);
  assert.equal(r4.received, true);
  assert.equal(r4.outcome, 'ignored');

  // 11. Failed asynchronous payment & unpaid completed session do NOT grant entitlements
  const failedAsyncEvent = {
    id: 'evt_fail_1',
    type: 'checkout.session.async_payment_failed',
    data: {
      object: {
        id: 'cs_failed_1',
        metadata: { uid: 'failedBuyer', productId: 'paid-overlay' }
      }
    }
  };
  const r5 = await processStripeEvent(failedAsyncEvent, db, ts);
  assert.equal(r5.outcome, 'payment_failed_recorded');
  assert.equal(db._store.get('orders').get('cs_failed_1').status, 'failed');
  assert.equal(db._store.get('entitlements').get('failedBuyer_paid-overlay'), undefined);

  const unpaidCompletedEvent = {
    id: 'evt_unpaid_1',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_unpaid_1',
        payment_status: 'unpaid',
        metadata: { uid: 'unpaidBuyer', productId: 'paid-overlay' }
      }
    }
  };
  const r6 = await processStripeEvent(unpaidCompletedEvent, db, ts);
  assert.equal(r6.outcome, 'completed_unpaid_ignored');
  assert.equal(db._store.get('entitlements').get('unpaidBuyer_paid-overlay'), undefined);
});

test('Entitlements: free claim prevents duplicates, blocks paid products, and signed download checks entitlement', async () => {
  const db = createMockDb(seedData);
  const ts = () => '2026-12-17T00:00:00Z';

  // Paid product cannot be claimed free
  await assert.rejects(
    () => claimFreeProductHandler({ request: { auth: { uid: 'u2' }, data: { productId: 'paid-overlay' } }, db, serverTimestampFn: ts }),
    /not available as a free claim/
  );

  // Free claim succeeds once, then reports alreadyOwned
  const c1 = await claimFreeProductHandler({ request: { auth: { uid: 'u2' }, data: { productId: 'free-tool' } }, db, serverTimestampFn: ts });
  assert.equal(c1.alreadyOwned, false);
  const c2 = await claimFreeProductHandler({ request: { auth: { uid: 'u2' }, data: { productId: 'free-tool' } }, db, serverTimestampFn: ts });
  assert.equal(c2.alreadyOwned, true);

  // Download denied without active entitlement
  const mockStorage = {
    bucket: () => ({
      file: (path) => ({
        getSignedUrl: async (opts) => [`https://storage.googleapis.com/signed/${path}?expires=${opts.expires}`]
      })
    })
  };

  await assert.rejects(
    () => getDownloadUrlHandler({ request: { auth: { uid: 'no-ent' }, data: { productId: 'paid-overlay' } }, db, mockStorage }),
    /Active entitlement required/
  );

  // Download succeeds with 60-second expiry for entitled user
  const dl = await getDownloadUrlHandler({
    request: { auth: { uid: 'owner1' }, data: { productId: 'paid-overlay', versionId: 'v-paid-1' } },
    db,
    storage: mockStorage,
    nowMs: () => 1000000
  });
  assert.equal(dl.expiresInSeconds, 60);
  assert.match(dl.url, /expires=1060000/);
});
