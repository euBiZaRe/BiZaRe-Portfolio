import React from 'react';
import { Link } from 'react-router-dom';
import SeoHead from '../components/layout/SeoHead';
import About from '../components/About';

export default function AboutPage() {
  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="About BiZaRe — Web Development Studio & Digital Software"
        description="Learn about Matty (BiZaRe): full-stack web developer and digital software engineer building custom platforms and tools."
      />

      <section className="u-hero-band" aria-labelledby="about-page-title">
        <div className="container">
          <span className="u-eyebrow">Studio Identity</span>
          <h1 id="about-page-title" className="u-page-title">About BiZaRe</h1>
          <p className="u-lead">
            Independent web engineering, full-stack application development, and downloadable digital software built with clean architecture and modern performance.
          </p>
        </div>
      </section>

      {/* Retained About Component with Matty's real developer story & skills */}
      <About />

      <section className="u-section u-section--alt" aria-labelledby="about-pillars-heading">
        <div className="container">
          <div className="u-section-head">
            <span className="u-eyebrow u-eyebrow--purple">Core Focus</span>
            <h2 id="about-pillars-heading" style={{ fontSize: 'var(--text-3xl)' }}>Web Development, Software &amp; Digital Store</h2>
          </div>

          <div className="u-grid u-grid--3">
            <article className="u-card">
              <div className="u-card__body">
                <span className="u-badge u-badge--purple">Web Engineering</span>
                <h3 className="u-card__title">Websites &amp; Web Apps</h3>
                <p className="u-card__desc">
                  Fixed-price launch packages and bespoke full-stack applications with interactive scope planning.
                </p>
                <div className="u-card__footer">
                  <Link to="/services" className="u-btn u-btn--ghost u-btn--sm">Web Development</Link>
                </div>
              </div>
            </article>

            <article className="u-card">
              <div className="u-card__body">
                <span className="u-badge u-badge--lime">Case Studies</span>
                <h3 className="u-card__title">Software Portfolio</h3>
                <p className="u-card__desc">
                  Cross-platform desktop applications, e-commerce platforms, and custom engineering builds.
                </p>
                <div className="u-card__footer">
                  <Link to="/portfolio" className="u-btn u-btn--ghost u-btn--sm">View Portfolio</Link>
                </div>
              </div>
            </article>

            <article className="u-card">
              <div className="u-card__body">
                <span className="u-badge u-badge--purple">Digital Products</span>
                <h3 className="u-card__title">Digital Storefront</h3>
                <p className="u-card__desc">
                  Free and paid software utilities with customer library access, licensing, and signed downloads.
                </p>
                <div className="u-card__footer">
                  <Link to="/store" className="u-btn u-btn--ghost u-btn--sm">Open Digital Store</Link>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>
    </main>
  );
}
