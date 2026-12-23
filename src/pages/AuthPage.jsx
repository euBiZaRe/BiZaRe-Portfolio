import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import SeoHead from '../components/layout/SeoHead';
import { useAuth } from '../contexts/AuthContext';

export default function AuthPage({ initialMode = 'login' }) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const {
    user,
    isSupabaseConfigured,
    login,
    register,
    resetPassword,
    enterDevPreviewCustomer
  } = useAuth();

  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = location.state?.from || '/account';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });

    if (!isSupabaseConfigured) {
      setFeedback({
        type: 'info',
        text: 'Supabase Authentication is not configured in .env.local yet. Configure a dedicated BiZaRe Supabase project or local Supabase CLI stack to authenticate.'
      });
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register({ email, password, displayName: name });
        navigate(redirectTarget);
      } else if (mode === 'login') {
        await login({ email, password });
        navigate(redirectTarget);
      } else {
        await resetPassword(email);
        setFeedback({
          type: 'success',
          text: 'If an account exists for that email, a password reset link has been sent.'
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Authentication request failed.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title={`${mode === 'register' ? 'Create Account' : mode === 'reset' ? 'Reset Password' : 'Sign In'} | BiZaRe`}
        description="Customer account portal for BiZaRe Digital Store: library, downloads, licences, and support."
      />

      <section className="u-section" aria-labelledby="auth-page-title">
        <div className="container" style={{ maxWidth: '520px' }}>
          <div className="u-form-card">
            <span className="u-eyebrow">Customer Portal Foundation</span>
            <h1 id="auth-page-title" style={{ fontSize: 'var(--text-3xl)', marginBottom: '0.5rem' }}>
              {mode === 'register' ? 'Create Customer Account' : mode === 'reset' ? 'Reset Password' : 'Sign In to BiZaRe'}
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: '1.25rem' }}>
              Access your purchased products, free claims, licence keys, updates, and support requests.
            </p>

            {user && (
              <div className="u-notice" role="status" style={{ marginBottom: '1rem' }}>
                Signed in as <strong>{user.email}</strong>.{' '}
                <Link to="/account" style={{ color: 'var(--lime)', textDecoration: 'underline' }}>Go to Dashboard →</Link>
              </div>
            )}

            <div className="u-filter-group" role="tablist" aria-label="Authentication modes" style={{ marginBottom: '1.5rem' }}>
              <button type="button" className="u-filter-btn" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>
                Login
              </button>
              <button type="button" className="u-filter-btn" aria-pressed={mode === 'register'} onClick={() => setMode('register')}>
                Register
              </button>
              <button type="button" className="u-filter-btn" aria-pressed={mode === 'reset'} onClick={() => setMode('reset')}>
                Reset Password
              </button>
            </div>

            {feedback.text && (
              <div
                className="u-notice"
                role="alert"
                style={{
                  marginBottom: '1.25rem',
                  borderColor: feedback.type === 'error' ? 'var(--status-error)' : 'var(--primary-border)',
                  backgroundColor: feedback.type === 'error' ? 'var(--status-error-bg)' : 'var(--primary-dim)'
                }}
              >
                {feedback.text}
              </div>
            )}

            <form onSubmit={handleSubmit}>
              {mode === 'register' && (
                <div className="u-field">
                  <label className="u-label" htmlFor="auth-name">Display Name</label>
                  <input id="auth-name" type="text" className="u-input" required value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              )}

              <div className="u-field">
                <label className="u-label" htmlFor="auth-email">Email Address</label>
                <input id="auth-email" type="email" className="u-input" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>

              {mode !== 'reset' && (
                <div className="u-field">
                  <label className="u-label" htmlFor="auth-pass">Password</label>
                  <input id="auth-pass" type="password" className="u-input" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
              )}

              <button type="submit" disabled={submitting} className="u-btn u-btn--lime" style={{ width: '100%' }}>
                {submitting
                  ? 'Processing...'
                  : mode === 'register'
                    ? 'Create Account'
                    : mode === 'reset'
                      ? 'Send Reset Link'
                      : 'Sign In'}
              </button>
            </form>

            {import.meta.env.DEV && !isSupabaseConfigured && (
              <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  className="u-btn u-btn--ghost u-btn--sm"
                  style={{ width: '100%' }}
                  onClick={() => {
                    enterDevPreviewCustomer();
                    navigate('/account');
                  }}
                >
                  Enter Dev-Only Mock Customer Preview (Non-Admin)
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
