import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, AlertTriangle, RefreshCw } from 'lucide-react';
import SeoHead from '../components/layout/SeoHead';
import { useAuth } from '../contexts/AuthContext';
import { fetchOrderStatusForUser } from '../services/backend';
import { formatStorePriceGbp } from '../data/store';

export default function CheckoutSuccessPage() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id') || '';
  const orderId = searchParams.get('order_id') || '';
  const mode = searchParams.get('mode') || 'payment';
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState(null);
  const [entitlement, setEntitlement] = useState(null);
  const [error, setError] = useState('');

  const loadOrder = useCallback(async () => {
    if (!user?.id || (!orderId && !sessionId)) {
      setLoading(false);
      return;
    }
    setError('');
    try {
      if (mode === 'subscription') {
        const { fetchCustomerDashboardData } = await import('../services/backend');
        const dash = await fetchCustomerDashboardData(user.id);
        const activeSub = (dash.subscriptions || []).find((s) => s.status === 'active' || s.status === 'trialing') || null;
        if (activeSub) {
          setOrder({
            id: activeSub.id,
            status: 'paid',
            total_pence: activeSub.plan?.price_pence || 0,
            currency: 'GBP',
            items: [{ product: activeSub.product }]
          });
          setEntitlement(
            (dash.entitlements || []).find((e) => e.product_id === activeSub.product_id && e.status === 'active') || null
          );
        }
      } else {
        const res = await fetchOrderStatusForUser({ orderId, sessionId, userId: user.id });
        setOrder(res.order);
        setEntitlement(res.entitlement);
      }
    } catch (err) {
      setError(err?.message || 'Unable to verify order status.');
    } finally {
      setLoading(false);
    }
  }, [user?.id, orderId, sessionId, mode]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  // Poll briefly while webhook completes if order is still pending
  useEffect(() => {
    if (!order || order.status !== 'pending') return undefined;
    const timer = setInterval(() => {
      loadOrder();
    }, 2500);
    return () => clearInterval(timer);
  }, [order?.status, loadOrder]);

  const product = order?.items?.[0]?.product;
  const isConfirmedPaid = order?.status === 'paid' && entitlement?.status === 'active';
  const isPending = order?.status === 'pending' || (order?.status === 'paid' && !entitlement);

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="Checkout Status — BiZaRe Digital Store"
        description="Server-verified Stripe Checkout order confirmation and product entitlement status."
      />

      <section className="u-hero-band" aria-labelledby="checkout-success-title">
        <div className="container" style={{ maxWidth: '720px' }}>
          <span className="u-eyebrow">Stripe Checkout Return</span>
          <h1 id="checkout-success-title" className="u-page-title">
            {loading
              ? 'Verifying Payment Status…'
              : isConfirmedPaid
                ? 'Payment Confirmed'
                : isPending
                  ? 'Payment Processing'
                  : 'Order Not Confirmed'}
          </h1>

          <div className="u-card" style={{ padding: '1.75rem', marginTop: '1.5rem' }}>
            {loading ? (
              <p className="u-card__desc" role="status">Checking authoritative order status in Supabase…</p>
            ) : error ? (
              <div className="u-notice u-notice--warn" role="alert">
                {error}
              </div>
            ) : !order ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--status-warning)', marginBottom: '0.75rem' }}>
                  <AlertTriangle size={20} aria-hidden="true" />
                  <strong>Order Record Not Found</strong>
                </div>
                <p className="u-card__desc" style={{ marginBottom: '1.25rem' }}>
                  We could not locate a matching order on your account. Redirecting back from Stripe alone does not grant access without a verified webhook record.
                </p>
                <Link to="/store" className="u-btn u-btn--ghost u-btn--sm">Return to Store</Link>
              </div>
            ) : isConfirmedPaid ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--lime)', marginBottom: '0.75rem' }}>
                  <CheckCircle2 size={22} aria-hidden="true" />
                  <strong>Confirmed &amp; Added to Your Library</strong>
                </div>
                <p className="u-card__desc" style={{ marginBottom: '1rem' }}>
                  Your payment of <strong>{formatStorePriceGbp(order.total_pence, false)} ({order.currency})</strong> for{' '}
                  <strong>{product?.title || 'your product'}</strong> has been verified by our webhook and your entitlement is active.
                </p>
                <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
                  Order Reference: {order.id}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <Link to="/account" className="u-btn u-btn--lime u-btn--sm">
                    Open Product Library &amp; Download
                  </Link>
                  {product?.slug && (
                    <Link to={`/store/${product.slug}`} className="u-btn u-btn--ghost u-btn--sm">
                      View Product Page
                    </Link>
                  )}
                </div>
              </div>
            ) : isPending ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--status-warning)', marginBottom: '0.75rem' }}>
                  <Clock size={20} aria-hidden="true" />
                  <strong>Awaiting Webhook Confirmation</strong>
                </div>
                <p className="u-card__desc" style={{ marginBottom: '1.25rem' }}>
                  Stripe has returned you to BiZaRe, and we are waiting for the signed Stripe webhook to confirm payment settlement before activating your entitlement.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <button type="button" className="u-btn u-btn--lime u-btn--sm" onClick={loadOrder}>
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>Check Status Again</span>
                  </button>
                  <Link to="/account" className="u-btn u-btn--ghost u-btn--sm">Go to Account</Link>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--status-error)', marginBottom: '0.75rem' }}>
                  <AlertTriangle size={20} aria-hidden="true" />
                  <strong>Order Status: {order.status}</strong>
                </div>
                <p className="u-card__desc" style={{ marginBottom: '1.25rem' }}>
                  This order was not completed or confirmed as paid, so no product entitlement has been granted.
                </p>
                <Link to={product?.slug ? `/store/${product.slug}` : '/store'} className="u-btn u-btn--ghost u-btn--sm">
                  Return to Product
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
