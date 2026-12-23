import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SeoHead from '../components/layout/SeoHead';
import ResponsivePicture from '../components/ui/ResponsivePicture';
import { storeCategories, formatStorePriceGbp, STORE_CURRENCY } from '../data/store';
import { fetchProductCategories, fetchStoreProducts } from '../services/backend';

export default function StorePage() {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [priceFilter, setPriceFilter] = useState('all');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState(storeCategories);
  const [dataSource, setDataSource] = useState('loading');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCatalogue = async () => {
    setLoading(true);
    setError('');
    try {
      const [prodRes, catRes] = await Promise.all([
        fetchStoreProducts(),
        fetchProductCategories()
      ]);
      setProducts(prodRes.products || []);
      setDataSource(prodRes.source || 'supabase');
      if (catRes.categories && catRes.categories.length > 0) {
        setCategories(catRes.categories);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load storefront catalogue.');
      setDataSource('error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalogue();
  }, []);

  const filtered = products.filter((p) => {
    const catOk = selectedCategory === 'all' || p.category === selectedCategory;
    const hasSubs = Array.isArray(p.subscriptionPlans) && p.subscriptionPlans.length > 0;
    const priceOk =
      priceFilter === 'all' ||
      (priceFilter === 'free' && p.isFree) ||
      (priceFilter === 'one_time' && !p.isFree && p.pricePence > 0) ||
      (priceFilter === 'subscription' && (hasSubs || p.billingModel === 'subscription'));
    return catOk && priceOk;
  });

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="iRacing Overlays, Telemetry Tools & Digital Store | BiZaRe"
        description="Browse free, one-time, and subscription iRacing OBS overlays, telemetry software, fuel calculators, and endurance racing apps from BiZaRe."
      />

      <section className="u-hero-band" aria-labelledby="store-page-title">
        <div className="container">
          <span className="u-eyebrow">iRacing Tools &amp; Overlays • Digital Storefront</span>
          <h1 id="store-page-title" className="u-page-title">iRacing Overlays, Telemetry &amp; Racing Software</h1>
          <p className="u-lead">
            OBS overlays, live telemetry suites, fuel calculators, endurance apps, and custom utilities engineered by BiZaRe. All storefront prices are denominated in <strong>{STORE_CURRENCY} (£)</strong>.
          </p>
        </div>
      </section>

      <section className="u-section" aria-labelledby="store-catalogue-heading">
        <div className="container">
          {dataSource === 'demo' && (
            <div className="u-notice" role="note" style={{ marginBottom: '1.5rem' }}>
              <strong>Development Demo Mode:</strong> Supabase is not configured in this environment, so development demo products are displayed.
            </div>
          )}

          {dataSource === 'supabase' && (
            <div className="u-notice" role="note" style={{ marginBottom: '1.5rem' }}>
              <strong>Digital Storefront (GBP):</strong> All prices are denominated in GBP (£). Claim free utilities or subscribe/purchase for instant access and signed downloads in your Account Library.
            </div>
          )}

          <h2 id="store-catalogue-heading" className="sr-only">Store Product Catalogue</h2>

          <div className="u-filter-bar">
            <div className="u-filter-group" role="group" aria-label="Filter store products by category">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className="u-filter-btn"
                  aria-pressed={selectedCategory === cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                >
                  {selectedCategory === cat.id ? `✓ ${cat.label}` : cat.label}
                </button>
              ))}
            </div>

            <div className="u-filter-group" role="group" aria-label="Filter by pricing model">
              {[
                { id: 'all', label: 'All Plans' },
                { id: 'free', label: 'Free' },
                { id: 'one_time', label: 'One-Time' },
                { id: 'subscription', label: 'Subscription' }
              ].map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  className="u-filter-btn"
                  aria-pressed={priceFilter === tier.id}
                  onClick={() => setPriceFilter(tier.id)}
                >
                  {priceFilter === tier.id ? `✓ ${tier.label}` : tier.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="u-card" style={{ padding: '2rem', textAlign: 'center' }} role="status">
              <p className="u-card__desc">Loading storefront catalogue…</p>
            </div>
          ) : error ? (
            <div className="u-notice u-notice--warn" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <span>{error}</span>
              <button type="button" className="u-btn u-btn--ghost u-btn--sm" onClick={loadCatalogue}>
                Retry
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="u-card" style={{ padding: '2rem', textAlign: 'center' }}>
              <h3 className="u-card__title">No Matching Products</h3>
              <p className="u-card__desc">No published products match the selected filters.</p>
              <button
                type="button"
                className="u-btn u-btn--ghost u-btn--sm"
                style={{ marginTop: '1rem' }}
                onClick={() => {
                  setSelectedCategory('all');
                  setPriceFilter('all');
                }}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="u-grid u-grid--2">
              {filtered.map((product) => (
                <article key={product.id} className="u-card">
                  <div className="u-card__media">
                    <ResponsivePicture src={product.heroImage} alt={product.title} />
                  </div>
                  <div className="u-card__body">
                    <div className="u-card__meta">
                      <span className="u-badge u-badge--purple">{product.categoryLabel}</span>
                      <span className={`u-badge ${product.isFree ? 'u-badge--lime' : 'u-badge--warn'}`}>
                        {product.subscriptionPlans?.length > 0
                          ? `From ${formatStorePriceGbp(product.subscriptionPlans[0].price_pence, false)}/${product.subscriptionPlans[0].billing_interval}`
                          : formatStorePriceGbp(product.pricePence, product.isFree)}
                        {dataSource === 'demo' && !product.isFree ? ' (Demo)' : ''}
                      </span>
                      <span className="u-badge">
                        {product.releaseStatus === 'in_development'
                          ? 'In Development'
                          : product.releaseStatus === 'coming_soon'
                            ? 'Coming Soon'
                            : product.latestVersion}
                      </span>
                    </div>
                    <h3 className="u-card__title">{product.title}</h3>
                    <p className="u-card__desc">{product.summary}</p>
                    <div className="u-card__footer">
                      <Link to={`/store/${product.slug}`} className="u-btn u-btn--lime u-btn--sm">
                        View Details &amp; Changelog
                      </Link>
                      <Link to="/account" className="u-btn u-btn--ghost u-btn--sm">
                        Customer Library
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
