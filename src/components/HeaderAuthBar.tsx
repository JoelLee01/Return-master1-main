'use client';

import { useAuth } from '@/lib/auth/AuthProvider';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { LoginScreen } from '@/components/LoginScreen';

export function HeaderAuthBar() {
  const { configured, role, profile, signOut } = useAuth();
  if (!configured || !isSupabaseConfigured()) return null;

  return (
    <div className="ml-auto flex shrink-0 items-center gap-1.5">
      {role === 'admin' ? (
        <>
          <span className="hidden max-w-[12rem] truncate text-[11px] text-white/80 sm:inline">
            {profile?.email} · 관리자
          </span>
          <button
            type="button"
            className="h-7 rounded-md border border-white/25 px-2 text-xs text-white"
            onClick={() => void signOut()}
          >
            로그아웃
          </button>
        </>
      ) : (
        <LoginScreen />
      )}
      <button
        type="button"
        className="h-7 rounded-md border border-white/25 px-2 text-xs text-white"
        onClick={() => window.dispatchEvent(new Event('central-data-refresh'))}
      >
        새로고침
      </button>
    </div>
  );
}
