'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase/client';
import { getAdminAuthEmail, isSupabaseConfigured } from '@/lib/supabase/config';
import { resolveAdminAuthEmail } from '@/lib/auth/adminLogin';
import type { StaffProfile, StaffRole } from '@/lib/auth/types';

interface AuthContextValue {
  configured: boolean;
  ready: boolean;
  session: Session | null;
  profile: StaffProfile | null;
  role: StaffRole | null;
  error: string;
  signIn: (loginId: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function loadProfile(userId: string): Promise<StaffProfile | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('staff_profiles')
    .select('user_id, email, display_name, role')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data || (data.role !== 'admin' && data.role !== 'viewer')) {
    return null;
  }
  return {
    userId: data.user_id,
    email: data.email,
    displayName: data.display_name,
    role: data.role,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const [ready, setReady] = useState(!configured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!configured) return;

    const supabase = getSupabaseClient();
    let active = true;

    const applySession = async (next: Session | null) => {
      if (!active) return;
      setSession(next);
      if (!next?.user) {
        setProfile(null);
        setReady(true);
        return;
      }
      try {
        const nextProfile = await loadProfile(next.user.id);
        if (!active) return;
        setProfile(nextProfile);
        setError(nextProfile ? '' : '이 계정에는 반품관리 권한이 없습니다. 관리자에게 계정 등록을 요청하세요.');
      } catch (loadError) {
        if (!active) return;
        setProfile(null);
        setError(loadError instanceof Error ? loadError.message : '권한 정보를 불러오지 못했습니다.');
      } finally {
        if (active) setReady(true);
      }
    };

    supabase.auth.getSession().then(({ data }) => applySession(data.session));
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void applySession(nextSession);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [configured]);

  const value = useMemo<AuthContextValue>(() => ({
    configured,
    ready,
    session,
    profile,
    role: profile?.role ?? null,
    error,
    signIn: async (loginId, password) => {
      setError('');
      const email = resolveAdminAuthEmail(loginId, getAdminAuthEmail());
      if (!email) {
        const message = '관리자 아이디가 아니거나 관리자 인증 이메일이 설정되지 않았습니다.';
        setError(message);
        throw new Error(message);
      }
      const supabase = getSupabaseClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError('관리자 아이디 또는 비밀번호가 올바르지 않습니다.');
        throw new Error('관리자 아이디 또는 비밀번호가 올바르지 않습니다.');
      }
      const nextProfile = data.user ? await loadProfile(data.user.id) : null;
      if (!nextProfile || nextProfile.role !== 'admin') {
        await supabase.auth.signOut();
        const message = '관리자 권한이 없는 계정입니다.';
        setError(message);
        throw new Error(message);
      }
    },
    signOut: async () => {
      if (!configured) return;
      const supabase = getSupabaseClient();
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
    },
  }), [configured, ready, session, profile, error]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('AuthProvider가 필요합니다.');
  }
  return value;
}
