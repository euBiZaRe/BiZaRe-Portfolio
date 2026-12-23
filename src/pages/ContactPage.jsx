import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import SeoHead from '../components/layout/SeoHead';
import { submitEnquiry } from '../services/backend';

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', topic: '', message: '', honeypot: '' });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState(null);

  const validate = () => {
    const next = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      next.name = 'Please enter your name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      next.email = 'Please enter a valid email address.';
    }
    if (!form.topic) {
      next.topic = 'Please select an enquiry category.';
    }
    if (!form.message.trim() || form.message.trim().length < 15) {
      next.message = 'Please enter at least 15 characters describing your enquiry.';
    }
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.honeypot) return;

    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setSubmitResult(null);
    try {
      const res = await submitEnquiry({
        type: 'general',
        name: form.name,
        email: form.email,
        topic: form.topic,
        message: form.message
      });
      setSubmitResult(res);
      if (res.persisted) {
        setForm({ name: '', email: '', topic: '', message: '', honeypot: '' });
      }
    } catch (err) {
      setSubmitResult({
        persisted: false,
        error: err?.message || 'Unable to submit enquiry right now.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="Contact & Enquiries — Web Development & Digital Store | BiZaRe"
        description="Get in touch with BiZaRe for bespoke website builds, custom web applications, or digital product support."
      />

      <section className="u-hero-band" aria-labelledby="contact-page-title">
        <div className="container">
          <span className="u-eyebrow">Enquiries &amp; Collaborations</span>
          <h1 id="contact-page-title" className="u-page-title">Get in Touch</h1>
          <p className="u-lead">
            Enquire about website development, bespoke quotations, custom software builds, or digital store support.
          </p>
        </div>
      </section>

      <section className="u-section" aria-labelledby="contact-form-heading">
        <div className="container">
          <div style={{ display: 'grid', gap: '2rem', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="u-card" style={{ padding: '1.5rem', borderColor: 'var(--lime-border)' }}>
                <span className="u-badge u-badge--lime" style={{ width: 'fit-content', marginBottom: '0.75rem' }}>Direct Channels</span>
                <h2 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.5rem' }}>Looking for a Website Quote?</h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: '1rem' }}>
                  Use the interactive Service Configurator to estimate pages, features, and timeline, then submit your brief.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <Link to="/services" className="u-btn u-btn--purple u-btn--sm">Open Quote Configurator</Link>
                  <a href="https://www.instagram.com/iibizare" target="_blank" rel="noopener noreferrer" className="u-btn u-btn--ghost u-btn--sm">
                    DM @iibizare
                  </a>
                </div>
              </div>

              <div className="u-notice" role="note">
                <strong>Backend Persistence Note:</strong> Enquiries write to Supabase PostgreSQL (<code>enquiries</code>) when configured in <code>.env.local</code>. Without Supabase configured, validation runs locally and no record is falsely marked as saved.
              </div>
            </div>

            <div className="u-form-card">
              <h2 id="contact-form-heading" style={{ fontSize: 'var(--text-2xl)', marginBottom: '1rem' }}>Send an Enquiry</h2>

              {submitResult && (
                <div
                  role="status"
                  style={{
                    padding: '1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: submitResult.persisted ? 'var(--status-success-bg)' : 'var(--status-warning-bg)',
                    border: `1px solid ${submitResult.persisted ? 'var(--status-success)' : 'var(--status-warning)'}`,
                    marginBottom: '1.25rem',
                    fontSize: 'var(--text-sm)'
                  }}
                >
                  {submitResult.persisted ? (
                    <>
                      <strong>Enquiry received:</strong> Your message has been saved{submitResult.id ? <> (reference <code>{submitResult.id}</code>)</> : ''}.
                    </>
                  ) : (
                    <>
                      <strong>Validation passed — Backend Not Connected:</strong> {submitResult.error || submitResult.reason}
                    </>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate>
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="c-hp">Leave blank</label>
                  <input
                    id="c-hp"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={form.honeypot}
                    onChange={(e) => setForm({ ...form, honeypot: e.target.value })}
                  />
                </div>

                <div className="u-field">
                  <label className="u-label" htmlFor="c-name">Your Name</label>
                  <input
                    id="c-name"
                    type="text"
                    className="u-input"
                    value={form.name}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'c-name-err' : undefined}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                  {errors.name && <p id="c-name-err" className="u-error" role="alert">{errors.name}</p>}
                </div>

                <div className="u-field">
                  <label className="u-label" htmlFor="c-email">Email Address</label>
                  <input
                    id="c-email"
                    type="email"
                    className="u-input"
                    value={form.email}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? 'c-email-err' : undefined}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                  {errors.email && <p id="c-email-err" className="u-error" role="alert">{errors.email}</p>}
                </div>

                <div className="u-field">
                  <label className="u-label" htmlFor="c-topic">Enquiry Category</label>
                  <select
                    id="c-topic"
                    className="u-input"
                    value={form.topic}
                    aria-invalid={Boolean(errors.topic)}
                    aria-describedby={errors.topic ? 'c-topic-err' : undefined}
                    onChange={(e) => setForm({ ...form, topic: e.target.value })}
                  >
                    <option value="">Select a category...</option>
                    <option value="web">Website / Web Application Development</option>
                    <option value="quote">Bespoke Project Quotation</option>
                    <option value="store">Digital Store &amp; Product Support</option>
                    <option value="general">General Business Enquiry</option>
                  </select>
                  {errors.topic && <p id="c-topic-err" className="u-error" role="alert">{errors.topic}</p>}
                </div>

                <div className="u-field">
                  <label className="u-label" htmlFor="c-msg">Message Details</label>
                  <textarea
                    id="c-msg"
                    rows={5}
                    className="u-input"
                    value={form.message}
                    aria-invalid={Boolean(errors.message)}
                    aria-describedby={errors.message ? 'c-msg-err' : undefined}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                  />
                  {errors.message && <p id="c-msg-err" className="u-error" role="alert">{errors.message}</p>}
                </div>

                <button type="submit" disabled={submitting} className="u-btn u-btn--lime" style={{ width: '100%' }}>
                  {submitting ? 'Submitting...' : 'Send Enquiry'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
