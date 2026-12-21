'use client';

import { useMemo, useState } from 'react';
import { ProductInfo, ReturnItem } from '@/types/returns';
import { applyCollectedReturns, applySyncedProducts } from '@/marketplace/applyCollectedReturns';
import {
  appendSyncHistory,
  checkAgentHealth,
  loadConnectionStates,
  loadSyncHistory,
  marketplaceApi,
  saveConnectionState,
} from '@/marketplace/clientStore';
import { MarketplaceId, NormalizedProduct, NormalizedReturn, SyncRunResult } from '@/marketplace/types';
import AgentStatusBanner from './AgentStatusBanner';

const RETURN_MARKETS: { id: MarketplaceId; label: string }[] = [
  { id: 'smartstore', label: '스마트스토어' },
  { id: 'coupang', label: '쿠팡' },
  { id: 'zigzag', label: '지그재그' },
];

interface Props {
  pendingReturns: ReturnItem[];
  completedReturns: ReturnItem[];
  products: ProductInfo[];
  onReturnsApplied: (pendingReturns: ReturnItem[], message: string) => void;
  onProductsApplied: (products: ProductInfo[], message: string) => void;
}

export default function MarketplaceCollectPanel({
  pendingReturns,
  completedReturns,
  products,
  onReturnsApplied,
  onProductsApplied,
}: Props) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<string>('');
  const [historyTick, setHistoryTick] = useState(0);
  const [reviewItems, setReviewItems] = useState<Array<{ orderNumber: string; productName: string; reason: string }>>([]);

  const history = useMemo(() => loadSyncHistory().slice(0, 5), [historyTick, summary]);

  const runCollect = async (marketplaces?: MarketplaceId[]) => {
    if (running) return;
    const health = await checkAgentHealth();
    if (!health.ok) {
      setSummary(health.message || '로컬 프로그램이 실행되지 않았습니다.');
      return;
    }
    setRunning(true);
    const targets = marketplaces || RETURN_MARKETS.map((item) => item.id);
    const nextProgress: Record<string, string> = {};
    targets.forEach((id) => {
      nextProgress[id] = '수집 중';
    });
    setProgress(nextProgress);
    setSummary('반품 수집을 시작했습니다.');

    try {
      const run = await marketplaceApi<SyncRunResult>('/sync', {
        marketplaces: targets,
        lookbackDays: 7,
      });

      const collected: NormalizedReturn[] = [];
      const progressAfter: Record<string, string> = { ...nextProgress };
      let failed = 0;
      run.marketplaces.forEach((item) => {
        progressAfter[item.marketplace] = item.success ? '수집 완료' : '수집 실패';
        if (item.items) collected.push(...item.items);
        if (!item.success) failed += 1;
        const prev = loadConnectionStates()[item.marketplace];
        saveConnectionState({
          marketplace: item.marketplace,
          status: item.success ? 'connected' : prev?.status === 'connected' ? 'api_error' : prev?.status || 'api_error',
          lastTestAt: prev?.lastTestAt,
          lastSuccessSyncAt: item.success ? item.finishedAt : prev?.lastSuccessSyncAt,
          lastError: item.error,
          authError: /인증에 실패|Secret 형식|인증정보/.test(item.error || ''),
        });
      });
      setProgress(progressAfter);

      const applied = applyCollectedReturns(pendingReturns, completedReturns, collected);
      setReviewItems(applied.reviewItems.map((item) => ({
        orderNumber: item.orderNumber,
        productName: item.productName,
        reason: item.reason,
      })));
      appendSyncHistory(
        run.history?.map((record: any) => ({
          ...record,
          newCount: record.marketplace === run.marketplaces[0]?.marketplace ? applied.newCount : record.newCount,
        })) || []
      );
      setHistoryTick((value) => value + 1);

      const lines = [
        `신규 등록 ${applied.newCount}건`,
        `업데이트 ${applied.updatedCount}건`,
        `중복 제외 ${applied.duplicateCount}건`,
        `검토 필요 ${applied.reviewCount}건`,
        `수집 실패 ${failed}개 판매처`,
        `총 소요 ${Math.round(run.elapsedMs / 100) / 10}초`,
        ...run.marketplaces.filter((item) => item.error).map((item) => `${item.marketplace}: ${item.error}`),
      ];
      setSummary(lines.join(' · '));
      onReturnsApplied(applied.pendingReturns, lines.join(' / '));
    } catch (error) {
      setSummary(error instanceof Error ? error.message : '수집 실패');
    } finally {
      setRunning(false);
    }
  };

  const retryFailed = async () => {
    const states = loadConnectionStates();
    const failed = RETURN_MARKETS.map((item) => item.id).filter((id) => {
      const status = states[id]?.status;
      return status === 'api_error' || status === 'auth_error' || status === 'permission_denied';
    });
    if (failed.length === 0) {
      setSummary('재시도할 실패 판매처가 없습니다.');
      return;
    }
    await runCollect(failed);
  };

  const syncSellmate = async () => {
    if (running) return;
    const health = await checkAgentHealth();
    if (!health.ok) {
      setSummary(health.message || '로컬 프로그램이 실행되지 않았습니다.');
      return;
    }
    setRunning(true);
    setProgress({ sellmate: '동기화 중' });
    try {
      const run = await marketplaceApi<SyncRunResult>('/sellmate-sync', {});
      const result = run.marketplaces[0];
      const productsIn = (result?.products || []) as NormalizedProduct[];
      const applied = applySyncedProducts(products, productsIn);
      appendSyncHistory(run.history || []);
      setHistoryTick((value) => value + 1);
      setProgress({ sellmate: result?.success ? '동기화 완료' : '동기화 실패' });
      const message = result?.success
        ? `셀메이트 상품 동기화: 신규 ${applied.newCount}건, 수정 ${applied.updatedCount}건`
        : result?.error || '셀메이트 상품 동기화 실패';
      setSummary(message);
      if (result?.success) onProductsApplied(applied.products, message);
      const prev = loadConnectionStates().sellmate;
      saveConnectionState({
        marketplace: 'sellmate',
        status: result?.success ? 'connected' : 'api_error',
        lastTestAt: prev?.lastTestAt,
        lastSuccessSyncAt: result?.success ? result.finishedAt : prev?.lastSuccessSyncAt,
        lastError: result?.error,
        authError: false,
      });
    } catch (error) {
      setSummary(error instanceof Error ? error.message : '셀메이트 동기화 실패');
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="mb-6 rounded-lg border bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-lg font-semibold">외부 반품 수집</h2>
          <p className="text-sm text-gray-600">필요할 때 버튼을 눌러 이 PC의 로컬 프로그램으로 수집합니다. 수집 중에도 기존 화면은 사용할 수 있습니다.</p>
        </div>
        <a className="text-sm text-blue-600 underline" href="/marketplace/">
          연동 설정
        </a>
      </div>
      <div className="mb-3">
        <AgentStatusBanner />
      </div>
      <div className="flex flex-wrap gap-2 mb-3">
        <button className="rounded bg-blue-600 px-3 py-2 text-white text-sm" onClick={() => runCollect()} disabled={running}>
          전체 반품 수집
        </button>
        {RETURN_MARKETS.map((market) => (
          <button
            key={market.id}
            className="rounded border px-3 py-2 text-sm"
            onClick={() => runCollect([market.id])}
            disabled={running}
          >
            {market.label}만 수집
          </button>
        ))}
        <button className="rounded border px-3 py-2 text-sm" onClick={retryFailed} disabled={running}>
          실패한 판매처만 재시도
        </button>
        <button className="rounded bg-emerald-600 px-3 py-2 text-white text-sm" onClick={syncSellmate} disabled={running}>
          셀메이트 상품 동기화
        </button>
      </div>
      {Object.keys(progress).length > 0 && (
        <ul className="text-sm text-gray-700 mb-2">
          {Object.entries(progress).map(([id, status]) => (
            <li key={id}>
              {id}: {status}
            </li>
          ))}
        </ul>
      )}
      {summary && <div className="text-sm text-gray-800 mb-2">{summary}</div>}
      {reviewItems.length > 0 && (
        <ul className="text-sm text-amber-800 mb-2">
          {reviewItems.map((item, index) => (
            <li key={`${item.orderNumber}-${index}`}>
              검토: {item.orderNumber} {item.productName} — {item.reason}
            </li>
          ))}
        </ul>
      )}
      {history.length > 0 && (
        <div className="text-xs text-gray-500">
          최근 수집 이력:{' '}
          {history.map((item) => `${item.marketplace} ${item.success ? '성공' : '실패'}`).join(', ')}
        </div>
      )}
    </section>
  );
}
