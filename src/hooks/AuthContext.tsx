import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { get, post } from '../lib/api';
import { ApiClientError } from '../lib/api';

export type MeProfile = { id: string; email: string; full_name: string; avatar_url: string | null; is_active: boolean; mfa_enrolled: boolean; last_login_at: string | null };
export type MeEmployee = { id: string; employee_code: string; job_title: string | null; department_id: string | null; manager_id: string | null; status: string; departments: { id: string; name: string } | null } | null;
export type MeRole = { id: string; key: string; name: string };

export type Me = {
  profile: MeProfile;
  employee: MeEmployee;
  roles: MeRole[];
  permissions: string[];
};

type AuthState = {
  session: Session | null;
  user: User | null;
  me: Me | null;
  loading: boolean;
  /** role 2emtiyazi, el session 3ala AAL1 — lazm el MFA yet-completes 2abl ma ay 7aga tet-load */
  mfaRequired: boolean;
  hasPermission: (perm: string) => boolean;
  hasAnyPermission: (...perms: string[]) => boolean;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const d = await get<Me>('/api/me');
      setMe(d);
      setMfaRequired(false);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'MFA_REQUIRED') {
        setMfaRequired(true);
        setMe(null);
      } else {
        setMe(null);
      }
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) void loadMe();
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      if (newSession) {
        void loadMe();
      } else {
        setMe(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [loadMe]);

  const signOut = useCallback(async () => {
    try {
      await post('/api/auth/login-event', { event: 'logout' });
    } catch {
      /* best effort - law fa4al me4 mohem */
    }
    await supabase.auth.signOut();
    setMe(null);
    setSession(null);
    setMfaRequired(false);
  }, []);

  const hasPermission = useCallback((perm: string) => me?.permissions.includes(perm) ?? false, [me]);
  const hasAnyPermission = useCallback((...perms: string[]) => perms.some((p) => me?.permissions.includes(p)) ?? false, [me]);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      me,
      loading,
      mfaRequired,
      hasPermission,
      hasAnyPermission,
      signOut,
      refreshMe: loadMe,
    }),
    [session, me, loading, mfaRequired, hasPermission, hasAnyPermission, signOut, loadMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
