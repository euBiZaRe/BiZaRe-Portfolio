import { createClient } from '@supabase/supabase-js';

/**
 * Dedicated BiZaRe Supabase Client.
 * - Uses only public browser variables (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY).
 * - Never embeds secret/service-role keys or Firebase/GRiD UP configuration.
 * - Fails safely to null when unconfigured (no silent fallback to any external project).
 */
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabasePublishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

if (supabaseUrl.toLowerCase().includes('grid-up')) {
  throw new Error('ISOLATION VIOLATION: BiZaRe Supabase URL cannot reference grid-up.');
}

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabasePublishableKey &&
  /^https?:\/\//i.test(supabaseUrl)
);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;
