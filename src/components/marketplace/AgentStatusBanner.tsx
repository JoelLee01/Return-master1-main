'use client';

import { useEffect, useState } from 'react';
import { checkAgentHealth } from '@/marketplace/clientStore';

export default function AgentStatusBanner() {
  const [status, setStatus] = useState<'checking' | 'connected' | 'down'>('checking');
  const [detail, setDetail] = useState('로컬 프로그램 연결을 확인하는 중입니다.');

  const refresh = async () => {
    setStatus('checking');
    const health = await checkAgentHealth();
    if (health.ok) {
      setStatus('connected');
      setDetail(`로컬 프로그램 연결됨${health.version ? ` · ${health.version}` : ''}`);
      return;
    }
    setStatus('down');
    setDetail(health.message || '로컬 프로그램이 실행되지 않았습니다.');
  };

  useEffect(() => {
    refresh();
  }, []);

  const tone =
    status === 'connected'
      ? 'bg-emerald-50 text-emerald-800'
      : status === 'down'
        ? 'bg-amber-50 text-amber-900'
        : 'bg-gray-50 text-gray-700';

  return (
    <div className={`rounded px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2 ${tone}`}>
      <span>{detail}</span>
      <button className="rounded border bg-white px-3 py-1 text-sm" onClick={refresh} type="button">
        다시 확인
      </button>
    </div>
  );
}
