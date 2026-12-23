import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import SeoHead from '../components/layout/SeoHead';
import { projects } from '../data/projects';

const TYPES = ['All', 'Website', 'Application'];

export default function PortfolioPage() {
  const [selectedType, setSelectedType] = useState('All');

  const filtered = selectedType === 'All'
    ? projects
    : projects.filter((p) => p.type === selectedType);

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="Portfolio & Case Studies — Websites & Software | BiZaRe"
        description="Explore BiZaRe's portfolio of production websites, desktop applications, and software engineering projects."
      />

      <section className="u-hero-band" aria-labelledby="portfolio-page-title">
        <div className="container">
          <span className="u-eyebrow">Case Studies &amp; Builds</span>
          <h1 id="portfolio-page-title" className="u-page-title">Portfolio &amp; Case Studies</h1>
          <p className="u-lead">
            Production websites, cross-platform desktop applications, and custom software engineering projects.
          </p>
        </div>
      </section>

      <section className="u-section" aria-labelledby="portfolio-grid-heading">
        <div className="container">
          <h2 id="portfolio-grid-heading" className="sr-only">Filterable Portfolio</h2>

          <div className="u-filter-bar">
            <div className="u-filter-group" role="group" aria-label="Filter projects by type">
              {TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="u-filter-btn"
                  aria-pressed={selectedType === t}
                  onClick={() => setSelectedType(t)}
                >
                  {selectedType === t ? `✓ ${t}` : t}
                </button>
              ))}
            </div>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
              Showing {filtered.length} of {projects.length} builds
            </span>
          </div>

          <div className="u-grid u-grid--3">
            {filtered.map((project) => (
              <article key={project.id} className="u-card">
                <div className="u-card__media">
                  <img src={project.image} alt={project.title} width="800" height="500" loading="lazy" />
                </div>
                <div className="u-card__body">
                  <div className="u-card__meta">
                    <span className="u-badge u-badge--purple">{project.type}</span>
                    {project.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="u-badge">{tag}</span>
                    ))}
                  </div>
                  <h3 className="u-card__title">{project.title}</h3>
                  <p className="u-card__desc">{project.description}</p>
                  <div className="u-card__footer">
                    <Link to={`/portfolio/${project.slug}`} className="u-btn u-btn--lime u-btn--sm">
                      Read Case Study
                    </Link>
                    {project.link && project.link !== '#' && (
                      <a
                        href={project.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="u-btn u-btn--ghost u-btn--sm"
                      >
                        Live / Release
                      </a>
                    )}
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
