import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, ShieldCheck, Package, Layers, ShoppingCart,
  Users, KeyRound, Mail, LifeBuoy, FileText, UserCheck, Settings, RefreshCw, CreditCard
} from 'lucide-react';
import SeoHead from '../components/layout/SeoHead';
import { useAuth } from '../contexts/AuthContext';
import { formatStorePriceGbp } from '../data/store';
import {
  adminCreateProduct,
  adminManageEntitlement,
  adminManageSubscriptionPlan,
  adminUpdateEnquiryStatus,
  adminUpdateProduct,
  adminUpdateSiteContent,
  adminUpdateTicketStatus,
  adminUploadProductVersion,
  fetchAdminDashboardData,
  fetchTicketMessages,
  manageSubscription,
  replySupportTicket
} from '../services/backend';

const ADMIN_MODULES = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'versions', label: 'Product Versions', icon: Layers },
  { id: 'subscriptions', label: 'Subscriptions & Plans', icon: CreditCard },
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'entitlements', label: 'Entitlements', icon: KeyRound },
  { id: 'enquiries', label: 'Enquiries', icon: Mail },
  { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy },
  { id: 'site-content', label: 'Site Content', icon: FileText },
  { id: 'admin-users', label: 'Admin Users & Audit', icon: UserCheck },
  { id: 'settings', label: 'System Settings', icon: Settings }
];

export default function AdminPage() {
  const [selectedModule, setSelectedModule] = useState('dashboard');
  const { user, isSupabaseConfigured } = useAuth();
  const [data, setData] = useState({
    configured: false,
    categories: [],
    products: [],
    subscriptionPlans: [],
    subscriptions: [],
    profiles: [],
    entitlements: [],
    orders: [],
    enquiries: [],
    supportTickets: [],
    siteContent: [],
    auditLogs: []
  });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);

  // Create Product form
  const [newProd, setNewProd] = useState({
    title: '',
    slug: '',
    categoryId: '',
    summary: '',
    description: '',
    isFree: true,
    pricePence: 0,
    requiresLicence: false,
    published: false
  });

  // Upload Version form
  const [versionForm, setVersionForm] = useState({
    productId: '',
    version: 'v1.0.0',
    changelog: '',
    published: true,
    file: null
  });

  // Entitlement form
  const [entForm, setEntForm] = useState({
    action: 'grant',
    userEmail: '',
    productId: '',
    grantType: 'admin_grant',
    reason: ''
  });

  // Support ticket thread state
  const [activeTicketId, setActiveTicketId] = useState('');
  const [ticketMessages, setTicketMessages] = useState([]);
  const [adminReply, setAdminReply] = useState('');

  // Site Content editor
  const [contentKey, setContentKey] = useState('store_settings');
  const [contentJson, setContentJson] = useState('{\n  "currency": "GBP"\n}');

  // Subscription Plan form
  const [planForm, setPlanForm] = useState({
    productId: '',
    slug: '',
    name: '',
    tierLabel: 'Pro Monthly',
    billingInterval: 'month',
    pricePence: 499,
    stripePriceId: ''
  });

  const loadAdminData = async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    try {
      const res = await fetchAdminDashboardData();
      setData(res);
      if (res.products.length > 0 && !versionForm.productId) {
        setVersionForm((prev) => ({ ...prev, productId: res.products[0].id }));
        setEntForm((prev) => ({ ...prev, productId: res.products[0].id }));
        setPlanForm((prev) => ({ ...prev, productId: res.products[0].id }));
      }
      if (res.categories.length > 0 && !newProd.categoryId) {
        setNewProd((prev) => ({ ...prev, categoryId: res.categories[0].id }));
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to load admin dashboard data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [isSupabaseConfigured]);

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await adminCreateProduct({
        ...newProd,
        pricePence: newProd.isFree ? 0 : Number(newProd.pricePence)
      });
      setFeedback({ type: 'success', message: `Created product "${newProd.title}".` });
      setNewProd({
        title: '',
        slug: '',
        categoryId: data.categories[0]?.id || '',
        summary: '',
        description: '',
        isFree: true,
        pricePence: 0,
        requiresLicence: false,
        published: false
      });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to create product.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePublish = async (prod) => {
    setBusy(true);
    setFeedback(null);
    try {
      await adminUpdateProduct({ id: prod.id, published: !prod.published });
      setFeedback({ type: 'success', message: `${prod.title} is now ${!prod.published ? 'published' : 'unpublished'}.` });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to update product.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadVersion = async (e) => {
    e.preventDefault();
    if (!versionForm.file || !versionForm.productId) {
      setFeedback({ type: 'error', message: 'Please select a product and a release archive file.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('productId', versionForm.productId);
      fd.append('version', versionForm.version);
      fd.append('changelog', versionForm.changelog);
      fd.append('published', String(versionForm.published));
      fd.append('file', versionForm.file);
      const res = await adminUploadProductVersion(fd);
      setFeedback({
        type: 'success',
        message: `Uploaded ${res.version?.version || versionForm.version} (${res.version?.file_name || 'archive'}) to private storage.`
      });
      setVersionForm((prev) => ({ ...prev, changelog: '', file: null }));
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to upload product version.' });
    } finally {
      setBusy(false);
    }
  };

  const handleManageEntitlement = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminManageEntitlement(entForm);
      setFeedback({
        type: 'success',
        message: `Entitlement ${res.action}ed (${res.status}).${res.licenceKey ? ` Licence: ${res.licenceKey}` : ''}`
      });
      setEntForm((prev) => ({ ...prev, reason: '' }));
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to manage entitlement.' });
    } finally {
      setBusy(false);
    }
  };

  const handleEnquiryStatus = async (enquiryId, status) => {
    setBusy(true);
    setFeedback(null);
    try {
      await adminUpdateEnquiryStatus(enquiryId, status);
      setFeedback({ type: 'success', message: `Enquiry updated to "${status}".` });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to update enquiry status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenTicket = async (ticketId) => {
    if (activeTicketId === ticketId) {
      setActiveTicketId('');
      setTicketMessages([]);
      return;
    }
    setActiveTicketId(ticketId);
    try {
      const msgs = await fetchTicketMessages(ticketId);
      setTicketMessages(msgs);
    } catch {
      setTicketMessages([]);
    }
  };

  const handleAdminTicketReply = async (e) => {
    e.preventDefault();
    if (!activeTicketId || !user?.id || !adminReply.trim()) return;
    setBusy(true);
    try {
      await replySupportTicket(activeTicketId, user.id, adminReply, true);
      setAdminReply('');
      const msgs = await fetchTicketMessages(activeTicketId);
      setTicketMessages(msgs);
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to send admin reply.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTicketStatus = async (ticketId, status) => {
    setBusy(true);
    try {
      await adminUpdateTicketStatus(ticketId, status);
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Failed to update ticket status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSiteContent = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const parsed = JSON.parse(contentJson);
      await adminUpdateSiteContent(contentKey, parsed, user?.id);
      setFeedback({ type: 'success', message: `Saved site_content key "${contentKey}".` });
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'error', message: err?.message || 'Invalid JSON or save error.' });
    } finally {
      setBusy(false);
    }
  };

  const active = ADMIN_MODULES.find((m) => m.id === selectedModule) || ADMIN_MODULES[0];
  const profileMap = new Map(data.profiles.map((p) => [p.id, p]));

  return (
    <main id="main-content" className="u-page">
      <SeoHead
        title="Administration Console | BiZaRe"
        description="Role-protected administration console for BiZaRe products, orders, enquiries, and site content."
      />

      <section className="u-hero-band" aria-labelledby="admin-page-title">
        <div className="container">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
            <div>
              <span className="u-eyebrow u-eyebrow--purple">Admin Console (PostgreSQL RLS + Role Protected)</span>
              <h1 id="admin-page-title" className="u-page-title">BiZaRe Administration</h1>
              <p className="u-lead">
                Signed in with verified administrator permissions as <strong>{user?.email}</strong>.
              </p>
            </div>
            <button type="button" onClick={loadAdminData} disabled={loading} className="u-btn u-btn--ghost u-btn--sm">
              <RefreshCw size={15} aria-hidden="true" />
              <span>{loading ? 'Refreshing…' : 'Refresh Data'}</span>
            </button>
          </div>
        </div>
      </section>

      <section className="u-section" aria-labelledby="admin-modules-heading">
        <div className="container">
          <div className="u-notice" role="note" style={{ marginBottom: '1.5rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <ShieldCheck size={18} color="var(--lime)" aria-hidden="true" />
            <span>
              <strong>Local Supabase Admin Runtime:</strong> Connected via RLS &amp; server-verified Admin Edge Functions ({isSupabaseConfigured ? 'Configured' : 'Unconfigured'}).
            </span>
          </div>

          {feedback && (
            <div
              className={`u-notice ${feedback.type === 'error' ? 'u-notice--warn' : ''}`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
              style={{ marginBottom: '1.5rem' }}
            >
              {feedback.message}
            </div>
          )}

          <h2 id="admin-modules-heading" className="sr-only">Admin Management Modules</h2>

          <div className="u-filter-bar">
            <div className="u-filter-group" role="tablist" aria-label="Administration modules">
              {ADMIN_MODULES.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  role="tab"
                  className="u-filter-btn"
                  aria-selected={selectedModule === mod.id}
                  aria-pressed={selectedModule === mod.id}
                  onClick={() => setSelectedModule(mod.id)}
                >
                  {mod.label}
                </button>
              ))}
            </div>
          </div>

          <div className="u-card" style={{ padding: '1.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <active.icon size={22} color="var(--lime)" aria-hidden="true" />
              <h3 style={{ fontSize: 'var(--text-2xl)' }}>{active.label}</h3>
            </div>

            {selectedModule === 'dashboard' && (
              <div className="u-grid u-grid--3">
                <div className="u-card" style={{ padding: '1.1rem' }}>
                  <span className="u-badge u-badge--purple">Catalogue</span>
                  <h4 style={{ fontSize: 'var(--text-2xl)', marginTop: '0.5rem' }}>{data.products.length} Products</h4>
                  <p className="u-card__desc">{data.products.filter((p) => p.published).length} published</p>
                </div>
                <div className="u-card" style={{ padding: '1.1rem' }}>
                  <span className="u-badge u-badge--lime">Customers &amp; Access</span>
                  <h4 style={{ fontSize: 'var(--text-2xl)', marginTop: '0.5rem' }}>{data.profiles.length} Profiles</h4>
                  <p className="u-card__desc">{data.entitlements.filter((e) => e.status === 'active').length} active entitlements</p>
                </div>
                <div className="u-card" style={{ padding: '1.1rem' }}>
                  <span className="u-badge u-badge--warn">Inbox</span>
                  <h4 style={{ fontSize: 'var(--text-2xl)', marginTop: '0.5rem' }}>{data.enquiries.length} Enquiries</h4>
                  <p className="u-card__desc">{data.supportTickets.filter((t) => t.status === 'open').length} open support tickets</p>
                </div>
              </div>
            )}

            {selectedModule === 'products' && (
              <div style={{ display: 'grid', gap: '2rem' }}>
                <div>
                  <h4 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>Existing Products</h4>
                  <div style={{ display: 'grid', gap: '0.75rem' }}>
                    {data.products.map((p) => (
                      <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', padding: '0.9rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                        <div>
                          <strong>{p.title}</strong> <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>({p.slug})</span>
                          <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
                            <span className={`u-badge ${p.published ? 'u-badge--lime' : 'u-badge--warn'}`}>
                              {p.published ? 'Published' : 'Draft'}
                            </span>
                            <span className="u-badge u-badge--purple">
                              {formatStorePriceGbp(p.price_pence, p.is_free)} GBP
                            </span>
                            <span className="u-badge">{(p.versions || []).length} versions</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          className="u-btn u-btn--ghost u-btn--sm"
                          onClick={() => handleTogglePublish(p)}
                        >
                          {p.published ? 'Unpublish' : 'Publish'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleCreateProduct} style={{ maxWidth: '580px' }}>
                  <h4 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>Create Product</h4>
                  <div className="u-field">
                    <label className="u-label" htmlFor="prod-title">Title</label>
                    <input id="prod-title" className="u-input" required value={newProd.title} onChange={(e) => setNewProd({ ...newProd, title: e.target.value })} />
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="prod-slug">Slug (kebab-case)</label>
                    <input id="prod-slug" className="u-input" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="my-new-overlay" value={newProd.slug} onChange={(e) => setNewProd({ ...newProd, slug: e.target.value })} />
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="prod-cat">Category</label>
                    <select id="prod-cat" className="u-input" value={newProd.categoryId} onChange={(e) => setNewProd({ ...newProd, categoryId: e.target.value })}>
                      {data.categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="prod-summary">Summary</label>
                    <input id="prod-summary" className="u-input" required value={newProd.summary} onChange={(e) => setNewProd({ ...newProd, summary: e.target.value })} />
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="prod-desc">Description</label>
                    <textarea id="prod-desc" className="u-input" rows={3} value={newProd.description} onChange={(e) => setNewProd({ ...newProd, description: e.target.value })} />
                  </div>
                  <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <input type="checkbox" checked={newProd.isFree} onChange={(e) => setNewProd({ ...newProd, isFree: e.target.checked, pricePence: e.target.checked ? 0 : 999 })} />
                      <span>Free Product</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <input type="checkbox" checked={newProd.requiresLicence} onChange={(e) => setNewProd({ ...newProd, requiresLicence: e.target.checked })} />
                      <span>Requires Licence Key</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <input type="checkbox" checked={newProd.published} onChange={(e) => setNewProd({ ...newProd, published: e.target.checked })} />
                      <span>Publish Immediately</span>
                    </label>
                  </div>
                  {!newProd.isFree && (
                    <div className="u-field">
                      <label className="u-label" htmlFor="prod-price">Price in GBP Pence (e.g. 1499 = £14.99)</label>
                      <input id="prod-price" type="number" min={1} className="u-input" value={newProd.pricePence} onChange={(e) => setNewProd({ ...newProd, pricePence: e.target.value })} />
                    </div>
                  )}
                  <button type="submit" disabled={busy} className="u-btn u-btn--lime u-btn--sm">
                    {busy ? 'Creating…' : 'Create Product'}
                  </button>
                </form>
              </div>
            )}

            {selectedModule === 'versions' && (
              <form onSubmit={handleUploadVersion} style={{ maxWidth: '580px' }}>
                <h4 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>Upload Product Release Archive</h4>
                <div className="u-field">
                  <label className="u-label" htmlFor="ver-prod">Product</label>
                  <select id="ver-prod" className="u-input" value={versionForm.productId} onChange={(e) => setVersionForm({ ...versionForm, productId: e.target.value })}>
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                </div>
                <div className="u-field">
                  <label className="u-label" htmlFor="ver-tag">Version (e.g. v1.5.0)</label>
                  <input id="ver-tag" className="u-input" required value={versionForm.version} onChange={(e) => setVersionForm({ ...versionForm, version: e.target.value })} />
                </div>
                <div className="u-field">
                  <label className="u-label" htmlFor="ver-log">Changelog Notes</label>
                  <textarea id="ver-log" className="u-input" rows={3} value={versionForm.changelog} onChange={(e) => setVersionForm({ ...versionForm, changelog: e.target.value })} />
                </div>
                <div className="u-field">
                  <label className="u-label" htmlFor="ver-file">Release Binary / Archive (.zip, .exe, .msi)</label>
                  <input id="ver-file" type="file" className="u-input" required onChange={(e) => setVersionForm({ ...versionForm, file: e.target.files?.[0] || null })} />
                </div>
                <button type="submit" disabled={busy} className="u-btn u-btn--lime u-btn--sm">
                  {busy ? 'Uploading…' : 'Upload to Private Storage'}
                </button>
              </form>
            )}

            {selectedModule === 'orders' && (
              <div>
                {data.orders.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)' }}>No orders recorded yet.</p>
                ) : (
                  <div style={{ display: 'grid', gap: '0.75rem' }}>
                    {data.orders.map((ord) => (
                      <div key={ord.id} style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                        <strong>Order {ord.id.slice(0, 8)}</strong> — {formatStorePriceGbp(ord.total_pence, ord.total_pence === 0)} ({ord.status})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedModule === 'subscriptions' && (
              <div style={{ display: 'grid', gap: '2rem' }}>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setFeedback(null);
                    try {
                      await adminManageSubscriptionPlan({
                        action: 'create',
                        ...planForm,
                        pricePence: Number(planForm.pricePence)
                      });
                      setFeedback({ type: 'success', message: `Created subscription plan "${planForm.name}".` });
                      setPlanForm((prev) => ({ ...prev, slug: '', name: '', stripePriceId: '' }));
                      await loadAdminData();
                    } catch (err) {
                      setFeedback({ type: 'error', message: err?.message || 'Failed to create subscription plan.' });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  style={{ maxWidth: '580px' }}
                >
                  <h4 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>Create Subscription Plan (GBP)</h4>
                  <div className="u-field">
                    <label className="u-label" htmlFor="plan-prod">Product</label>
                    <select id="plan-prod" className="u-input" value={planForm.productId} onChange={(e) => setPlanForm({ ...planForm, productId: e.target.value })}>
                      {data.products.map((p) => (
                        <option key={p.id} value={p.id}>{p.title}</option>
                      ))}
                    </select>
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="plan-name">Plan Name</label>
                    <input id="plan-name" className="u-input" required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} />
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="plan-slug">Slug</label>
                    <input id="plan-slug" className="u-input" required pattern="[a-z0-9-]+" placeholder="pro-monthly" value={planForm.slug} onChange={(e) => setPlanForm({ ...planForm, slug: e.target.value })} />
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="plan-int">Billing Interval</label>
                    <select id="plan-int" className="u-input" value={planForm.billingInterval} onChange={(e) => setPlanForm({ ...planForm, billingInterval: e.target.value })}>
                      <option value="month">Monthly</option>
                      <option value="year">Annual</option>
                    </select>
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="plan-price">Price in GBP Pence</label>
                    <input id="plan-price" type="number" min={1} className="u-input" required value={planForm.pricePence} onChange={(e) => setPlanForm({ ...planForm, pricePence: e.target.value })} />
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="plan-stripe">Stripe Price ID (Optional, e.g. price_...)</label>
                    <input id="plan-stripe" className="u-input" placeholder="price_..." value={planForm.stripePriceId} onChange={(e) => setPlanForm({ ...planForm, stripePriceId: e.target.value })} />
                  </div>
                  <button type="submit" disabled={busy} className="u-btn u-btn--lime u-btn--sm">Create Subscription Plan</button>
                </form>

                <div>
                  <h4 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>Configured Plans ({data.subscriptionPlans.length})</h4>
                  <div style={{ display: 'grid', gap: '0.65rem' }}>
                    {data.subscriptionPlans.map((pl) => (
                      <div key={pl.id} style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <strong>{pl.product?.title} — {pl.name}</strong>
                          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                            {formatStorePriceGbp(pl.price_pence, false)}/{pl.billing_interval} · Stripe Price: {pl.stripe_price_id || 'Dynamic GBP'}
                          </div>
                        </div>
                        <span className={`u-badge ${pl.active ? 'u-badge--lime' : 'u-badge--warn'}`}>{pl.active ? 'Active' : 'Inactive'}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>Customer Subscriptions ({data.subscriptions.length})</h4>
                  <div style={{ display: 'grid', gap: '0.65rem' }}>
                    {data.subscriptions.map((sub) => (
                      <div key={sub.id} style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <div>
                          <strong>{sub.product?.title || sub.product_id}</strong> ({sub.billing_interval})
                          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                            User: {profileMap.get(sub.user_id)?.email || sub.user_id} · {sub.stripe_subscription_id}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span className={`u-badge ${sub.status === 'active' ? 'u-badge--lime' : 'u-badge--warn'}`}>{sub.status}</span>
                          {sub.status !== 'canceled' && (
                            <button
                              type="button"
                              disabled={busy}
                              className="u-btn u-btn--ghost u-btn--sm"
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await manageSubscription(sub.id, 'cancel_immediately');
                                  setFeedback({ type: 'success', message: 'Subscription cancelled immediately.' });
                                  await loadAdminData();
                                } catch (err) {
                                  setFeedback({ type: 'error', message: err?.message || 'Cancel failed.' });
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              Cancel Now
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {selectedModule === 'customers' && (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                {data.profiles.map((prof) => (
                  <div key={prof.id} style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <strong>{prof.display_name || prof.email}</strong>
                      <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{prof.email}</div>
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>{prof.id}</span>
                  </div>
                ))}
              </div>
            )}

            {selectedModule === 'entitlements' && (
              <div style={{ display: 'grid', gap: '2rem' }}>
                <form onSubmit={handleManageEntitlement} style={{ maxWidth: '540px' }}>
                  <h4 style={{ fontSize: 'var(--text-lg)', marginBottom: '0.75rem' }}>Grant or Revoke Entitlement</h4>
                  <div className="u-field">
                    <label className="u-label" htmlFor="ent-action">Action</label>
                    <select id="ent-action" className="u-input" value={entForm.action} onChange={(e) => setEntForm({ ...entForm, action: e.target.value })}>
                      <option value="grant">Grant Entitlement</option>
                      <option value="revoke">Revoke Entitlement</option>
                    </select>
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="ent-email">Customer Email</label>
                    <input id="ent-email" type="email" className="u-input" required value={entForm.userEmail} onChange={(e) => setEntForm({ ...entForm, userEmail: e.target.value })} />
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="ent-prod">Product</label>
                    <select id="ent-prod" className="u-input" value={entForm.productId} onChange={(e) => setEntForm({ ...entForm, productId: e.target.value })}>
                      {data.products.map((p) => (
                        <option key={p.id} value={p.id}>{p.title}</option>
                      ))}
                    </select>
                  </div>
                  <div className="u-field">
                    <label className="u-label" htmlFor="ent-reason">Audit Reason</label>
                    <input id="ent-reason" className="u-input" value={entForm.reason} onChange={(e) => setEntForm({ ...entForm, reason: e.target.value })} />
                  </div>
                  <button type="submit" disabled={busy} className="u-btn u-btn--purple u-btn--sm">
                    {busy ? 'Applying…' : 'Apply Entitlement Change'}
                  </button>
                </form>

                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  {data.entitlements.map((ent) => (
                    <div key={ent.id} style={{ padding: '0.85rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <strong>{ent.product?.title || ent.product_id}</strong>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                          User: {profileMap.get(ent.user_id)?.email || ent.user_id}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                        <span className="u-badge u-badge--purple">{ent.grant_type}</span>
                        <span className={`u-badge ${ent.status === 'active' ? 'u-badge--lime' : 'u-badge--warn'}`}>{ent.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedModule === 'enquiries' && (
              <div style={{ display: 'grid', gap: '0.85rem' }}>
                {data.enquiries.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)' }}>No enquiries submitted yet.</p>
                ) : (
                  data.enquiries.map((enq) => (
                    <div key={enq.id} style={{ padding: '1rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                        <div>
                          <strong>{enq.name}</strong> ({enq.email}) — <span className="u-badge u-badge--purple">{enq.type}</span>
                        </div>
                        <select
                          aria-label={`Status for enquiry from ${enq.name}`}
                          className="u-input"
                          style={{ width: 'auto', padding: '0.3rem 0.6rem' }}
                          value={enq.status}
                          onChange={(e) => handleEnquiryStatus(enq.id, e.target.value)}
                        >
                          <option value="new">new</option>
                          <option value="reviewing">reviewing</option>
                          <option value="quoted">quoted</option>
                          <option value="closed">closed</option>
                        </select>
                      </div>
                      <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>{enq.message}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {selectedModule === 'tickets' && (
              <div style={{ display: 'grid', gap: '0.85rem' }}>
                {data.supportTickets.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)' }}>No support tickets submitted yet.</p>
                ) : (
                  data.supportTickets.map((t) => (
                    <div key={t.id} style={{ padding: '1rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <strong>{t.subject}</strong>
                          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                            Customer: {profileMap.get(t.user_id)?.email || t.user_id}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <select
                            aria-label={`Status for ticket ${t.subject}`}
                            className="u-input"
                            style={{ width: 'auto', padding: '0.3rem 0.6rem' }}
                            value={t.status}
                            onChange={(e) => handleTicketStatus(t.id, e.target.value)}
                          >
                            <option value="open">open</option>
                            <option value="in_progress">in_progress</option>
                            <option value="resolved">resolved</option>
                            <option value="closed">closed</option>
                          </select>
                          <button type="button" className="u-btn u-btn--ghost u-btn--sm" onClick={() => handleOpenTicket(t.id)}>
                            {activeTicketId === t.id ? 'Close' : 'Reply'}
                          </button>
                        </div>
                      </div>
                      {activeTicketId === t.id && (
                        <div style={{ marginTop: '0.85rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
                          <div style={{ display: 'grid', gap: '0.45rem', marginBottom: '0.75rem' }}>
                            {ticketMessages.map((m) => (
                              <div key={m.id} style={{ padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-sm)', background: m.is_admin_reply ? 'rgba(139,92,246,0.14)' : 'rgba(255,255,255,0.04)' }}>
                                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
                                  {m.is_admin_reply ? 'Admin' : 'Customer'} — {new Date(m.created_at).toLocaleString('en-GB')}
                                </div>
                                <p style={{ fontSize: 'var(--text-sm)' }}>{m.body}</p>
                              </div>
                            ))}
                          </div>
                          <form onSubmit={handleAdminTicketReply} style={{ display: 'flex', gap: '0.5rem' }}>
                            <input className="u-input" placeholder="Send admin reply..." value={adminReply} onChange={(e) => setAdminReply(e.target.value)} required style={{ flex: 1 }} />
                            <button type="submit" disabled={busy} className="u-btn u-btn--lime u-btn--sm">Send</button>
                          </form>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {selectedModule === 'site-content' && (
              <form onSubmit={handleSaveSiteContent} style={{ maxWidth: '580px' }}>
                <div className="u-field">
                  <label className="u-label" htmlFor="sc-key">Content Key</label>
                  <input id="sc-key" className="u-input" required value={contentKey} onChange={(e) => setContentKey(e.target.value)} />
                </div>
                <div className="u-field">
                  <label className="u-label" htmlFor="sc-json">JSON Payload</label>
                  <textarea id="sc-json" className="u-input" rows={6} style={{ fontFamily: 'var(--font-mono)' }} value={contentJson} onChange={(e) => setContentJson(e.target.value)} />
                </div>
                <button type="submit" disabled={busy} className="u-btn u-btn--lime u-btn--sm">Save Site Content</button>
              </form>
            )}

            {selectedModule === 'admin-users' && (
              <div>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem', fontSize: 'var(--text-sm)' }}>
                  Administrator permissions are strictly server-controlled via <code>public.user_roles</code> and <code>auth.users.app_metadata</code>. Recent audit entries:
                </p>
                <div style={{ display: 'grid', gap: '0.55rem' }}>
                  {data.auditLogs.map((log) => (
                    <div key={log.id} style={{ padding: '0.75rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>
                      <strong style={{ color: 'var(--lime)' }}>{log.action}</strong> on {log.target_table} ({log.target_id}) — {new Date(log.created_at).toLocaleString('en-GB')}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedModule === 'settings' && (
              <div>
                <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
                  Storefront Currency: <strong>GBP (£)</strong> · Stripe Checkout: <strong>Deferred to Phase S3</strong> · GRiD UP Isolation: <strong>Enforced</strong>.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
