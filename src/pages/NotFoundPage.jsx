import React from 'react';
import { Link } from 'react-router-dom';
import SeoHead from '../components/layout/SeoHead';

export default function NotFoundPage() {
  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="404 — Page Not Found | BiZaRe"
        description="The requested page could not be found on the BiZaRe platform."
      />
      <section className="u-section" aria-labelledby="notfound-title">
        <div className="container" style={{ textAlign: 'center', paddingBlock: '4rem' }}>
          <span className="u-eyebrow">Off-Track // Error 404</span>
          <div
            aria-hidden="true"
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(4rem, 12vw, 7.5rem)',
              fontWeight: 800,
              color: 'var(--lime)',
              lineHeight: 1,
              marginBottom: '1rem'
            }}
          >
            404
          </div>
          <h1 id="notfound-title" style={{ fontSize: 'var(--text-3xl)', marginBottom: '0.75rem' }}>
            Page Not Found
          </h1>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '50ch', marginInline: 'auto', marginBottom: '1.75rem' }}>
            The route you requested does not exist or has moved. Return to the main BiZaRe hub below.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.75rem' }}>
            <Link to="/" className="u-btn u-btn--lime">Homepage</Link>
            <Link to="/services" className="u-btn u-btn--purple">Web Development</Link>
            <Link to="/portfolio" className="u-btn u-btn--ghost">Portfolio</Link>
            <Link to="/store" className="u-btn u-btn--ghost">Digital Store</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
