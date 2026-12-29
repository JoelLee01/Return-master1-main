'use client';

import { FormEvent, useState } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';

export function LoginScreen() {
  const { signIn, error } = useAuth();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setLocalError('');
    try {
      await signIn(loginId.trim(), password);
      setPassword('');
    } catch (signInError) {
      setLocalError(signInError instanceof Error ? signInError.message : '로그인하지 못했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={onSubmit}>
      <label className="text-xs text-slate-600">
        관리자 아이디
        <input
          type="text"
          value={loginId}
          onChange={(event) => setLoginId(event.target.value)}
          className="mt-1 block rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
          autoComplete="username"
          required
        />
      </label>
      <label className="text-xs text-slate-600">
        비밀번호
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-1 block rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
          autoComplete="current-password"
          required
        />
      </label>
      <button
        type="submit"
        disabled={submitting}
        className="rounded-lg bg-[#16324f] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {submitting ? '로그인 중...' : '관리자 로그인'}
      </button>
      {(localError || error) && (
        <p className="w-full text-xs text-rose-700">{localError || error}</p>
      )}
    </form>
  );
}
