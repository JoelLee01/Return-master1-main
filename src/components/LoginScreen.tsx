'use client';

import { FormEvent, useState } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';

export function LoginScreen() {
  const { signIn, error } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setLocalError('');
    try {
      await signIn(email.trim(), password);
    } catch {
      setLocalError('로그인하지 못했습니다. 이메일과 비밀번호를 확인하세요.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-lg font-semibold text-slate-900">반품관리 로그인</h1>
      <p className="mt-2 text-sm text-slate-600">
        공개 회원가입은 사용하지 않습니다. 관리자가 만든 계정으로만 로그인할 수 있습니다.
      </p>
      <form className="mt-5 space-y-3" onSubmit={onSubmit}>
        <label className="block text-sm text-slate-700">
          이메일
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            autoComplete="username"
            required
          />
        </label>
        <label className="block text-sm text-slate-700">
          비밀번호
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            autoComplete="current-password"
            required
          />
        </label>
        {(localError || error) && (
          <p className="text-sm text-rose-700">{localError || error}</p>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-[#16324f] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {submitting ? '로그인 중...' : '로그인'}
        </button>
      </form>
    </div>
  );
}
