'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { isProductionBuild } from '@/lib/supabase/config';

export function AuthGate({ children }: { children: ReactNode }) {
  const { configured, ready } = useAuth();
  const production = isProductionBuild();

  if (!configured && production) {
    return (
      <div className="rounded-2xl bg-rose-50 px-4 py-6 text-sm text-rose-800">
        운영 환경에서 Supabase 연결 정보가 없습니다. 작업을 중단합니다. 로컬 데이터로 전환하지 않습니다.
      </div>
    );
  }

  if (!configured) {
    return (
      <>
        <div className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          개발 환경이며 Supabase 환경변수가 없어 이 PC의 기존 로컬 데이터로 동작합니다. 운영 환경에서는 이 전환을 사용하지 않습니다.
        </div>
        {children}
      </>
    );
  }

  if (!ready) {
    return <p className="py-10 text-center text-sm text-slate-600">연결 상태를 확인하는 중입니다...</p>;
  }

  return <>{children}</>;
}
