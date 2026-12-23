import React from 'react';
import SeoHead from '../components/layout/SeoHead';
import { verifiedSocials } from '../data/socials';

export default function SocialsPage() {
  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="Socials — Instagram, TikTok, YouTube & Twitch | BiZaRe"
        description="Connect with BiZaRe on Instagram (@iibizare), TikTok (@baggedds3), YouTube (@swisbizare), and Twitch (iambizare)."
      />

      <section className="u-hero-band" aria-labelledby="socials-page-title">
        <div className="container">
          <span className="u-eyebrow">Official Social Directory</span>
          <h1 id="socials-page-title" className="u-page-title">Connect with BiZaRe</h1>
          <p className="u-lead">
            Follow verified BiZaRe channels for motorsport photography, real-life car builds, software showcases, and live sim racing streams.
          </p>
        </div>
      </section>

      <section className="u-section" aria-labelledby="socials-grid-heading">
        <div className="container">
          <h2 id="socials-grid-heading" className="sr-only">Verified Social Channels</h2>
          <div className="u-grid u-grid--2">
            {verifiedSocials.map((s) => (
              <article key={s.id} className="u-card" style={s.primary ? { borderColor: 'var(--lime-border)' } : undefined}>
                <div className="u-card__body">
                  <div className="u-card__meta">
                    <span className="u-badge u-badge--lime">Verified Profile</span>
                    <span className="u-badge u-badge--purple">{s.category}</span>
                  </div>
                  <h3 className="u-card__title">{s.platform}</h3>
                  <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-sm)', color: 'var(--lime)' }}>
                    {s.handle}
                  </p>
                  <p className="u-card__desc">{s.description}</p>
                  <div className="u-card__footer">
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="u-btn u-btn--purple u-btn--sm"
                    >
                      Open {s.platform} ({s.handle})
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
