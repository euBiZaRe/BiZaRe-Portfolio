-- ============================================================================
-- BiZaRe Unified Platform — Row Level Security (RLS) Policies
-- Default-deny on all 15 application tables.
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.licences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_events ENABLE ROW LEVEL SECURITY;

-- 1. profiles: owner read/update safe display_name; admin read
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 2. user_roles: owner read own role; NO client writes (server/service_role only)
CREATE POLICY "user_roles_select_own_or_admin"
  ON public.user_roles FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

-- 3. product_categories: public read; admin write
CREATE POLICY "product_categories_public_read"
  ON public.product_categories FOR SELECT
  USING (true);

CREATE POLICY "product_categories_admin_all"
  ON public.product_categories FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. products: public read only when published; admin full access
CREATE POLICY "products_select_published_or_admin"
  ON public.products FOR SELECT
  USING (published = true OR public.is_admin());

CREATE POLICY "products_admin_insert"
  ON public.products FOR INSERT
  WITH CHECK (public.is_admin());

CREATE POLICY "products_admin_update"
  ON public.products FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "products_admin_delete"
  ON public.products FOR DELETE
  USING (public.is_admin());

-- 5. product_versions: public read metadata only when published & parent product published; admin full access
CREATE POLICY "product_versions_select_published_or_admin"
  ON public.product_versions FOR SELECT
  USING (
    public.is_admin()
    OR (
      published = true
      AND EXISTS (
        SELECT 1 FROM public.products p
        WHERE p.id = product_versions.product_id AND p.published = true
      )
    )
  );

CREATE POLICY "product_versions_admin_write"
  ON public.product_versions FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6. orders & order_items: owner read only; NO client writes (Edge Functions service_role only)
CREATE POLICY "orders_select_own_or_admin"
  ON public.orders FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "order_items_select_own_or_admin"
  ON public.order_items FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id AND o.user_id = auth.uid()
    )
  );

-- 7. entitlements & licences: owner read only; NO client writes
CREATE POLICY "entitlements_select_own_or_admin"
  ON public.entitlements FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "licences_select_own_or_admin"
  ON public.licences FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

-- 8. enquiries: validated public/customer insert with status='new'; admin read/update/delete
CREATE POLICY "enquiries_insert_new"
  ON public.enquiries FOR INSERT
  WITH CHECK (
    status = 'new'
    AND (user_id IS NULL OR user_id = auth.uid())
  );

CREATE POLICY "enquiries_admin_select"
  ON public.enquiries FOR SELECT
  USING (public.is_admin());

CREATE POLICY "enquiries_admin_update"
  ON public.enquiries FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "enquiries_admin_delete"
  ON public.enquiries FOR DELETE
  USING (public.is_admin());

-- 9. support_tickets & support_messages: owner create/read; admin full access
CREATE POLICY "support_tickets_select_own_or_admin"
  ON public.support_tickets FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "support_tickets_insert_own"
  ON public.support_tickets FOR INSERT
  WITH CHECK (auth.uid() = user_id AND status = 'open');

CREATE POLICY "support_tickets_admin_update"
  ON public.support_tickets FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "support_messages_select_own_or_admin"
  ON public.support_messages FOR SELECT
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = support_messages.ticket_id AND t.user_id = auth.uid()
    )
  );

CREATE POLICY "support_messages_insert_own_or_admin"
  ON public.support_messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND (
      (
        is_admin_reply = false
        AND EXISTS (
          SELECT 1 FROM public.support_tickets t
          WHERE t.id = support_messages.ticket_id AND t.user_id = auth.uid()
        )
      )
      OR (is_admin_reply = true AND public.is_admin())
    )
  );

-- 10. site_content: public read; admin write
CREATE POLICY "site_content_public_read"
  ON public.site_content FOR SELECT
  USING (true);

CREATE POLICY "site_content_admin_write"
  ON public.site_content FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 11. admin_audit_logs: admin read; service_role/admin insert only (immutable)
CREATE POLICY "admin_audit_logs_admin_select"
  ON public.admin_audit_logs FOR SELECT
  USING (public.is_admin());

CREATE POLICY "admin_audit_logs_admin_insert"
  ON public.admin_audit_logs FOR INSERT
  WITH CHECK (public.is_admin());

-- 12. stripe_events: NO client access (service_role only)
-- RLS enabled with zero policies -> all anon/authenticated access denied.
