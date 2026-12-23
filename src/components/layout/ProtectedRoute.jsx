import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export default function ProtectedRoute({ children, requireAdmin = false }) {
  const { user, isAdmin, loading, isSupabaseConfigured } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <main id="main-content" className="u-page">
        <div className="container" style={{ paddingBlock: '5rem', textAlign: 'center' }}>
          <p style={{ color: 'var(--text-secondary)' }}>Verifying session...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main id="main-content" className="u-page">
        <section className="u-section" aria-labelledby="auth-required-title">
          <div className="container" style={{ maxWidth: '620px' }}>
            <div className="u-card" style={{ padding: '2rem', borderColor: 'var(--primary-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <Lock size={22} color="var(--lime)" aria-hidden="true" />
                <h1 id="auth-required-title" style={{ fontSize: 'var(--text-2xl)' }}>
                  {requireAdmin ? 'Administrator Sign-In Required' : 'Sign In Required'}
                </h1>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: '1.25rem' }}>
                {requireAdmin
                  ? 'Access to the BiZaRe Admin Console requires an authenticated Supabase account with server-verified administrator role permissions.'
                  : 'Sign in to your BiZaRe customer account to view your product library, purchase history, licence keys, and support tickets.'}
              </p>
              {!isSupabaseConfigured && (
                <div className="u-notice" role="note" style={{ marginBottom: '1.25rem' }}>
                  <strong>Environment Status:</strong> No Supabase project is configured in <code>.env.local</code> yet.
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <Link to="/login" state={{ from: location.pathname }} className="u-btn u-btn--lime u-btn--sm">
                  Go to Sign In
                </Link>
                {!requireAdmin && (
                  <Link to="/register" className="u-btn u-btn--purple u-btn--sm">
                    Create Account
                  </Link>
                )}
                <Link to="/" className="u-btn u-btn--ghost u-btn--sm">
                  Return Home
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (requireAdmin && !isAdmin) {
    return (
      <main id="main-content" className="u-page">
        <section className="u-section" aria-labelledby="admin-denied-title">
          <div className="container" style={{ maxWidth: '620px' }}>
            <div className="u-card" style={{ padding: '2rem', borderColor: 'var(--status-error)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <ShieldAlert size={22} color="var(--status-error)" aria-hidden="true" />
                <h1 id="admin-denied-title" style={{ fontSize: 'var(--text-2xl)' }}>
                  403 — Unauthorised Access
                </h1>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: '1.25rem' }}>
                Your account (<code>{user.email}</code>) does not hold server-verified administrator role permissions.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <Link to="/account" className="u-btn u-btn--purple u-btn--sm">Customer Dashboard</Link>
                <Link to="/" className="u-btn u-btn--ghost u-btn--sm">Return Home</Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return children;
}
