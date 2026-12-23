-- ============================================================================
-- BiZaRe Unified Platform — Storage Buckets & RLS Policies
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-downloads', 'product-downloads', false, 524288000, ARRAY['application/zip', 'application/x-msdownload', 'application/octet-stream']),
  ('product-previews', 'product-previews', true, 15728640, ARRAY['image/webp', 'image/avif', 'image/png', 'image/jpeg']),
  ('site-assets', 'site-assets', true, 15728640, ARRAY['image/webp', 'image/avif', 'image/png', 'image/jpeg', 'image/svg+xml']),
  ('customer-files', 'customer-files', false, 10485760, ARRAY['image/webp', 'image/png', 'image/jpeg', 'application/pdf', 'text/plain'])
ON CONFLICT (id) DO NOTHING;

-- 1. product-downloads (PRIVATE):
--    Zero direct client reads; delivered exclusively via signed URLs from get-download-url Edge Function.
--    Only admins can upload/manage binaries.
CREATE POLICY "product_downloads_admin_write"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'product-downloads' AND public.is_admin());

CREATE POLICY "product_downloads_admin_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'product-downloads' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-downloads' AND public.is_admin());

CREATE POLICY "product_downloads_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'product-downloads' AND public.is_admin());

-- 2. product-previews (PUBLIC READ, ADMIN WRITE)
CREATE POLICY "product_previews_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-previews');

CREATE POLICY "product_previews_admin_write"
  ON storage.objects FOR ALL
  TO authenticated
  USING (bucket_id = 'product-previews' AND public.is_admin())
  WITH CHECK (bucket_id = 'product-previews' AND public.is_admin());

-- 3. site-assets (PUBLIC READ, ADMIN WRITE)
CREATE POLICY "site_assets_public_read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'site-assets');

CREATE POLICY "site_assets_admin_write"
  ON storage.objects FOR ALL
  TO authenticated
  USING (bucket_id = 'site-assets' AND public.is_admin())
  WITH CHECK (bucket_id = 'site-assets' AND public.is_admin());

-- 4. customer-files (PRIVATE: scoped to folder `{user_id}/*`)
CREATE POLICY "customer_files_owner_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'customer-files'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );

CREATE POLICY "customer_files_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'customer-files'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "customer_files_owner_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'customer-files'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );
