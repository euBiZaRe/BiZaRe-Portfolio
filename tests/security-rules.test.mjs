/**
 * BiZaRe Security Rules Test Suite (Firebase Emulator Suite)
 * Run with: firebase emulators:exec --only firestore,storage "node tests/security-rules.test.mjs"
 */
import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { ref, getBytes, uploadString, deleteObject } from 'firebase/storage';

const PROJECT_ID = 'demo-bizare-rules-test';

async function run() {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080
    },
    storage: {
      rules: fs.readFileSync('storage.rules', 'utf8'),
      host: '127.0.0.1',
      port: 9199
    }
  });

  const results = [];
  async function check(name, fn) {
    await fn();
    results.push(`PASS: ${name}`);
  }

  try {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'alice'), {
        uid: 'alice',
        email: 'alice@example.com',
        displayName: 'Alice',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01'
      });
      await setDoc(doc(db, 'users', 'bob'), {
        uid: 'bob',
        email: 'bob@example.com',
        displayName: 'Bob',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01'
      });
      await setDoc(doc(db, 'products', 'prod-pub'), { title: 'Public Tool', published: true, pricePence: 1200, currency: 'GBP' });
      await setDoc(doc(db, 'products', 'prod-draft'), { title: 'Draft Tool', published: false, pricePence: 1500, currency: 'GBP' });
      await setDoc(doc(db, 'productVersions', 'v1-pub'), { productId: 'prod-pub', version: '1.0.0', published: true });
      await setDoc(doc(db, 'productVersions', 'v2-draft'), { productId: 'prod-pub', version: '2.0.0', published: false });
      await setDoc(doc(db, 'orders', 'ord-alice'), { uid: 'alice', productId: 'prod-pub', status: 'paid', amountPence: 1200, currency: 'GBP' });
      await setDoc(doc(db, 'orders', 'ord-bob'), { uid: 'bob', productId: 'prod-pub', status: 'paid', amountPence: 1200, currency: 'GBP' });
      await setDoc(doc(db, 'entitlements', 'alice_prod-pub'), { uid: 'alice', productId: 'prod-pub', status: 'active' });
      await setDoc(doc(db, 'entitlements', 'bob_prod-pub'), { uid: 'bob', productId: 'prod-pub', status: 'active' });
      await setDoc(doc(db, 'supportTickets', 't-bob'), { uid: 'bob', productId: 'prod-pub', subject: 'Bob issue', message: 'Need help with setup', status: 'open', createdAt: '2026-01-01' });
      await setDoc(doc(db, 'stripeEvents', 'evt_1'), { type: 'checkout.session.completed' });
    });

    const anonDb = testEnv.unauthenticatedContext().firestore();
    const aliceDb = testEnv.authenticatedContext('alice', { email: 'alice@example.com' }).firestore();
    const adminDb = testEnv.authenticatedContext('admin1', { admin: true }).firestore();

    await check('Unauthenticated access denied on private collections & drafts', async () => {
      await assertSucceeds(getDoc(doc(anonDb, 'products', 'prod-pub')));
      await assertSucceeds(getDoc(doc(anonDb, 'productVersions', 'v1-pub')));
      await assertFails(getDoc(doc(anonDb, 'products', 'prod-draft')));
      await assertFails(getDoc(doc(anonDb, 'productVersions', 'v2-draft')));
      await assertFails(getDoc(doc(anonDb, 'users', 'alice')));
      await assertFails(getDoc(doc(anonDb, 'orders', 'ord-alice')));
      await assertFails(getDoc(doc(anonDb, 'entitlements', 'alice_prod-pub')));
      await assertFails(getDoc(doc(anonDb, 'supportTickets', 't-bob')));
      await assertFails(getDoc(doc(anonDb, 'stripeEvents', 'evt_1')));
    });

    await check('Customer own-record access allowed & cross-customer access denied', async () => {
      await assertSucceeds(getDoc(doc(aliceDb, 'users', 'alice')));
      await assertSucceeds(getDoc(doc(aliceDb, 'orders', 'ord-alice')));
      await assertSucceeds(getDoc(doc(aliceDb, 'entitlements', 'alice_prod-pub')));
      await assertFails(getDoc(doc(aliceDb, 'users', 'bob')));
      await assertFails(updateDoc(doc(aliceDb, 'users', 'bob'), { displayName: 'Tampered' }));
      await assertFails(getDoc(doc(aliceDb, 'orders', 'ord-bob')));
      await assertFails(getDoc(doc(aliceDb, 'entitlements', 'bob_prod-pub')));
      await assertFails(getDoc(doc(aliceDb, 'supportTickets', 't-bob')));
    });

    await check('Privileged user fields cannot be modified by customers', async () => {
      await assertSucceeds(updateDoc(doc(aliceDb, 'users', 'alice'), { displayName: 'Alice Updated' }));
      await assertFails(updateDoc(doc(aliceDb, 'users', 'alice'), { role: 'admin', admin: true }));
      await assertFails(updateDoc(doc(aliceDb, 'users', 'alice'), { email: 'hijack@example.com' }));
    });

    await check('Customers cannot create or alter orders, entitlements, or stripeEvents', async () => {
      await assertFails(setDoc(doc(aliceDb, 'orders', 'fake-order'), { uid: 'alice', productId: 'prod-pub', status: 'paid' }));
      await assertFails(updateDoc(doc(aliceDb, 'orders', 'ord-alice'), { status: 'refunded' }));
      await assertFails(setDoc(doc(aliceDb, 'entitlements', 'alice_prod-draft'), { uid: 'alice', productId: 'prod-draft', status: 'active' }));
      await assertFails(updateDoc(doc(aliceDb, 'entitlements', 'alice_prod-pub'), { status: 'revoked', licenceKey: 'HACK' }));
      await assertFails(setDoc(doc(aliceDb, 'stripeEvents', 'evt_fake'), { type: 'checkout.session.completed' }));
      await assertFails(updateDoc(doc(aliceDb, 'stripeEvents', 'evt_1'), { outcome: 'tampered' }));
    });

    await check('Product and version publishing is admin-only', async () => {
      await assertFails(setDoc(doc(aliceDb, 'products', 'prod-draft'), { title: 'Hacked', published: true }));
      await assertFails(setDoc(doc(aliceDb, 'productVersions', 'v2-draft'), { productId: 'prod-pub', published: true }));
      await assertSucceeds(getDoc(doc(adminDb, 'products', 'prod-draft')));
      await assertSucceeds(setDoc(doc(adminDb, 'products', 'prod-draft'), { title: 'Draft Tool', published: true }));
      await assertSucceeds(setDoc(doc(adminDb, 'productVersions', 'v2-draft'), { productId: 'prod-pub', version: '2.0.0', published: true }));
    });

    await check('Enquiry validation enforces schema, email, type, and status=new', async () => {
      await assertFails(setDoc(doc(anonDb, 'enquiries', 'bad-1'), { type: 'general', name: 'A', email: 'bad', message: 'short', status: 'new' }));
      await assertFails(setDoc(doc(anonDb, 'enquiries', 'bad-type'), {
        type: 'invalid_type', name: 'Alice', email: 'alice@example.com', topic: 'web',
        message: 'Valid length message for enquiry.', contactMethod: null, contactHandle: null, scope: null,
        status: 'new', createdAt: '2026-01-01'
      }));
      await assertFails(setDoc(doc(anonDb, 'enquiries', 'bad-2'), {
        type: 'general', name: 'Alice', email: 'alice@example.com', topic: 'web',
        message: 'Valid length message for enquiry.', contactMethod: null, contactHandle: null, scope: null,
        status: 'quoted', createdAt: '2026-01-01'
      }));
      await assertSucceeds(setDoc(doc(anonDb, 'enquiries', 'good-1'), {
        type: 'general', name: 'Alice Driver', email: 'alice@example.com', topic: 'web',
        message: 'Looking for a custom motorsport website build.', contactMethod: null, contactHandle: null, scope: null,
        status: 'new', createdAt: '2026-01-01'
      }));
      await assertFails(getDoc(doc(aliceDb, 'enquiries', 'good-1')));
      await assertSucceeds(getDoc(doc(adminDb, 'enquiries', 'good-1')));
    });

    await check('siteContent allows public read and admin-only write', async () => {
      await assertSucceeds(setDoc(doc(adminDb, 'siteContent', 'banner'), { text: 'Welcome' }));
      await assertSucceeds(getDoc(doc(anonDb, 'siteContent', 'banner')));
      await assertFails(setDoc(doc(aliceDb, 'siteContent', 'banner'), { text: 'Hacked' }));
    });

    await check('Support-ticket ownership & status enforced', async () => {
      await assertFails(setDoc(doc(aliceDb, 'supportTickets', 't-spoof'), {
        uid: 'bob', productId: 'prod-pub', subject: 'Spoofed', message: 'Trying to impersonate Bob', status: 'open', createdAt: '2026-01-01'
      }));
      await assertFails(setDoc(doc(aliceDb, 'supportTickets', 't-badstatus'), {
        uid: 'alice', productId: 'prod-pub', subject: 'Bad status', message: 'Trying to self-resolve', status: 'resolved', createdAt: '2026-01-01'
      }));
      await assertSucceeds(setDoc(doc(aliceDb, 'supportTickets', 't-alice'), {
        uid: 'alice', productId: 'prod-pub', subject: 'Overlay help', message: 'Need help positioning relative widget', status: 'open', createdAt: '2026-01-01'
      }));
      await assertSucceeds(getDoc(doc(aliceDb, 'supportTickets', 't-alice')));
      await assertFails(updateDoc(doc(aliceDb, 'supportTickets', 't-alice'), { status: 'resolved' }));
      await assertSucceeds(updateDoc(doc(adminDb, 'supportTickets', 't-alice'), { status: 'resolved' }));
    });

    await check('Firestore default-deny blocks unknown collections', async () => {
      await assertFails(getDoc(doc(aliceDb, 'secretCollection', 'doc1')));
      await assertFails(setDoc(doc(aliceDb, 'secretCollection', 'doc1'), { foo: 'bar' }));
    });

    // Storage Emulator Tests
    const anonStorage = testEnv.unauthenticatedContext().storage();
    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const adminStorage = testEnv.authenticatedContext('admin1', { admin: true }).storage();

    await check('Storage: private product binaries cannot be read, uploaded, or deleted by customers', async () => {
      await assertSucceeds(uploadString(ref(adminStorage, 'products/prod-pub/release.zip'), 'binary-payload'));
      await assertFails(getBytes(ref(anonStorage, 'products/prod-pub/release.zip')));
      await assertFails(getBytes(ref(aliceStorage, 'products/prod-pub/release.zip')));
      await assertFails(uploadString(ref(aliceStorage, 'products/prod-pub/release.zip'), 'tamper'));
      await assertFails(deleteObject(ref(aliceStorage, 'products/prod-pub/release.zip')));
    });

    await check('Storage: public-assets allows public read, admin image-only write, and denies unmatched paths', async () => {
      await assertSucceeds(uploadString(ref(adminStorage, 'public-assets/hero.webp'), 'img-bytes', 'raw', { contentType: 'image/webp' }));
      await assertFails(uploadString(ref(adminStorage, 'public-assets/bad.exe'), 'exe-bytes', 'raw', { contentType: 'application/octet-stream' }));
      await assertFails(uploadString(ref(aliceStorage, 'public-assets/user.webp'), 'img-bytes', 'raw', { contentType: 'image/webp' }));
      await assertSucceeds(getBytes(ref(anonStorage, 'public-assets/hero.webp')));
      await assertFails(uploadString(ref(adminStorage, 'unknown-bucket-path/file.txt'), 'data'));
      await assertFails(getBytes(ref(aliceStorage, 'unknown-bucket-path/file.txt')));
    });

    results.forEach((line) => console.log(line));
    console.log(`ALL ${results.length} FIRESTORE & STORAGE EMULATOR SECURITY TESTS PASSED.`);
  } finally {
    await testEnv.cleanup();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
