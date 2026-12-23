import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, Download, CheckCircle2, Lock } from 'lucide-react';
import SeoHead from '../components/layout/SeoHead';
import ResponsivePicture from '../components/ui/ResponsivePicture';
import { formatStorePriceGbp } from '../data/store';
import { useAuth } from '../contexts/AuthContext';
import {
  claimFreeProduct,
  createCheckoutSession,
  fetchCustomerEntitlementForProduct,
  fetchProductBySlug,
  triggerAuthenticatedDownload
} from '../services/backend';

export default function ProductDetailsPage() {
  const { slug } = useParams();
  const { user, isAuthenticated } = useAuth();
  const [product, setProduct] = useState(null);
  const [dataSource, setDataSource] = useState('loading');
  const [loading, setLoading] = useState(true);
  const [entitlement, setEntitlement] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionStatus, setActionStatus] = useState(null);
  const [error, setError] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState('one_time');

  useEffect(() => {
    let active = true;
    const loadProduct = async () => {
      setLoading(true);
      setError('');
      setActionStatus(null);
      try {
        const res = await fetchProductBySlug(slug);
        if (!active) return;
        setProduct(res.product);
        setDataSource(res.source);
        if (res.product?.subscriptionPlans?.length > 0) {
          setSelectedPlanId(res.product.subscriptionPlans[0].id);
        } else {
          setSelectedPlanId('one_time');
        }
      } catch (err) {
        if (!active) return;
        setError(err?.message || 'Unable to load product details.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadProduct();
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    let active = true;
    const checkEntitlement = async () => {
      if (!isAuthenticated || !user?.id || !product?.id || dataSource !== 'supabase') {
        setEntitlement(null);
        return;
      }
      try {
        const ent = await fetchCustomerEntitlementForProduct(user.id, product.id);
        if (active) setEntitlement(ent);
      } catch {
        if (active) setEntitlement(null);
      }
    };
    checkEntitlement();
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id, product?.id, dataSource]);

  const handleClaimFree = async () => {
    if (!product?.id) return;
    setActionBusy(true);
    setActionStatus(null);
    try {
      const res = await claimFreeProduct(product.id);
      const ent = await fetchCustomerEntitlementForProduct(user.id, product.id);
      setEntitlement(ent || { id: res.entitlementId, status: 'active', grant_type: 'free_claim' });
      setActionStatus({
        type: 'success',
        message: res.alreadyOwned
          ? 'You already own this product. It is ready to download below or in your Account Library.'
          : 'Free product claimed! Added to your Account Library.'
      });
    } catch (err) {
      setActionStatus({
        type: 'error',
        message: err?.message || 'Failed to claim free product.'
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownload = async (versionId = null) => {
    if (!product?.id) return;
    setActionBusy(true);
    setActionStatus(null);
    try {
      const res = await triggerAuthenticatedDownload(product.id, versionId);
      setActionStatus({
        type: 'success',
        message: `Signed download started for ${res.fileName || product.title} (${res.version || product.latestVersion}, expires in ${res.expiresInSeconds || 60}s).`
      });
    } catch (err) {
      setActionStatus({
        type: 'error',
        message: err?.message || 'Unable to generate signed download URL.'
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handlePaidCheckout = async () => {
    if (!product?.id || actionBusy) return;
    setActionBusy(true);
    setActionStatus(null);
    try {
      const res = await createCheckoutSession({
        productId: product.id,
        slug: product.slug,
        planId: selectedPlanId !== 'one_time' ? selectedPlanId : undefined
      });
      if (!res?.url) {
        throw new Error('Checkout URL was not returned by the server.');
      }
      window.location.assign(res.url);
    } catch (err) {
      setActionStatus({
        type: 'error',
        message: err?.message || 'Unable to start Stripe Checkout session.'
      });
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <main id="main-content" className="u-page">
        <div className="container" style={{ paddingBlock: '5rem', textAlign: 'center' }} role="status">
          <p className="u-lead">Loading product details…</p>
        </div>
      </main>
    );
  }

  if (error || !product) {
    return (
      <main id="main-content" className="u-page">
        <div className="container" style={{ paddingBlock: '5rem', textAlign: 'center' }}>
          <h1 style={{ fontSize: 'var(--text-3xl)', marginBottom: '1rem' }}>
            {error ? 'Error Loading Product' : 'Product Not Found'}
          </h1>
          {error && <p className="u-lead" style={{ marginBottom: '1.5rem' }}>{error}</p>}
          <Link to="/store" className="u-btn u-btn--lime">Return to Store</Link>
        </div>
      </main>
    );
  }

  const plans = product.subscriptionPlans || [];
  const activePlan = plans.find((p) => p.id === selectedPlanId) || null;
  const isComingSoon = product.releaseStatus === 'coming_soon';

  const priceDisplay = product.isFree
    ? 'Free'
    : activePlan
      ? `${formatStorePriceGbp(activePlan.price_pence, false)} / ${activePlan.billing_interval}`
      : `${formatStorePriceGbp(product.pricePence, product.isFree)} GBP${dataSource === 'demo' ? ' (Demo)' : ''}`;

  const isOwned = Boolean(entitlement && entitlement.status === 'active');

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title={`${product.title} — BiZaRe Digital Store`}
        description={product.summary}
      />

      <section className="u-hero-band" aria-labelledby="product-title">
        <div className="container">
          <Link to="/store" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-secondary)', marginBottom: '1.25rem', fontSize: 'var(--text-sm)' }}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to Store</span>
          </Link>

          <div style={{ display: 'grid', gap: '2rem', alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.85rem' }}>
                <span className="u-badge u-badge--purple">{product.categoryLabel}</span>
                <span className={`u-badge ${product.isFree ? 'u-badge--lime' : 'u-badge--warn'}`}>{priceDisplay}</span>
                <span className="u-badge">
                  {product.releaseStatus === 'in_development'
                    ? 'In Development'
                    : product.releaseStatus === 'coming_soon'
                      ? 'Coming Soon'
                      : `Available (${product.latestVersion})`}
                </span>
                {product.minSupportedVersion && (
                  <span className="u-badge">Min: {product.minSupportedVersion}</span>
                )}
                {isOwned && (
                  <span className="u-badge u-badge--lime">Owned</span>
                )}
              </div>
              <h1 id="product-title" className="u-page-title">{product.title}</h1>
              <p className="u-lead" style={{ marginBottom: '1.25rem' }}>{product.description}</p>

              {!product.isFree && plans.length > 0 && !isOwned && (
                <div style={{ marginBottom: '1.25rem' }}>
                  <span style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Choose Plan (GBP)
                  </span>
                  <div className="u-filter-group" role="group" aria-label="Choose billing plan">
                    {plans.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        className="u-filter-btn"
                        aria-pressed={selectedPlanId === pl.id}
                        onClick={() => setSelectedPlanId(pl.id)}
                      >
                        {pl.tier_label} — {formatStorePriceGbp(pl.price_pence, false)}/{pl.billing_interval}
                      </button>
                    ))}
                    {product.pricePence > 0 && (
                      <button
                        type="button"
                        className="u-filter-btn"
                        aria-pressed={selectedPlanId === 'one_time'}
                        onClick={() => setSelectedPlanId('one_time')}
                      >
                        One-Time Licence — {formatStorePriceGbp(product.pricePence, false)}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                {isComingSoon ? (
                  <span className="u-badge u-badge--warn">Coming Soon — Not Yet Available</span>
                ) : dataSource === 'demo' ? (
                  <button
                    type="button"
                    className="u-btn u-btn--lime"
                    onClick={() =>
                      setActionStatus({
                        type: 'info',
                        message: 'Supabase is not configured in this environment. Configure local Supabase to claim and download products.'
                      })
                    }
                  >
                    <Download size={16} aria-hidden="true" />
                    <span>{product.isFree ? 'Claim Free Download (Demo)' : 'Purchase in GBP (Demo)'}</span>
                  </button>
                ) : isOwned ? (
                  <button
                    type="button"
                    className="u-btn u-btn--lime"
                    disabled={actionBusy}
                    onClick={() => handleDownload()}
                  >
                    <Download size={16} aria-hidden="true" />
                    <span>{actionBusy ? 'Preparing Signed URL…' : `Download ${product.latestVersion}`}</span>
                  </button>
                ) : product.isFree ? (
                  isAuthenticated ? (
                    <button
                      type="button"
                      className="u-btn u-btn--lime"
                      disabled={actionBusy}
                      onClick={handleClaimFree}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>{actionBusy ? 'Claiming…' : 'Claim Free Product'}</span>
                    </button>
                  ) : (
                    <Link to="/login" state={{ from: { pathname: `/store/${product.slug}` } }} className="u-btn u-btn--lime">
                      <Lock size={16} aria-hidden="true" />
                      <span>Sign in to Claim Free Product</span>
                    </Link>
                  )
                ) : isAuthenticated ? (
                  <button
                    type="button"
                    className="u-btn u-btn--purple"
                    disabled={actionBusy}
                    onClick={handlePaidCheckout}
                  >
                    <span>
                      {actionBusy
                        ? 'Redirecting to Stripe Checkout…'
                        : activePlan
                          ? `Subscribe (${formatStorePriceGbp(activePlan.price_pence, false)}/${activePlan.billing_interval})`
                          : `Buy for ${formatStorePriceGbp(product.pricePence, false)} GBP`}
                    </span>
                  </button>
                ) : (
                  <Link to="/login" state={{ from: { pathname: `/store/${product.slug}` } }} className="u-btn u-btn--purple">
                    <Lock size={16} aria-hidden="true" />
                    <span>
                      Sign in to {activePlan ? `Subscribe (${formatStorePriceGbp(activePlan.price_pence, false)}/${activePlan.billing_interval})` : `Buy (${formatStorePriceGbp(product.pricePence, false)} GBP)`}
                    </span>
                  </Link>
                )}
                <Link to="/account" className="u-btn u-btn--ghost">View Account Library</Link>
              </div>

              {actionStatus && (
                <div
                  className={`u-notice ${actionStatus.type === 'error' ? 'u-notice--warn' : ''}`}
                  role={actionStatus.type === 'error' ? 'alert' : 'status'}
                  style={{ marginTop: '1rem' }}
                >
                  {actionStatus.message}
                </div>
              )}
            </div>

            <div className="u-card">
              <div className="u-card__media">
                <ResponsivePicture src={product.heroImage} alt={product.title} eager />
              </div>
              <div className="u-card__body">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--lime)', fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                  <ShieldCheck size={18} aria-hidden="true" />
                  <span>Protected Signed Downloads</span>
                </div>
                <p className="u-card__desc">
                  Downloads are served from private Supabase Storage via short-lived (60s) server-verified signed URLs only after checking your active entitlement.
                </p>
                {product.fileMeta && (
                  <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                    Package: {product.fileMeta.fileName} ({product.fileMeta.sizeLabel})
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="u-section" aria-labelledby="product-specs-heading">
        <div className="container">
          <h2 id="product-specs-heading" className="sr-only">Screenshots, Requirements and Changelog</h2>
          <div className="u-grid u-grid--2">
            {(product.features?.length > 0 || product.compatibility?.length > 0) && (
              <div className="u-card">
                <div className="u-card__body">
                  <span className="u-badge u-badge--lime" style={{ width: 'fit-content' }}>Capabilities &amp; Compatibility</span>
                  <h3 className="u-card__title">Features &amp; iRacing Support</h3>
                  {product.features?.length > 0 && (
                    <ul style={{ display: 'grid', gap: '0.45rem', color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: '0.85rem' }}>
                      {product.features.map((f) => (
                        <li key={f}>✓ {f}</li>
                      ))}
                    </ul>
                  )}
                  {product.compatibility?.length > 0 && (
                    <ul style={{ display: 'grid', gap: '0.4rem', color: 'var(--text-muted)', fontSize: 'var(--text-xs)' }}>
                      {product.compatibility.map((c) => (
                        <li key={c}>• {c}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {product.installInstructions && (
              <div className="u-card">
                <div className="u-card__body">
                  <span className="u-badge u-badge--purple" style={{ width: 'fit-content' }}>Setup Guide</span>
                  <h3 className="u-card__title">Installation Instructions</h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                    {product.installInstructions}
                  </p>
                </div>
              </div>
            )}

            <div className="u-card">
              <div className="u-card__body">
                <span className="u-badge u-badge--purple" style={{ width: 'fit-content' }}>Environment</span>
                <h3 className="u-card__title">System Requirements</h3>
                <ul style={{ display: 'grid', gap: '0.5rem', color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                  {product.systemRequirements.map((req) => (
                    <li key={req}>• {req}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="u-card">
              <div className="u-card__body">
                <span className="u-badge u-badge--lime" style={{ width: 'fit-content' }}>Release History</span>
                <h3 className="u-card__title">Changelog</h3>
                <div style={{ display: 'grid', gap: '0.85rem' }}>
                  {product.changelog.length === 0 ? (
                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
                      Initial release metadata will appear here once versions are published.
                    </p>
                  ) : (
                    product.changelog.map((entry) => (
                      <div key={entry.version} style={{ borderLeft: '2px solid var(--primary)', paddingLeft: '0.75rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--lime)' }}>
                            {entry.version}{entry.date ? ` — ${entry.date}` : ''}
                          </strong>
                          {isOwned && entry.id && dataSource === 'supabase' && (
                            <button
                              type="button"
                              className="u-btn u-btn--ghost u-btn--sm"
                              disabled={actionBusy}
                              onClick={() => handleDownload(entry.id)}
                            >
                              Download {entry.version}
                            </button>
                          )}
                        </div>
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                          {Array.isArray(entry.notes) ? entry.notes.join(' ') : entry.notes}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {product.screenshots && product.screenshots.length > 0 && (
            <div style={{ marginTop: '2.5rem' }}>
              <h3 style={{ fontSize: 'var(--text-2xl)', marginBottom: '1.25rem' }}>Product Screenshots</h3>
              <div className="u-grid u-grid--3">
                {product.screenshots.map((shot, idx) => (
                  <div key={shot} className="u-card">
                    <div className="u-card__media">
                      <ResponsivePicture src={shot} alt={`${product.title} screenshot ${idx + 1}`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
