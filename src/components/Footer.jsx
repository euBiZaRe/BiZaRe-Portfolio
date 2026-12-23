import React from 'react';
import { Link } from 'react-router-dom';
import { verifiedSocials } from '../data/socials';

const Footer = () => {
  return (
    <footer className="footer" style={{ backgroundColor: 'var(--bg-elevated)', borderTop: '1px solid var(--border)' }}>
      <div className="container">
        <div
          className="footer-content"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '2.5rem'
          }}
        >
          <div className="footer-brand">
            <Link to="/" className="logo-text" style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: '1.25rem' }}>
              BiZa<span style={{ color: 'var(--lime)' }}>Re</span>
            </Link>
            <p style={{ marginTop: '0.75rem', color: 'var(--text-muted)', fontSize: '0.9rem', maxWidth: '38ch' }}>
              Independent web development studio and digital software storefront.
            </p>
          </div>

          <div className="footer-links">
            <h4>Web Development &amp; Store</h4>
            <ul>
              <li><Link to="/services">Web Development</Link></li>
              <li><Link to="/store">Digital Store</Link></li>
              <li><Link to="/portfolio">Portfolio</Link></li>
              <li><Link to="/contact">Contact &amp; Enquiries</Link></li>
            </ul>
          </div>

          <div className="footer-links">
            <h4>Customer Portal</h4>
            <ul>
              <li><Link to="/account">Customer Account</Link></li>
              <li><Link to="/login">Sign In</Link></li>
              <li><Link to="/register">Create Account</Link></li>
              <li><Link to="/socials">Social Channels</Link></li>
            </ul>
          </div>

          <div className="footer-links">
            <h4>Verified Socials</h4>
            <ul>
              {verifiedSocials.map((s) => (
                <li key={s.id}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.platform} ({s.handle})
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="footer-bottom" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '1rem' }}>
          <p>&copy; {new Date().getFullYear()} BiZaRe. All rights reserved.</p>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Unified React + Vite Platform (Staging / Consolidation Build)
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
