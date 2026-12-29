'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { LoginScreen } from '@/components/LoginScreen';

export function AuthGate({ children }: { children: ReactNode }) {
  const { configured, ready, session, profile, error, signOut } = useAuth();

  if (!configured) {
    return (
      <>
        <div className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Supabase 환경변수가 없어 이 PC의 기존 로컬 데이터로 동작합니다. 중앙 DB 연결 전에는 여러 PC가 같은 데이터를 보지 않습니다.
        </div>
        {children}
      </>
    );
  }

  if (!ready) {
    return <p className="py-10 text-center text-sm text-slate-600">로그인 상태를 확인하는 중입니다...</p>;
  }

  if (!session) {
    return <LoginScreen />;
  }

  if (!profile) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-slate-700">{error || '이 계정에는 반품관리 권한이 없습니다.'}</p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-4 rounded-xl border border-slate-200 px-4 py-2 text-sm"
        >
          로그아웃
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
