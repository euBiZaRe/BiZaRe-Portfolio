import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(Boolean(isSupabaseConfigured));
  const [authError, setAuthError] = useState('');
  const [isDemoSession, setIsDemoSession] = useState(false);

  const resolveAdminStatus = useCallback(async (authUser) => {
    if (!authUser || !supabase) {
      setIsAdmin(false);
      return;
    }

    // Never trust user_metadata; check server-controlled app_metadata or protected user_roles table
    if (authUser.app_metadata?.role === 'admin') {
      setIsAdmin(true);
      return;
    }

    try {
      const { data } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', authUser.id)
        .maybeSingle();
      setIsAdmin(data?.role === 'admin');
    } catch {
      setIsAdmin(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return undefined;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const sessionUser = data?.session?.user || null;
      setUser(sessionUser);
      resolveAdminStatus(sessionUser).finally(() => {
        if (mounted) setLoading(false);
      });
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user || null;
      setUser(sessionUser);
      resolveAdminStatus(sessionUser);
    });

    return () => {
      mounted = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [resolveAdminStatus]);

  const register = useCallback(async ({ email, password, displayName }) => {
    setAuthError('');
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase Authentication is not configured in this environment.');
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: (displayName || '').trim() }
      }
    });
    if (error) throw error;
    return data.user;
  }, []);

  const login = useCallback(async ({ email, password }) => {
    setAuthError('');
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase Authentication is not configured in this environment.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    if (error) throw error;
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    setAuthError('');
    setIsDemoSession(false);
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setIsAdmin(false);
  }, []);

  const resetPassword = useCallback(async (email) => {
    setAuthError('');
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase Authentication is not configured in this environment.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/login`
    });
    if (error) throw error;
  }, []);

  /**
   * Development-only local preview helper when Supabase is unconfigured.
   * Never grants admin privileges and cannot be mistaken for production auth.
   */
  const enterDevPreviewCustomer = useCallback(() => {
    if (!import.meta.env.DEV || isSupabaseConfigured) return;
    setIsDemoSession(true);
    setIsAdmin(false);
    setUser({
      id: 'dev-preview-customer',
      email: 'preview-customer@localhost.invalid',
      user_metadata: { display_name: 'Dev Preview Customer (Mock)' }
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isAdmin,
        loading,
        authError,
        setAuthError,
        isSupabaseConfigured,
        isDemoSession,
        register,
        login,
        logout,
        resetPassword,
        enterDevPreviewCustomer
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
