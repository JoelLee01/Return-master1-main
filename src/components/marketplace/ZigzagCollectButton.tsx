'use client';

import { useEffect, useRef, useState } from 'react';
import { ProductInfo, ReturnItem } from '@/types/returns';
import { classifyCollectedPreview } from '@/marketplace/applyCollectedReturns';
import {
  loadConnectionStates,
  marketplaceApi,
  marketplaceGet,
  saveConnectionState,
  setCsrfToken,
} from '@/marketplace/clientStore';
import { NormalizedReturn } from '@/marketplace/types';

interface Props {
  pendingReturns: ReturnItem[];
  completedReturns: ReturnItem[];
  products: ProductInfo[];
  onRegistered: (pendingReturns: ReturnItem[], newItems: ReturnItem[], message: string) => void;
}

function formatRequestedAt(value?: string): string {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('ko-KR');
}

export default function ZigzagCollectButton({
  pendingReturns,
  completedReturns,
  onRegistered,
}: Props) {
  const [role, setRole] = useState<string>('');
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

  useEffect(() => {
    const states = loadConnectionStates();
    setLastAt(states.zigzag?.lastSuccessSyncAt || '');
    marketplaceGet<{ authenticated: boolean; role: string; csrf: string }>('/api/marketplace/session/')
      .then((session) => {
        setCsrfToken(session.csrf);
        setRole(session.role);
      })
      .catch(() => setRole(''));
    const stop = () => abortRef.current?.abort();
    window.addEventListener('beforeunload', stop);
    return () => {
      stop();
      window.removeEventListener('beforeunload', stop);
    };
  }, []);

  const isAdmin = role === 'marketplace';

  const closePreview = () => {
    abortRef.current?.abort();
    setRunning(false);
    setOpen(false);
  };

  const collect = async () => {
    if (running || !isAdmin) return;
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
      const lastSuccessSyncAt = loadConnectionStates().zigzag?.lastSuccessSyncAt;
      const result = await marketplaceApi<{
        success: boolean;
        empty?: boolean;
        error?: string;
        items?: NormalizedReturn[];
        fetchedCount?: number;
        finishedAt?: string;
      }>('/api/marketplace/zigzag-collect/', { lastSuccessSyncAt }, 'POST', controller.signal);
      if (controller.signal.aborted) return;
      if (!result.success) {
        setProgress('지그재그: 수집 실패');
        setError(result.error || '지그재그 API 오류');
        saveConnectionState({
          marketplace: 'zigzag',
          status: 'api_error',
          lastSuccessSyncAt,
          lastError: result.error,
          authError: /인증|authenticated_failed/i.test(result.error || ''),
        });
        return;
      }
      const collected = result.items || [];
      const classified = classifyCollectedPreview(pendingReturns, completedReturns, collected);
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
      saveConnectionState({
        marketplace: 'zigzag',
        status: 'connected',
        lastSuccessSyncAt: result.finishedAt || new Date().toISOString(),
        lastError: undefined,
        authError: false,
      });
      setLastAt(result.finishedAt || new Date().toISOString());
    } catch (err) {
      if (controller.signal.aborted) return;
      setProgress('지그재그: 수집 실패');
      setError(err instanceof Error ? err.message : '지그재그 API 오류');
    } finally {
      setRunning(false);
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
      <div className="flex items-center gap-2">
        <button
          className={`rounded px-3 py-2 text-sm text-white ${isAdmin ? 'bg-indigo-600' : 'bg-gray-400 cursor-not-allowed'}`}
          onClick={collect}
          disabled={running || !isAdmin}
          title={isAdmin ? '지그재그 반품·교환을 즉시 조회합니다' : '관리자 로그인이 필요합니다'}
        >
          {running ? '수집 중...' : 'API 수집'}
        </button>
        {!isAdmin && (
          <a className="text-xs text-blue-700 underline" href="/marketplace/">
            관리자 로그인
          </a>
        )}
      </div>
      {lastAt && <div className="text-xs text-gray-500">마지막 수집 {new Date(lastAt).toLocaleString('ko-KR')}</div>}

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-auto">
          <div className="mt-10 w-full max-w-4xl rounded-lg bg-white p-4 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold">지그재그 수집 미리보기</h2>
              <button className="text-sm text-gray-600" onClick={closePreview}>
                닫기
              </button>
            </div>
            <p className="text-sm text-gray-700 mb-2">{progress}</p>
            {error && <p className="text-sm text-red-700 mb-2">{error}</p>}
            {!error && !running && fetchedCount === 0 && <p className="text-sm text-gray-600 mb-2">조회는 성공했지만 기간 내 건수가 없습니다.</p>}
            {invoiceUpdates.length > 0 && (
              <p className="text-sm text-amber-800 mb-2">수거송장 보완 {invoiceUpdates.length}건은 등록 시 기존 행만 갱신됩니다.</p>
            )}
            {newItems.length === 0 && !running && !error && (
              <p className="text-sm text-gray-600 mb-2">등록할 신규 건이 없습니다. (조회 {fetchedCount}건, 중복 {duplicateCount}건)</p>
            )}
            {newItems.length > 0 && (
              <div className="max-h-80 overflow-auto border rounded mb-3">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr>
                      <th className="p-2 text-left">주문번호</th>
                      <th className="p-2 text-left">구분</th>
                      <th className="p-2 text-left">신청일</th>
                      <th className="p-2 text-left">고객</th>
                      <th className="p-2 text-left">상품</th>
                      <th className="p-2 text-left">옵션</th>
                      <th className="p-2 text-left">수량</th>
                      <th className="p-2 text-left">코드</th>
                      <th className="p-2 text-left">수거송장</th>
                    </tr>
                  </thead>
                  <tbody>
                    {newItems.map((item) => (
                      <tr key={item.id} className="border-t">
                        <td className="p-2">{item.orderNumber}</td>
                        <td className="p-2">{item.claimType === 'EXCHANGE' ? '교환' : '반품'}</td>
                        <td className="p-2">{formatRequestedAt(item.requestedAt)}</td>
                        <td className="p-2">{item.customerName}</td>
                        <td className="p-2">{item.productName}</td>
                        <td className="p-2">{item.optionName}</td>
                        <td className="p-2">{item.quantity}</td>
                        <td className="p-2">{item.customProductCode || item.zigzagProductCode || ''}</td>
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
