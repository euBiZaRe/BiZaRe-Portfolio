import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, LogOut, MessageSquare } from 'lucide-react';
import SeoHead from '../components/layout/SeoHead';
import ResponsivePicture from '../components/ui/ResponsivePicture';
import { useAuth } from '../contexts/AuthContext';
import {
  createBillingPortalSession,
  fetchCustomerDashboardData,
  fetchTicketMessages,
  manageSubscription,
  replySupportTicket,
  submitSupportTicket,
  triggerAuthenticatedDownload
} from '../services/backend';
import { formatStorePriceGbp } from '../data/store';

const TABS = [
  { id: 'library', label: 'My Products' },
  { id: 'subscriptions', label: 'My Subscriptions' },
  { id: 'orders', label: 'Billing & History' },
  { id: 'licences', label: 'Licences & Updates' },
  { id: 'support', label: 'Support Requests' }
];

export default function AccountPage() {
  const [activeTab, setActiveTab] = useState('library');
  const { user, isSupabaseConfigured, isDemoSession, logout } = useAuth();
  const [dashboard, setDashboard] = useState({
    configured: false,
    entitlements: [],
    orders: [],
    licences: [],
    supportTickets: [],
    subscriptions: [],
    invoices: []
  });
  const [subBusyId, setSubBusyId] = useState('');
  const [subFeedback, setSubFeedback] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');
  const [downloadFeedback, setDownloadFeedback] = useState(null);
  const [downloadingId, setDownloadingId] = useState('');

  const [ticketForm, setTicketForm] = useState({ productId: '', subject: '', message: '' });
  const [ticketStatus, setTicketStatus] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [ticketMessages, setTicketMessages] = useState([]);
  const [replyText, setReplyText] = useState('');

  const refreshDashboard = async () => {
    if (!user || !isSupabaseConfigured || !user.id) return;
    setLoadingData(true);
    setDataError('');
    try {
      const res = await fetchCustomerDashboardData(user.id);
      setDashboard(res);
    } catch (err) {
      setDataError(err?.message || 'Unable to load customer records.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    refreshDashboard();
  }, [user?.id, isSupabaseConfigured]);

  const handleDownload = async (productId, productTitle) => {
    setDownloadingId(productId);
    setDownloadFeedback(null);
    try {
      const res = await triggerAuthenticatedDownload(productId);
      setDownloadFeedback({
        type: 'success',
        message: `Signed download started for ${productTitle || res.fileName} (${res.version || 'latest'}, expires in ${res.expiresInSeconds || 60}s).`
      });
    } catch (err) {
      setDownloadFeedback({
        type: 'error',
        message: err?.message || 'Failed to generate signed download URL.'
      });
    } finally {
      setDownloadingId('');
    }
  };

  const handleOpenBillingPortal = async () => {
    setSubBusyId('portal');
    setSubFeedback(null);
    try {
      const res = await createBillingPortalSession();
      if (res?.url) window.location.assign(res.url);
    } catch (err) {
      setSubFeedback({ type: 'error', message: err?.message || 'Billing portal unavailable.' });
    } finally {
      setSubBusyId('');
    }
  };

  const handleManageSubscription = async (subId, action) => {
    setSubBusyId(subId);
    setSubFeedback(null);
    try {
      await manageSubscription(subId, action);
      setSubFeedback({
        type: 'success',
        message: action === 'cancel_at_period_end'
          ? 'Subscription scheduled to cancel at the end of the current billing period.'
          : 'Subscription reactivated.'
      });
      await refreshDashboard();
    } catch (err) {
      setSubFeedback({ type: 'error', message: err?.message || 'Unable to update subscription.' });
    } finally {
      setSubBusyId('');
    }
  };

  const handleTicketSubmit = async (e) => {
    e.preventDefault();
    setTicketStatus('');
    if (!isSupabaseConfigured || !user || !user.id) {
      setTicketStatus('Backend not connected: support tickets will persist once Supabase is configured.');
      return;
    }
    try {
      const res = await submitSupportTicket(user.id, {
        productId: ticketForm.productId || null,
        subject: ticketForm.subject,
        message: ticketForm.message
      });
      if (res.persisted) {
        setTicketStatus('Support ticket submitted.');
        setTicketForm({ productId: '', subject: '', message: '' });
        await refreshDashboard();
      }
    } catch (err) {
      setTicketStatus(err?.message || 'Failed to submit support ticket.');
    }
  };

  const handleSelectTicket = async (ticketId) => {
    if (selectedTicketId === ticketId) {
      setSelectedTicketId('');
      setTicketMessages([]);
      return;
    }
    setSelectedTicketId(ticketId);
    try {
      const msgs = await fetchTicketMessages(ticketId);
      setTicketMessages(msgs);
    } catch {
      setTicketMessages([]);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedTicketId || !user?.id || !replyText.trim()) return;
    try {
      await replySupportTicket(selectedTicketId, user.id, replyText, false);
      setReplyText('');
      const msgs = await fetchTicketMessages(selectedTicketId);
      setTicketMessages(msgs);
    } catch (err) {
      setTicketStatus(err?.message || 'Unable to send reply.');
    }
  };

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="Customer Account & Library | BiZaRe"
        description="Manage your BiZaRe digital product library, purchase history, licence keys, updates, and support requests."
      />

      <section className="u-hero-band" aria-labelledby="account-page-title">
        <div className="container">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
            <div>
              <span className="u-eyebrow">Customer Account</span>
              <h1 id="account-page-title" className="u-page-title">Customer Dashboard</h1>
              <p className="u-lead">
                Signed in as <strong>{user?.user_metadata?.display_name || user?.email}</strong>
                {isDemoSession && ' (Dev-Only Mock Session)'}.
              </p>
            </div>
            <button type="button" onClick={logout} className="u-btn u-btn--ghost u-btn--sm">
              <LogOut size={16} aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </section>

      <section className="u-section" aria-labelledby="account-tabs-heading">
        <div className="container">
          {!isSupabaseConfigured && (
            <div className="u-notice" role="note" style={{ marginBottom: '1.5rem' }}>
              <strong>Local Preview Mode:</strong> No dedicated BiZaRe Supabase project is connected yet. Entitlements, orders, licences, signed downloads, and support tickets will populate automatically once Supabase Auth, PostgreSQL RLS, and Edge Functions are configured.
            </div>
          )}

          {dataError && (
            <div className="u-notice u-notice--warn" role="alert" style={{ marginBottom: '1.5rem' }}>
              {dataError}
            </div>
          )}

          <h2 id="account-tabs-heading" className="sr-only">Account Sections</h2>

          <div className="u-filter-bar">
            <div className="u-filter-group" role="tablist" aria-label="Account dashboard sections">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className="u-filter-btn"
                  aria-selected={activeTab === t.id}
                  aria-pressed={activeTab === t.id}
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="u-card" style={{ padding: '1.5rem' }}>
            {loadingData ? (
              <p style={{ color: 'var(--text-secondary)' }} role="status">Loading account records...</p>
            ) : activeTab === 'library' ? (
              <div>
                <h3 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.75rem' }}>Product Library &amp; Secure Downloads</h3>
                {downloadFeedback && (
                  <div
                    className={`u-notice ${downloadFeedback.type === 'error' ? 'u-notice--warn' : ''}`}
                    role={downloadFeedback.type === 'error' ? 'alert' : 'status'}
                    style={{ marginBottom: '1rem' }}
                  >
                    {downloadFeedback.message}
                  </div>
                )}
                {dashboard.entitlements.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', marginBottom: '1rem' }}>
                    No active product entitlements found. Claimed free products and Stripe purchases appear here with short-lived signed download links.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: '1rem', marginBottom: '1.25rem' }}>
                    {dashboard.entitlements.map((ent) => {
                      const prod = ent.product;
                      const active = ent.status === 'active';
                      return (
                        <div
                          key={ent.id}
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '1rem',
                            padding: '1rem',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 'var(--radius-md)'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            {prod?.heroImage && (
                              <div style={{ width: '88px', height: '56px', overflow: 'hidden', borderRadius: 'var(--radius-sm)', flexShrink: 0 }}>
                                <ResponsivePicture src={prod.heroImage} alt={prod.title} />
                              </div>
                            )}
                            <div>
                              <strong>{prod?.title || ent.product_id}</strong>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.35rem' }}>
                                <span className={`u-badge ${active ? 'u-badge--lime' : 'u-badge--warn'}`}>{ent.status}</span>
                                <span className="u-badge u-badge--purple">{ent.grant_type}</span>
                                {prod?.latestVersion && <span className="u-badge">{prod.latestVersion}</span>}
                              </div>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            {prod?.slug && (
                              <Link to={`/store/${prod.slug}`} className="u-btn u-btn--ghost u-btn--sm">
                                Details
                              </Link>
                            )}
                            {active && (
                              <button
                                type="button"
                                className="u-btn u-btn--lime u-btn--sm"
                                disabled={downloadingId === ent.product_id}
                                onClick={() => handleDownload(ent.product_id, prod?.title)}
                              >
                                <Download size={14} aria-hidden="true" />
                                <span>{downloadingId === ent.product_id ? 'Signing…' : 'Download'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <Link to="/store" className="u-btn u-btn--lime u-btn--sm">Browse Storefront</Link>
              </div>
            ) : activeTab === 'subscriptions' ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
                  <h3 style={{ fontSize: 'var(--text-xl)' }}>My Subscriptions</h3>
                  <button
                    type="button"
                    className="u-btn u-btn--ghost u-btn--sm"
                    disabled={subBusyId === 'portal'}
                    onClick={handleOpenBillingPortal}
                  >
                    {subBusyId === 'portal' ? 'Opening Portal…' : 'Open Stripe Billing Portal'}
                  </button>
                </div>
                {subFeedback && (
                  <div className={`u-notice ${subFeedback.type === 'error' ? 'u-notice--warn' : ''}`} role="status" style={{ marginBottom: '1rem' }}>
                    {subFeedback.message}
                  </div>
                )}
                {dashboard.subscriptions.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                    No active or past subscriptions found. Monthly and annual iRacing software plans appear here.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: '0.85rem' }}>
                    {dashboard.subscriptions.map((sub) => (
                      <div key={sub.id} style={{ padding: '1rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                          <div>
                            <strong>{sub.product?.title || 'Subscription'}</strong>
                            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                              Plan: {sub.plan?.name || sub.billing_interval} ({sub.billing_interval === 'year' ? 'Annual' : 'Monthly'})
                              {sub.plan?.price_pence ? ` · ${formatStorePriceGbp(sub.plan.price_pence, false)}/${sub.billing_interval}` : ''}
                            </div>
                            {sub.current_period_end && (
                              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                                {sub.cancel_at_period_end ? 'Access ends:' : 'Next billing date:'}{' '}
                                {new Date(sub.current_period_end).toLocaleDateString('en-GB')}
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            <span className={`u-badge ${sub.status === 'active' || sub.status === 'trialing' ? 'u-badge--lime' : 'u-badge--warn'}`}>
                              {sub.status}{sub.cancel_at_period_end ? ' (cancels at period end)' : ''}
                            </span>
                            {(sub.status === 'active' || sub.status === 'trialing') && !sub.cancel_at_period_end && (
                              <button
                                type="button"
                                className="u-btn u-btn--ghost u-btn--sm"
                                disabled={subBusyId === sub.id}
                                onClick={() => handleManageSubscription(sub.id, 'cancel_at_period_end')}
                              >
                                Cancel at Period End
                              </button>
                            )}
                            {sub.cancel_at_period_end && sub.status === 'active' && (
                              <button
                                type="button"
                                className="u-btn u-btn--lime u-btn--sm"
                                disabled={subBusyId === sub.id}
                                onClick={() => handleManageSubscription(sub.id, 'reactivate')}
                              >
                                Reactivate
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : activeTab === 'orders' ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <h3 style={{ fontSize: 'var(--text-xl)' }}>Billing &amp; Purchase History</h3>
                  <button
                    type="button"
                    className="u-btn u-btn--ghost u-btn--sm"
                    disabled={subBusyId === 'portal'}
                    onClick={handleOpenBillingPortal}
                  >
                    Manage Payment Methods
                  </button>
                </div>
                {subFeedback && (
                  <div className={`u-notice ${subFeedback.type === 'error' ? 'u-notice--warn' : ''}`} role="status" style={{ marginBottom: '1rem' }}>
                    {subFeedback.message}
                  </div>
                )}
                {dashboard.orders.length === 0 && dashboard.invoices.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                    No orders or subscription invoices recorded yet. Completed Stripe Checkout sessions appear here once webhook verification succeeds.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gap: '1.25rem' }}>
                    {dashboard.orders.length > 0 && (
                      <ul style={{ display: 'grid', gap: '0.75rem' }}>
                        {dashboard.orders.map((ord) => {
                          const productTitles = (ord.items || [])
                            .map((item) => item.product?.title || item.product_id)
                            .filter(Boolean)
                            .join(', ');
                          return (
                            <li key={ord.id} style={{ padding: '0.95rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                                <div>
                                  <strong>{productTitles || `Order ${ord.id.slice(0, 8)}`}</strong>
                                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                                    Ref: <span style={{ fontFamily: 'var(--font-mono)' }}>{ord.id.slice(0, 8)}</span> ·{' '}
                                    {new Date(ord.created_at).toLocaleString('en-GB')}
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                  <span>{formatStorePriceGbp(ord.total_pence, ord.total_pence === 0)} ({ord.currency})</span>
                                  <span className={`u-badge ${ord.status === 'paid' ? 'u-badge--lime' : ord.status === 'pending' ? 'u-badge--warn' : 'u-badge--purple'}`}>
                                    {ord.status}
                                  </span>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {dashboard.invoices.length > 0 && (
                      <div>
                        <h4 style={{ fontSize: 'var(--text-base)', marginBottom: '0.5rem' }}>Subscription Invoices</h4>
                        <ul style={{ display: 'grid', gap: '0.65rem' }}>
                          {dashboard.invoices.map((inv) => (
                            <li key={inv.id} style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                              <div>
                                <strong>{inv.subscription?.product?.title || 'Subscription Renewal'}</strong>
                                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                  {inv.stripe_invoice_id} · {new Date(inv.created_at).toLocaleString('en-GB')}
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                <span>{formatStorePriceGbp(inv.amount_paid_pence || inv.amount_due_pence, false)} ({inv.currency})</span>
                                <span className={`u-badge ${inv.status === 'paid' ? 'u-badge--lime' : 'u-badge--warn'}`}>{inv.status}</span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : activeTab === 'licences' ? (
              <div>
                <h3 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.75rem' }}>Licences &amp; Product Updates</h3>
                {dashboard.licences.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                    No active licence keys issued yet. Desktop applications requiring a licence will display your key and status here.
                  </p>
                ) : (
                  <ul style={{ display: 'grid', gap: '0.75rem' }}>
                    {dashboard.licences.map((lic) => (
                      <li key={lic.id} style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                          <div>
                            <strong>{lic.product?.title || lic.product_id}</strong>
                            <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--lime)', marginTop: '0.25rem' }}>
                              {lic.licence_key}
                            </p>
                          </div>
                          <span className={`u-badge ${lic.status === 'active' ? 'u-badge--lime' : 'u-badge--warn'}`}>
                            {lic.status}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '1.75rem' }}>
                <div>
                  <h3 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.75rem' }}>Your Support Tickets</h3>
                  {dashboard.supportTickets.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                      You have not submitted any support requests yet.
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.75rem' }}>
                      {dashboard.supportTickets.map((ticket) => (
                        <div key={ticket.id} style={{ padding: '0.9rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div>
                              <strong>{ticket.subject}</strong>
                              {ticket.product?.title && (
                                <span style={{ marginLeft: '0.5rem', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                  ({ticket.product.title})
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span className="u-badge u-badge--purple">{ticket.status}</span>
                              <button
                                type="button"
                                className="u-btn u-btn--ghost u-btn--sm"
                                onClick={() => handleSelectTicket(ticket.id)}
                              >
                                <MessageSquare size={14} aria-hidden="true" />
                                <span>{selectedTicketId === ticket.id ? 'Hide Thread' : 'View Thread'}</span>
                              </button>
                            </div>
                          </div>

                          {selectedTicketId === ticket.id && (
                            <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-subtle)' }}>
                              <div style={{ display: 'grid', gap: '0.5rem', marginBottom: '0.85rem' }}>
                                {ticketMessages.map((m) => (
                                  <div
                                    key={m.id}
                                    style={{
                                      padding: '0.6rem 0.8rem',
                                      borderRadius: 'var(--radius-sm)',
                                      background: m.is_admin_reply ? 'rgba(139, 92, 246, 0.14)' : 'rgba(255, 255, 255, 0.04)'
                                    }}
                                  >
                                    <div style={{ fontSize: 'var(--text-xs)', color: m.is_admin_reply ? 'var(--lime)' : 'var(--text-muted)', marginBottom: '0.2rem' }}>
                                      {m.is_admin_reply ? 'BiZaRe Support' : 'You'} — {new Date(m.created_at).toLocaleString('en-GB')}
                                    </div>
                                    <p style={{ fontSize: 'var(--text-sm)' }}>{m.body}</p>
                                  </div>
                                ))}
                              </div>
                              <form onSubmit={handleSendReply} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <input
                                  type="text"
                                  className="u-input"
                                  placeholder="Write a reply..."
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                  required
                                  style={{ flex: '1 1 240px' }}
                                />
                                <button type="submit" className="u-btn u-btn--lime u-btn--sm">Send Reply</button>
                              </form>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 style={{ fontSize: 'var(--text-xl)', marginBottom: '0.75rem' }}>New Support Request</h3>
                  {ticketStatus && (
                    <div className="u-notice" role="status" style={{ marginBottom: '1rem' }}>
                      {ticketStatus}
                    </div>
                  )}
                  <form onSubmit={handleTicketSubmit} style={{ maxWidth: '520px' }}>
                    {dashboard.entitlements.length > 0 && (
                      <div className="u-field">
                        <label className="u-label" htmlFor="ticket-product">Related Product (Optional)</label>
                        <select
                          id="ticket-product"
                          className="u-input"
                          value={ticketForm.productId}
                          onChange={(e) => setTicketForm({ ...ticketForm, productId: e.target.value })}
                        >
                          <option value="">General Account / Store Support</option>
                          {dashboard.entitlements.map((ent) => (
                            <option key={ent.product_id} value={ent.product_id}>
                              {ent.product?.title || ent.product_id}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="u-field">
                      <label className="u-label" htmlFor="ticket-subject">Subject</label>
                      <input
                        id="ticket-subject"
                        type="text"
                        className="u-input"
                        required
                        minLength={3}
                        value={ticketForm.subject}
                        onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                      />
                    </div>
                    <div className="u-field">
                      <label className="u-label" htmlFor="ticket-msg">Details</label>
                      <textarea
                        id="ticket-msg"
                        rows={4}
                        className="u-input"
                        required
                        minLength={10}
                        value={ticketForm.message}
                        onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
                      />
                    </div>
                    <button type="submit" className="u-btn u-btn--purple u-btn--sm">
                      Submit Support Request
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
