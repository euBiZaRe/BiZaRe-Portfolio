import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { XCircle } from 'lucide-react';
import SeoHead from '../components/layout/SeoHead';

export default function CheckoutCancelPage() {
  const [searchParams] = useSearchParams();
  const productSlug = searchParams.get('product') || '';
  const orderId = searchParams.get('order_id') || '';

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="Checkout Cancelled — BiZaRe Digital Store"
        description="Your Stripe Checkout session was cancelled and no payment was taken."
      />

      <section className="u-hero-band" aria-labelledby="checkout-cancel-title">
        <div className="container" style={{ maxWidth: '720px' }}>
          <span className="u-eyebrow">Stripe Checkout Cancelled</span>
          <h1 id="checkout-cancel-title" className="u-page-title">Checkout Cancelled</h1>

          <div className="u-card" style={{ padding: '1.75rem', marginTop: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--status-warning)', marginBottom: '0.75rem' }}>
              <XCircle size={22} aria-hidden="true" />
              <strong>No Payment Taken</strong>
            </div>
            <p className="u-card__desc" style={{ marginBottom: '1rem' }}>
              Your Stripe Checkout session was cancelled before payment completed. No charges were made and no product entitlement has been granted.
            </p>
            {orderId && (
              <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
                Order Reference: {orderId} (unpaid)
              </p>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <Link to={productSlug ? `/store/${productSlug}` : '/store'} className="u-btn u-btn--lime u-btn--sm">
                Return to {productSlug ? 'Product Page' : 'Storefront'}
              </Link>
              <Link to="/account" className="u-btn u-btn--ghost u-btn--sm">
                View Account
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
