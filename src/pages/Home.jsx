import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShoppingBag, Code2, Layers, ShieldCheck } from 'lucide-react';
import SeoHead from '../components/layout/SeoHead';
import Projects from '../components/Projects';
import InProgressProjects from '../components/InProgressProjects';
import ResponsivePicture from '../components/ui/ResponsivePicture';
import { storeProducts, formatStorePriceGbp } from '../data/store';
import { verifiedSocials } from '../data/socials';

export default function Home() {
  const featuredStore = storeProducts.slice(0, 3);

  return (
    <main id="main-content" className="u-page" style={{ paddingTop: 'var(--header-height)' }}>
      <SeoHead
        title="BiZaRe — Web Development Services & Digital Software Store"
        description="BiZaRe builds bespoke websites, custom web applications, and digital software products with transparent GBP pricing and secure delivery."
      />

      {/* Unified Hero */}
      <section className="u-hero-band" aria-labelledby="home-hero-title">
        <div className="container">
          <div style={{ display: 'grid', gap: '2.5rem', alignItems: 'center', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            <div>
              <span className="u-eyebrow">Web Development Studio • Digital Product Store</span>
              <h1 id="home-hero-title" className="u-page-title">
                Bespoke web platforms and precision <span style={{ color: 'var(--lime)' }}>digital tools.</span>
              </h1>
              <p className="u-lead" style={{ marginBottom: '1.75rem' }}>
                <strong>BiZaRe</strong> designs and engineers custom websites, full-stack web applications, and downloadable software tools with clean architecture and modern performance.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '2rem' }}>
                <Link to="/services" className="u-btn u-btn--purple">
                  <span>Web Development &amp; Quote</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link to="/store" className="u-btn u-btn--lime">
                  <span>Explore Digital Store</span>
                </Link>
                <Link to="/portfolio" className="u-btn u-btn--ghost">
                  <span>View Portfolio</span>
                </Link>
              </div>
              <div className="u-grid u-grid--2" style={{ gap: '0.75rem' }}>
                <Link to="/services" className="u-card" style={{ padding: '0.9rem 1rem', flexDirection: 'row', alignItems: 'center', gap: '0.75rem' }}>
                  <Code2 size={18} color="var(--accent)" aria-hidden="true" />
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>Web Dev &amp; Configurator</span>
                </Link>
                <Link to="/store" className="u-card" style={{ padding: '0.9rem 1rem', flexDirection: 'row', alignItems: 'center', gap: '0.75rem' }}>
                  <ShoppingBag size={18} color="var(--lime)" aria-hidden="true" />
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>Digital Product Store</span>
                </Link>
                <Link to="/portfolio" className="u-card" style={{ padding: '0.9rem 1rem', flexDirection: 'row', alignItems: 'center', gap: '0.75rem' }}>
                  <Layers size={18} color="var(--accent)" aria-hidden="true" />
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>Software Portfolio</span>
                </Link>
                <Link to="/account" className="u-card" style={{ padding: '0.9rem 1rem', flexDirection: 'row', alignItems: 'center', gap: '0.75rem' }}>
                  <ShieldCheck size={18} color="var(--lime)" aria-hidden="true" />
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>Customer Library</span>
                </Link>
              </div>
            </div>

            <div className="u-card" style={{ borderColor: 'var(--primary-border)' }}>
              <div className="u-card__media" style={{ aspectRatio: '16 / 10' }}>
                <img
                  src="/images/aerobyte_platform.png"
                  alt="BiZaRe web application and digital storefront showcase"
                  width="1200"
                  height="750"
                  loading="eager"
                />
              </div>
              <div className="u-card__body">
                <div className="u-card__meta">
                  <span className="u-badge u-badge--purple">Web Engineering</span>
                  <span className="u-badge u-badge--lime">Digital Storefront</span>
                </div>
                <h2 style={{ fontSize: 'var(--text-xl)' }}>From Custom Web Apps to Licensed Software</h2>
                <p className="u-card__desc">
                  Scope a bespoke website build with interactive previews, or claim and purchase digital tools with instant account library access.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Portfolio Showcase */}
      <Projects />

      {/* Live In-Progress Projects */}
      <InProgressProjects />

      {/* Digital Store Preview */}
      <section className="u-section u-section--alt" aria-labelledby="home-store-heading">
        <div className="container">
          <div className="u-section-head u-section-head--split">
            <div>
              <span className="u-eyebrow">iRacing Tools &amp; Overlays • Digital Store</span>
              <h2 id="home-store-heading" style={{ fontSize: 'var(--text-3xl)' }}>iRacing Overlays, Telemetry &amp; Racing Apps</h2>
              <p style={{ color: 'var(--text-secondary)', maxWidth: '60ch', marginTop: '0.4rem' }}>
                Free utilities, one-time licences, and subscription-ready OBS overlays, fuel strategy calculators, and endurance race engineering software.
              </p>
            </div>
            <Link to="/store" className="u-btn u-btn--lime">Browse Full Store</Link>
          </div>

          <div className="u-grid u-grid--3">
            {featuredStore.map((item) => (
              <article key={item.id} className="u-card">
                <div className="u-card__media">
                  <ResponsivePicture src={item.heroImage} alt={item.title} />
                </div>
                <div className="u-card__body">
                  <div className="u-card__meta">
                    <span className="u-badge u-badge--purple">{item.categoryLabel}</span>
                    <span className={`u-badge ${item.isFree ? 'u-badge--lime' : 'u-badge--warn'}`}>
                      {item.isFree ? 'Free' : `${formatStorePriceGbp(item.pricePence, item.isFree)} (Demo)`}
                    </span>
                  </div>
                  <h3 className="u-card__title">{item.title}</h3>
                  <p className="u-card__desc">{item.summary}</p>
                  <div className="u-card__footer">
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                      {item.latestVersion}
                    </span>
                    <Link to={`/store/${item.slug}`} className="u-btn u-btn--ghost u-btn--sm">View Product</Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Verified Socials & Enquiry CTA */}
      <section className="u-section" aria-labelledby="home-cta-heading">
        <div className="container">
          <div className="u-card" style={{ padding: 'clamp(1.5rem, 4vw, 2.5rem)', borderColor: 'var(--lime-border)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1.5rem' }}>
              <div>
                <span className="u-eyebrow">Start a Project</span>
                <h2 id="home-cta-heading" style={{ fontSize: 'var(--text-2xl)', marginBottom: '0.5rem' }}>
                  Ready to Build Your Next Web Platform?
                </h2>
                <p style={{ color: 'var(--text-secondary)', maxWidth: '58ch' }}>
                  Scope a website package, request a bespoke application quote, or reach out for digital product support.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
                {verifiedSocials.map((s) => (
                  <a
                    key={s.id}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="u-btn u-btn--ghost u-btn--sm"
                  >
                    {s.platform} ({s.handle})
                  </a>
                ))}
                <Link to="/services" className="u-btn u-btn--purple u-btn--sm">Quote Configurator</Link>
                <Link to="/contact" className="u-btn u-btn--lime u-btn--sm">Contact &amp; Enquiries</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
