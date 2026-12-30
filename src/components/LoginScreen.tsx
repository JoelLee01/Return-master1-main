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
    <form className="relative flex items-center gap-1" onSubmit={onSubmit}>
      <input
        type="text"
        value={loginId}
        onChange={(event) => setLoginId(event.target.value)}
        className="h-7 w-[7.25rem] rounded-md border-0 bg-white px-2 text-xs text-slate-800 outline-none"
        autoComplete="username"
        placeholder="아이디"
        aria-label="관리자 아이디"
        required
      />
      <input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        className="h-7 w-[7.25rem] rounded-md border-0 bg-white px-2 text-xs text-slate-800 outline-none"
        autoComplete="current-password"
        placeholder="비밀번호"
        aria-label="비밀번호"
        required
      />
      <button
        type="submit"
        disabled={submitting}
        className="h-7 shrink-0 rounded-md bg-white px-2 text-xs font-semibold text-[#16324f] disabled:opacity-60"
      >
        {submitting ? '...' : '로그인'}
      </button>
      {(localError || error) && (
        <p className="absolute right-0 top-full z-50 mt-1 whitespace-nowrap rounded-md bg-white px-2 py-1 text-[11px] text-rose-700 shadow">{localError || error}</p>
      )}
    </form>
  );
}
