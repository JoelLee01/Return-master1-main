'use client';

import { useEffect, useRef, useState } from 'react';
import { ReturnItem } from '@/types/returns';
import { classifyZigzagPreview } from '@/zigzag/apply';
import { ZigzagNormalizedReturn } from '@/zigzag/types';

interface Props {
  pendingReturns: ReturnItem[];
  completedReturns: ReturnItem[];
  onRegistered: (pendingReturns: ReturnItem[], newItems: ReturnItem[], message: string) => void;
}

const LAST_AT_KEY = 'zigzagLastCollectAt';

function formatRequestedAt(value?: string): string {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('ko-KR');
}

async function zigzagFetch<T>(
  url: string,
  options: { method?: string; body?: unknown; csrf?: string; signal?: AbortSignal } = {}
): Promise<T> {
  const response = await fetch(url, {
    method: options.method || 'GET',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.csrf ? { 'x-csrf-token': options.csrf } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json?.error || '요청에 실패했습니다.');
  }
  return json as T;
}

export default function ZigzagCollectButton({
  pendingReturns,
  completedReturns,
  onRegistered,
}: Props) {
  const [role, setRole] = useState('');
  const [csrf, setCsrf] = useState('');
  const [password, setPassword] = useState('');
  const [loginOpen, setLoginOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [lastAt, setLastAt] = useState('');
  const [open, setOpen] = useState(false);
  const [newItems, setNewItems] = useState<ReturnItem[]>([]);
  const [invoiceUpdates, setInvoiceUpdates] = useState<ReturnItem[]>([]);
  const [pendingAfter, setPendingAfter] = useState<ReturnItem[] | null>(null);
  const [fetchedCount, setFetchedCount] = useState(0);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const refreshSession = async () => {
    try {
      const session = await zigzagFetch<{ authenticated: boolean; role?: string; csrf?: string }>('/api/zigzag/session/');
      if (session.authenticated) {
        setRole(session.role || '');
        setCsrf(session.csrf || '');
        return true;
      }
      setRole('');
      setCsrf('');
      return false;
    } catch {
      setRole('');
      setCsrf('');
      return false;
    }
  };

  useEffect(() => {
    const stored = localStorage.getItem(LAST_AT_KEY) || '';
    setLastAt(stored);
    refreshSession();
    const stop = () => abortRef.current?.abort();
    window.addEventListener('beforeunload', stop);
    return () => {
      stop();
      window.removeEventListener('beforeunload', stop);
    };
  }, []);

  const isAdmin = role === 'admin';

  const closePreview = () => {
    abortRef.current?.abort();
    setRunning(false);
    setOpen(false);
  };

  const collect = async (token = csrf) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setProgress('지그재그 수집 중');
    setError('');
    setOpen(true);
    setNewItems([]);
    setInvoiceUpdates([]);
    setPendingAfter(null);
    try {
      const lastSuccessSyncAt = localStorage.getItem(LAST_AT_KEY) || undefined;
      const result = await zigzagFetch<{
        success: boolean;
        empty?: boolean;
        error?: string;
        items?: ZigzagNormalizedReturn[];
        fetchedCount?: number;
        finishedAt?: string;
      }>('/api/zigzag/collect/', {
        method: 'POST',
        csrf: token,
        body: { lastSuccessSyncAt },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!result.success) {
        setProgress('지그재그: 수집 실패');
        setError(result.error || '지그재그 API 오류');
        return;
      }
      const collected = result.items || [];
      const classified = classifyZigzagPreview(pendingReturns, completedReturns, collected);
      setFetchedCount(result.fetchedCount || collected.length);
      setDuplicateCount(classified.duplicateCount);
      setNewItems(classified.newItems);
      setInvoiceUpdates(classified.invoiceUpdates);
      setPendingAfter(classified.pendingReturns);
      setProgress(
        collected.length === 0
          ? '지그재그: 0건 (조회 성공, 신규 없음)'
          : `지그재그: 조회 ${collected.length}건 · 신규 ${classified.newItems.length}건`
      );
      const finishedAt = result.finishedAt || new Date().toISOString();
      localStorage.setItem(LAST_AT_KEY, finishedAt);
      setLastAt(finishedAt);
    } catch (err) {
      if (controller.signal.aborted) return;
      setProgress('지그재그: 수집 실패');
      setError(err instanceof Error ? err.message : '지그재그 API 오류');
    } finally {
      setRunning(false);
    }
  };

  const startCollect = async () => {
    if (running) return;
    const authed = isAdmin || (await refreshSession());
    if (!authed && !isAdmin) {
      setLoginOpen(true);
      return;
    }
    await collect();
  };

  const loginAndCollect = async () => {
    try {
      const session = await zigzagFetch<{ authenticated: boolean; role?: string; csrf?: string }>('/api/zigzag/session/', {
        method: 'POST',
        body: { password },
      });
      setPassword('');
      setLoginOpen(false);
      setRole(session.role || 'admin');
      setCsrf(session.csrf || '');
      await collect(session.csrf);
    } catch (err) {
      setError(err instanceof Error ? err.message : '로그인에 실패했습니다.');
    }
  };

  const register = () => {
    if (!pendingAfter) return;
    const message = [
      `지그재그 신규 ${newItems.length}건을 입고전에 등록했습니다.`,
      invoiceUpdates.length ? `수거송장 보완 ${invoiceUpdates.length}건` : '',
      duplicateCount ? `중복 제외 ${duplicateCount}건` : '',
    ].filter(Boolean).join(' / ');
    onRegistered(pendingAfter, newItems, message);
    setOpen(false);
    setNewItems([]);
    setInvoiceUpdates([]);
    setPendingAfter(null);
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:bg-gray-400"
        onClick={startCollect}
        disabled={running}
        title="지그재그 반품·교환을 즉시 조회합니다"
      >
        {running ? '수집 중...' : 'API 수집'}
      </button>
      {lastAt && <div className="text-xs text-gray-500">마지막 수집 {new Date(lastAt).toLocaleString('ko-KR')}</div>}

      {loginOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4">
          <div className="mt-16 w-full max-w-sm rounded-lg bg-white p-4 shadow-lg">
            <h2 className="mb-3 text-lg font-semibold">관리자 로그인</h2>
            <p className="mb-3 text-sm text-gray-600">지그재그 API 수집은 관리자만 사용할 수 있습니다. 서버의 수집 관리자 비밀번호를 입력하세요.</p>
            {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
            <input
              type="password"
              className="mb-3 w-full rounded border px-3 py-2 text-sm"
              placeholder="관리자 비밀번호"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') loginAndCollect();
              }}
            />
            <div className="flex justify-end gap-2">
              <button className="rounded border px-3 py-2 text-sm" onClick={() => setLoginOpen(false)}>
                취소
              </button>
              <button className="rounded bg-indigo-600 px-3 py-2 text-sm text-white" onClick={loginAndCollect}>
                로그인 후 수집
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/40 p-4">
          <div className="mt-10 w-full max-w-4xl rounded-lg bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">지그재그 수집 미리보기</h2>
              <button className="text-sm text-gray-600" onClick={closePreview}>
                닫기
              </button>
            </div>
            <p className="mb-2 text-sm text-gray-700">{progress}</p>
            {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
            {!error && !running && fetchedCount === 0 && (
              <p className="mb-2 text-sm text-gray-600">조회는 성공했지만 기간 내 건수가 없습니다.</p>
            )}
            {invoiceUpdates.length > 0 && (
              <p className="mb-2 text-sm text-amber-800">수거송장 보완 {invoiceUpdates.length}건은 등록 시 기존 행만 갱신됩니다.</p>
            )}
            {newItems.length === 0 && !running && !error && (
              <p className="mb-2 text-sm text-gray-600">등록할 신규 건이 없습니다. (조회 {fetchedCount}건, 중복 {duplicateCount}건)</p>
            )}
            {newItems.length > 0 && (
              <div className="mb-3 max-h-80 overflow-auto rounded border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-gray-50">
                    <tr>
                      <th className="p-2 text-left">주문번호</th>
                      <th className="p-2 text-left">판매처</th>
                      <th className="p-2 text-left">구분</th>
                      <th className="p-2 text-left">신청일</th>
                      <th className="p-2 text-left">고객</th>
                      <th className="p-2 text-left">연락처</th>
                      <th className="p-2 text-left">상품</th>
                      <th className="p-2 text-left">옵션</th>
                      <th className="p-2 text-left">수량</th>
                      <th className="p-2 text-left">코드</th>
                      <th className="p-2 text-left">식별</th>
                      <th className="p-2 text-left">수거송장</th>
                    </tr>
                  </thead>
                  <tbody>
                    {newItems.map((item) => (
                      <tr key={item.id} className="border-t">
                        <td className="p-2">{item.orderNumber}</td>
                        <td className="p-2">지그재그</td>
                        <td className="p-2">{item.claimType === 'EXCHANGE' ? '교환' : '반품'}</td>
                        <td className="p-2">{formatRequestedAt(item.requestedAt)}</td>
                        <td className="p-2">{item.customerName}</td>
                        <td className="p-2">{item.customerPhone || ''}</td>
                        <td className="p-2">{item.productName}</td>
                        <td className="p-2">{item.optionName}</td>
                        <td className="p-2">{item.quantity}</td>
                        <td className="p-2">{item.customProductCode || item.zigzagProductCode || ''}</td>
                        <td className="p-2">{item.marketplaceClaimId || item.productOrderNumber || ''}</td>
                        <td className="p-2">{item.pickupTrackingNumber || ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button className="rounded border px-3 py-2 text-sm" onClick={closePreview}>
                취소
              </button>
              <button
                className="rounded bg-indigo-600 px-3 py-2 text-sm text-white disabled:bg-gray-400"
                onClick={register}
                disabled={running || !pendingAfter || (newItems.length === 0 && invoiceUpdates.length === 0)}
              >
                입고전에 등록
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
