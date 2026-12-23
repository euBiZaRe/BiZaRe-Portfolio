import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { storeCategories, storeProducts } from '../data/store';

function resolveAssetPath(pathValue) {
  if (!pathValue) return '';
  if (/^(https?:)?\/\//i.test(pathValue) || pathValue.startsWith('/')) {
    return pathValue;
  }
  const base = import.meta.env.BASE_URL || '/';
  return `${base}${pathValue}`;
}

function formatBytes(bytes) {
  if (!bytes || typeof bytes !== 'number') return 'Available';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function normalizeProduct(row) {
  if (!row) return null;
  const versions = [...(row.versions || [])]
    .filter((v) => v.published !== false)
    .sort((a, b) => new Date(b.released_at || b.created_at || 0) - new Date(a.released_at || a.created_at || 0));
  const latest = versions[0] || null;
  const screenshots = Array.isArray(row.screenshots) ? row.screenshots.map(resolveAssetPath) : [];
  const subscriptionPlans = [...(row.subscription_plans || [])]
    .filter((p) => p.active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  return {
    id: row.id,
    categoryId: row.category_id || row.category?.id || null,
    slug: row.slug,
    title: row.title,
    category: row.category?.slug || 'utilities',
    categoryLabel: row.category?.name || 'iRacing Software',
    published: Boolean(row.published),
    isFree: Boolean(row.is_free),
    releaseStatus: row.release_status || 'available',
    billingModel: row.billing_model || (row.is_free ? 'free' : subscriptionPlans.length > 0 ? 'subscription' : 'one_time'),
    currency: row.currency || 'GBP',
    pricePence: Number.isInteger(row.price_pence) ? row.price_pence : 0,
    requiresLicence: Boolean(row.requires_licence),
    trialDays: Number.isInteger(row.trial_days) ? row.trial_days : 0,
    badge: row.is_free ? 'Free Release' : subscriptionPlans.length > 0 ? 'Subscription / Paid' : 'Paid Release',
    latestVersion: latest?.version || row.min_supported_version || 'v1.0.0',
    minSupportedVersion: row.min_supported_version || 'v1.0.0',
    fileMeta: latest
      ? {
          fileName: latest.file_name,
          sizeLabel: formatBytes(latest.file_size_bytes),
          sha256: latest.sha256
        }
      : null,
    summary: row.summary || '',
    description: row.description || row.summary || '',
    heroImage: resolveAssetPath(row.preview_image_path),
    screenshots,
    features: Array.isArray(row.features) ? row.features : [],
    compatibility: Array.isArray(row.compatibility) ? row.compatibility : [],
    installInstructions: row.install_instructions || '',
    faqs: Array.isArray(row.faqs) ? row.faqs : [],
    systemRequirements: Array.isArray(row.system_requirements) ? row.system_requirements : [],
    subscriptionPlans,
    versions,
    changelog: versions.map((v) => ({
      id: v.id,
      version: v.version,
      date: v.released_at ? new Date(v.released_at).toLocaleDateString('en-GB') : '',
      notes: v.changelog ? v.changelog.split('\n').filter(Boolean) : []
    }))
  };
}

/**
 * Fetches storefront categories from Supabase, or demo categories when unconfigured.
 */
export async function fetchProductCategories() {
  if (!isSupabaseConfigured || !supabase) {
    return { source: 'demo', categories: storeCategories };
  }

  const { data, error } = await supabase
    .from('product_categories')
    .select('id, slug, name, description, sort_order')
    .order('sort_order', { ascending: true });

  if (error) throw error;
  const mapped = [
    { id: 'all', label: 'All Products' },
    ...(data || []).map((c) => ({ id: c.slug, uuid: c.id, label: c.name, description: c.description }))
  ];
  return { source: 'supabase', categories: mapped };
}

/**
 * Fetches published storefront products from Supabase PostgreSQL,
 * or returns clearly labelled development demo data when Supabase is unconfigured.
 */
export async function fetchStoreProducts() {
  if (!isSupabaseConfigured || !supabase) {
    return { source: 'demo', products: storeProducts };
  }

  const { data, error } = await supabase
    .from('products')
    .select(`
      *,
      category:product_categories(id, slug, name),
      versions:product_versions(id, version, changelog, file_name, file_size_bytes, sha256, published, released_at),
      subscription_plans(id, slug, name, tier_label, billing_interval, currency, price_pence, trial_days, features, active, sort_order)
    `)
    .eq('published', true)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return { source: 'supabase', products: (data || []).map(normalizeProduct) };
}

/**
 * Fetches a single published product by slug from Supabase (or demo fallback if unconfigured).
 */
export async function fetchProductBySlug(slug) {
  if (!isSupabaseConfigured || !supabase) {
    const found = storeProducts.find((p) => p.slug === slug) || null;
    return { source: 'demo', product: found };
  }

  const { data, error } = await supabase
    .from('products')
    .select(`
      *,
      category:product_categories(id, slug, name),
      versions:product_versions(id, version, changelog, file_name, file_size_bytes, sha256, published, released_at),
      subscription_plans(id, slug, name, tier_label, billing_interval, currency, price_pence, trial_days, features, active, sort_order)
    `)
    .eq('slug', slug)
    .eq('published', true)
    .maybeSingle();

  if (error) throw error;
  return { source: 'supabase', product: normalizeProduct(data) };
}

/**
 * Persists a contact or service enquiry to Supabase (`enquiries`).
 */
export async function submitEnquiry(payload) {
  if (!isSupabaseConfigured || !supabase) {
    return {
      persisted: false,
      reason: 'Supabase is not configured in this environment. No backend record was written.'
    };
  }

  const { error } = await supabase
    .from('enquiries')
    .insert({
      type: payload.type || 'general',
      name: String(payload.name || '').trim(),
      email: String(payload.email || '').trim(),
      topic: payload.topic || null,
      contact_method: payload.contactMethod || null,
      contact_handle: payload.contactHandle || null,
      scope_json: payload.scope || null,
      message: String(payload.message || '').trim(),
      status: 'new'
    });

  if (error) throw error;
  return { persisted: true };
}

/**
 * Fetches customer-scoped entitlements, orders, licences, and support tickets.
 */
export async function fetchCustomerDashboardData(userId) {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return {
      configured: false,
      entitlements: [],
      orders: [],
      licences: [],
      supportTickets: []
    };
  }

  const [entRes, ordRes, licRes, ticketRes, subRes, invRes] = await Promise.all([
    supabase
      .from('entitlements')
      .select(`
        *,
        product:products(
          id, slug, title, summary, preview_image_path, is_free, requires_licence, min_supported_version,
          versions:product_versions(id, version, file_name, file_size_bytes, published, released_at)
        )
      `)
      .eq('user_id', userId)
      .order('granted_at', { ascending: false }),
    supabase
      .from('orders')
      .select('*, items:order_items(id, product_id, unit_price_pence, quantity, product:products(id, slug, title))')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('licences')
      .select('*, product:products(id, slug, title)')
      .eq('user_id', userId)
      .order('issued_at', { ascending: false }),
    supabase
      .from('support_tickets')
      .select('*, product:products(id, slug, title)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('subscriptions')
      .select('*, product:products(id, slug, title), plan:subscription_plans(id, name, tier_label, billing_interval, price_pence)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('subscription_invoices')
      .select('*, subscription:subscriptions(id, billing_interval, product:products(title))')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
  ]);

  if (entRes.error) throw entRes.error;
  if (ordRes.error) throw ordRes.error;
  if (licRes.error) throw licRes.error;
  if (ticketRes.error) throw ticketRes.error;
  if (subRes.error) throw subRes.error;
  if (invRes.error) throw invRes.error;

  const entitlements = (entRes.data || []).map((ent) => {
    const product = ent.product ? normalizeProduct(ent.product) : null;
    return { ...ent, product };
  });

  return {
    configured: true,
    entitlements,
    orders: ordRes.data || [],
    licences: licRes.data || [],
    supportTickets: ticketRes.data || [],
    subscriptions: subRes.data || [],
    invoices: invRes.data || []
  };
}

export async function fetchCustomerEntitlementForProduct(userId, productId) {
  if (!isSupabaseConfigured || !supabase || !userId || !productId) return null;
  const { data, error } = await supabase
    .from('entitlements')
    .select('id, status, grant_type, granted_at')
    .eq('user_id', userId)
    .eq('product_id', productId)
    .eq('status', 'active')
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function submitSupportTicket(userId, payload) {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return {
      persisted: false,
      reason: 'Supabase is not configured in this environment.'
    };
  }

  const { data: ticket, error: tErr } = await supabase
    .from('support_tickets')
    .insert({
      user_id: userId,
      product_id: payload.productId || null,
      subject: String(payload.subject || '').trim(),
      status: 'open'
    })
    .select('id')
    .single();

  if (tErr) throw tErr;

  if (payload.message) {
    const { error: mErr } = await supabase.from('support_messages').insert({
      ticket_id: ticket.id,
      sender_id: userId,
      is_admin_reply: false,
      body: String(payload.message).trim()
    });
    if (mErr) throw mErr;
  }

  return { persisted: true, id: ticket.id };
}

export async function fetchTicketMessages(ticketId) {
  if (!isSupabaseConfigured || !supabase || !ticketId) return [];
  const { data, error } = await supabase
    .from('support_messages')
    .select('*')
    .eq('ticket_id', ticketId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function replySupportTicket(ticketId, userId, body, isAdminReply = false) {
  if (!isSupabaseConfigured || !supabase || !ticketId || !userId) {
    throw new Error('Supabase is not configured in this environment.');
  }
  const trimmed = String(body || '').trim();
  if (!trimmed) throw new Error('Reply message cannot be empty.');

  const { data, error } = await supabase
    .from('support_messages')
    .insert({
      ticket_id: ticketId,
      sender_id: userId,
      is_admin_reply: Boolean(isAdminReply),
      body: trimmed
    })
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

export async function invokeEdgeFunction(name, body = {}) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(`Supabase Edge Function '${name}' requires a configured Supabase project.`);
  }
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let detailedMessage = error.message || `Edge Function '${name}' failed.`;
    try {
      if (error.context && typeof error.context.json === 'function') {
        const errPayload = await error.context.json();
        if (errPayload?.error) detailedMessage = errPayload.error;
      }
    } catch {
      // keep fallback message
    }
    throw new Error(detailedMessage);
  }
  return data;
}

export async function claimFreeProduct(productId) {
  return invokeEdgeFunction('claim-free-product', { productId });
}

export async function createCheckoutSession({ productId, slug, planId, idempotencyKey }) {
  return invokeEdgeFunction('create-checkout-session', {
    productId,
    slug,
    ...(planId ? { planId } : {}),
    returnOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
    idempotencyKey
  });
}

export async function createBillingPortalSession() {
  return invokeEdgeFunction('create-billing-portal-session', {
    returnOrigin: typeof window !== 'undefined' ? window.location.origin : undefined
  });
}

export async function manageSubscription(subscriptionId, action) {
  return invokeEdgeFunction('manage-subscription', { subscriptionId, action });
}

export async function fetchOrderStatusForUser({ orderId, sessionId, userId }) {
  if (!isSupabaseConfigured || !supabase || !userId || (!orderId && !sessionId)) {
    return { order: null, entitlement: null };
  }

  let query = supabase
    .from('orders')
    .select('*, items:order_items(id, product_id, unit_price_pence, quantity, product:products(id, slug, title, requires_licence))')
    .eq('user_id', userId);

  if (orderId) {
    query = query.eq('id', orderId);
  } else if (sessionId) {
    query = query.eq('stripe_checkout_session_id', sessionId);
  }

  const { data: order, error: ordErr } = await query.maybeSingle();
  if (ordErr) throw ordErr;
  if (!order) return { order: null, entitlement: null };

  const primaryProductId = order.items?.[0]?.product_id || null;
  let entitlement = null;
  if (primaryProductId) {
    const { data: ent } = await supabase
      .from('entitlements')
      .select('id, status, grant_type, granted_at')
      .eq('user_id', userId)
      .eq('product_id', primaryProductId)
      .maybeSingle();
    entitlement = ent || null;
  }

  return { order, entitlement };
}

export async function getSignedDownloadUrl(productId, versionId = null) {
  return invokeEdgeFunction('get-download-url', {
    productId,
    ...(versionId ? { versionId } : {})
  });
}

export async function triggerAuthenticatedDownload(productId, versionId = null) {
  const result = await getSignedDownloadUrl(productId, versionId);
  const downloadUrl = result?.url || result?.signedUrl;
  if (!downloadUrl) {
    throw new Error('Download URL was not returned by the server.');
  }

  const link = document.createElement('a');
  link.href = downloadUrl;
  if (result.fileName) {
    link.download = result.fileName;
  }
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return result;
}

// --- Admin Service Helpers (enforced by RLS & Admin Edge Functions) ---

export async function fetchAdminDashboardData() {
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      categories: [],
      products: [],
      profiles: [],
      entitlements: [],
      orders: [],
      enquiries: [],
      supportTickets: [],
      siteContent: [],
      auditLogs: []
    };
  }

  const [catRes, prodRes, planRes, subRes, profRes, entRes, ordRes, enqRes, tickRes, contentRes, auditRes] = await Promise.all([
    supabase.from('product_categories').select('*').order('sort_order', { ascending: true }),
    supabase
      .from('products')
      .select('*, category:product_categories(id, slug, name), versions:product_versions(*), subscription_plans(*)')
      .order('created_at', { ascending: false }),
    supabase
      .from('subscription_plans')
      .select('*, product:products(id, slug, title)')
      .order('sort_order', { ascending: true }),
    supabase
      .from('subscriptions')
      .select('*, product:products(id, slug, title), plan:subscription_plans(id, name, billing_interval, price_pence)')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200),
    supabase
      .from('entitlements')
      .select('*, product:products(id, slug, title)')
      .order('granted_at', { ascending: false })
      .limit(200),
    supabase
      .from('orders')
      .select('*, items:order_items(id, product_id, unit_price_pence, quantity)')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('enquiries').select('*').order('created_at', { ascending: false }).limit(200),
    supabase
      .from('support_tickets')
      .select('*, product:products(id, slug, title)')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('site_content').select('*').order('key', { ascending: true }),
    supabase.from('admin_audit_logs').select('*').order('created_at', { ascending: false }).limit(100)
  ]);

  const errors = [catRes, prodRes, planRes, subRes, profRes, entRes, ordRes, enqRes, tickRes, contentRes, auditRes]
    .map((r) => r.error)
    .filter(Boolean);
  if (errors.length > 0) {
    throw errors[0];
  }

  return {
    configured: true,
    categories: catRes.data || [],
    products: prodRes.data || [],
    subscriptionPlans: planRes.data || [],
    subscriptions: subRes.data || [],
    profiles: profRes.data || [],
    entitlements: entRes.data || [],
    orders: ordRes.data || [],
    enquiries: enqRes.data || [],
    supportTickets: tickRes.data || [],
    siteContent: contentRes.data || [],
    auditLogs: auditRes.data || []
  };
}

export async function adminCreateProduct(payload) {
  return invokeEdgeFunction('admin-create-product', payload);
}

export async function adminUpdateProduct(payload) {
  return invokeEdgeFunction('admin-update-product', payload);
}

export async function adminUploadProductVersion(formData) {
  return invokeEdgeFunction('admin-upload-product-version', formData);
}

export async function adminManageEntitlement(payload) {
  return invokeEdgeFunction('admin-manage-entitlements', payload);
}

export async function adminManageSubscriptionPlan(payload) {
  return invokeEdgeFunction('admin-manage-subscription-plans', payload);
}

export async function adminUpdateEnquiryStatus(enquiryId, status) {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('enquiries')
    .update({ status })
    .eq('id', enquiryId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function adminUpdateTicketStatus(ticketId, status) {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('support_tickets')
    .update({ status })
    .eq('id', ticketId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function adminUpdateSiteContent(key, content, adminUserId) {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('site_content')
    .upsert({
      key,
      content,
      updated_by: adminUserId
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}
