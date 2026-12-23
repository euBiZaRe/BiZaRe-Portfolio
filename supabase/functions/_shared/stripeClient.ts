import Stripe from 'npm:stripe@17.5.0';

export const PINNED_STRIPE_SDK = 'npm:stripe@17.5.0';
export const stripeCryptoProvider = Stripe.createSubtleCryptoProvider();

export function getStripeWebhookSecret(): string {
  const secret = (Deno.env.get('STRIPE_WEBHOOK_SECRET') || '').trim();
  if (!secret) {
    throw Object.assign(new Error('STRIPE_WEBHOOK_SECRET is not configured.'), { status: 503 });
  }
  return secret;
}

export function getStripeTestClient(): Stripe {
  const key = (Deno.env.get('STRIPE_SECRET_KEY') || '').trim();
  if (!key) {
    throw Object.assign(
      new Error('Stripe test-mode secret key (STRIPE_SECRET_KEY) is not configured.'),
      { status: 503 }
    );
  }
  if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_')) {
    throw Object.assign(
      new Error('LIVE_STRIPE_KEY_FORBIDDEN: Only Stripe test-mode keys (sk_test_...) are permitted.'),
      { status: 500 }
    );
  }
  return new Stripe(key, {
    httpClient: Stripe.createFetchHttpClient()
  });
}

export function createStripeVerificationClient(): Stripe {
  return new Stripe('sk_test_webhook_verifier_only', {
    httpClient: Stripe.createFetchHttpClient()
  });
}
