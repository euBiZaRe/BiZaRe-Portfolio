import React, { useState, useEffect } from 'react';
import { Menu, X, Briefcase, User } from 'lucide-react';
import { useLocation, Link } from 'react-router-dom';

const NAV_LINKS = [
  { name: 'Home', to: '/' },
  { name: 'Web Development', to: '/services' },
  { name: 'Portfolio', to: '/portfolio' },
  { name: 'Digital Store', to: '/store' },
  { name: 'Contact', to: '/contact' }
];

const Navbar = ({ cartCount, onCartOpen, currency, onCurrencyChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape' && isOpen) setIsOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  return (
    <header className={`navbar ${scrolled ? 'scrolled' : ''}`}>
      <div className="container nav-content" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
        <Link to="/" className="logo" aria-label="BiZaRe — Home" style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-grid',
              placeItems: 'center',
              width: '34px',
              height: '34px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-graphite)',
              border: '1px solid var(--lime-border)',
              color: 'var(--lime)',
              fontFamily: 'var(--font-heading)',
              fontWeight: 800,
              fontSize: '0.9rem'
            }}
          >
            BZ
          </span>
          <span className="logo-text" style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, color: 'var(--text-main)' }}>
            BiZa<span style={{ color: 'var(--lime)' }}>Re</span>
          </span>
        </Link>

        {/* Desktop Links */}
        <nav aria-label="Primary navigation" className="u-nav-desktop">
          <ul className="nav-links desktop" style={{ gap: '16px' }}>
            {NAV_LINKS.map((link) => {
              const active = location.pathname === link.to || (link.to !== '/' && location.pathname.startsWith(link.to + '/'));
              return (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    aria-current={active ? 'page' : undefined}
                    style={{
                      color: active ? 'var(--text-main)' : 'var(--text-secondary)',
                      fontWeight: active ? 700 : 500,
                      fontSize: '0.86rem',
                      whiteSpace: 'nowrap',
                      borderBottom: active ? '2px solid var(--lime)' : '2px solid transparent',
                      paddingBottom: '4px'
                    }}
                  >
                    {link.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Actions: Currency, ScopeBoard, Account & Mobile Menu */}
        <div className="u-nav-actions">
          <label htmlFor="currency-select" className="sr-only">Currency</label>
          <select
            id="currency-select"
            value={currency}
            onChange={(e) => onCurrencyChange(e.target.value)}
            aria-label="Select pricing currency"
            className="u-currency-select"
          >
            <option value="USD">USD $</option>
            <option value="GBP">GBP £</option>
            <option value="EUR">EUR €</option>
            <option value="AUD">AUD A$</option>
            <option value="CAD">CAD C$</option>
          </select>

          <button
            type="button"
            onClick={onCartOpen}
            aria-label="Open Project Scope Board"
            title="View Project Brief"
            className="u-icon-btn"
          >
            <Briefcase size={16} aria-hidden="true" />
            {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
          </button>

          <Link
            to="/account"
            aria-label="Customer Account"
            title="Customer Account"
            className="u-icon-btn"
          >
            <User size={16} aria-hidden="true" />
          </Link>

          <button
            type="button"
            className="u-nav-mobile-btn"
            onClick={() => setIsOpen(!isOpen)}
            aria-expanded={isOpen}
            aria-controls="mobile-primary-nav"
            aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {isOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      <div id="mobile-primary-nav" className={`mobile-nav ${isOpen ? 'open' : ''}`}>
        <ul>
          {NAV_LINKS.map((link) => {
            const active = location.pathname === link.to;
            return (
              <li key={link.to}>
                <Link
                  to={link.to}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setIsOpen(false)}
                  style={{
                    color: active ? 'var(--lime)' : 'var(--text-secondary)',
                    fontWeight: active ? 700 : 500,
                    fontSize: '1.05rem'
                  }}
                >
                  {link.name}
                </Link>
              </li>
            );
          })}
          <li>
            <Link to="/socials" onClick={() => setIsOpen(false)} style={{ color: 'var(--text-secondary)' }}>Socials</Link>
          </li>
          <li>
            <Link to="/account" onClick={() => setIsOpen(false)} style={{ color: 'var(--accent)' }}>Account / Library</Link>
          </li>
        </ul>
      </div>
    </header>
  );
};

export default Navbar;
