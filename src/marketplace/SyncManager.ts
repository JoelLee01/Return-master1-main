import { decryptCredentials } from './CredentialManager';
import { getConnector, RETURN_MARKETPLACES } from './connectors';
import { acquireSyncLock, releaseSyncLock } from './SyncHistoryManager';
import {
  EncryptedPayload,
  MarketplaceId,
  NormalizedProduct,
  NormalizedReturn,
  SyncMarketplaceResult,
  SyncRunResult,
} from './types';

function newRunId(): string {
  return `sync_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

async function runOne(
  marketplace: MarketplaceId,
  encrypted: EncryptedPayload | undefined,
  lookbackDays: number,
  mode: 'returns' | 'products'
): Promise<SyncMarketplaceResult> {
  const startedAt = new Date().toISOString();
  const base: SyncMarketplaceResult = {
    marketplace,
    success: false,
    status: 'running',
    newCount: 0,
    updatedCount: 0,
    duplicateCount: 0,
    failedCount: 0,
    startedAt,
  };

  if (!encrypted && marketplace !== 'zigzag') {
    return {
      ...base,
      status: 'failed',
      finishedAt: new Date().toISOString(),
      error: '인증정보가 등록되지 않았습니다.',
      failedCount: 1,
    };
  }

  try {
    const credentials = encrypted ? decryptCredentials(encrypted) : {};
    const connector = getConnector(marketplace);
    if (mode === 'products') {
      if (!connector.syncProducts) {
        throw new Error('이 판매처는 상품 동기화를 지원하지 않습니다.');
      }
      const synced = await connector.syncProducts(credentials);
      return {
        ...base,
        success: synced.errors.length === 0,
        status: synced.errors.length === 0 ? 'success' : 'failed',
        failedCount: synced.failedCount,
        error: synced.errors[0],
        products: synced.items,
        finishedAt: new Date().toISOString(),
      };
    }

    if (!connector.collectReturns) {
      throw new Error('이 판매처는 반품 수집을 지원하지 않습니다.');
    }
    const collected = await connector.collectReturns(credentials, lookbackDays);
    return {
      ...base,
      success: collected.errors.length === 0,
      status: collected.errors.length === 0 ? 'success' : 'failed',
      failedCount: collected.failedCount,
      error: collected.errors[0],
      items: collected.items,
      finishedAt: new Date().toISOString(),
    };
  } catch (error) {
    return {
      ...base,
      status: 'failed',
      failedCount: 1,
      error: error instanceof Error ? error.message : '수집 중 오류가 발생했습니다.',
      finishedAt: new Date().toISOString(),
    };
  }
}

export async function collectMarketplaceReturns(options: {
  marketplaces?: MarketplaceId[];
  credentials: Partial<Record<MarketplaceId, EncryptedPayload>>;
  lookbackDays?: number;
}): Promise<SyncRunResult> {
  const runId = newRunId();
  if (!acquireSyncLock('returns')) {
    throw new Error('이미 반품 수집이 진행 중입니다.');
  }

  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const targets = (options.marketplaces?.length ? options.marketplaces : RETURN_MARKETPLACES)
    .filter((id) => id !== 'sellmate');
  const lookbackDays = options.lookbackDays ?? 7;

  try {
    const settled = await Promise.allSettled(
      targets.map((marketplace) => runOne(marketplace, options.credentials[marketplace], lookbackDays, 'returns'))
    );

    const marketplaces: SyncMarketplaceResult[] = settled.map((result, index) => {
      if (result.status === 'fulfilled') return result.value;
      return {
        marketplace: targets[index],
        success: false,
        status: 'failed',
        newCount: 0,
        updatedCount: 0,
        duplicateCount: 0,
        failedCount: 1,
        error: result.reason instanceof Error ? result.reason.message : '수집 실패',
        startedAt,
        finishedAt: new Date().toISOString(),
      };
    });

    const finished = Date.now();
    return {
      runId,
      startedAt,
      finishedAt: new Date(finished).toISOString(),
      elapsedMs: finished - started,
      marketplaces,
    };
  } finally {
    releaseSyncLock('returns');
  }
}

export async function syncSellmateProducts(encrypted?: EncryptedPayload): Promise<SyncRunResult> {
  const runId = newRunId();
  if (!acquireSyncLock('sellmate')) {
    throw new Error('이미 셀메이트 상품 동기화가 진행 중입니다.');
  }
  const started = Date.now();
  try {
    const result = await runOne('sellmate', encrypted, 1, 'products');
    const finished = Date.now();
    return {
      runId,
      startedAt: new Date(started).toISOString(),
      finishedAt: new Date(finished).toISOString(),
      elapsedMs: finished - started,
      marketplaces: [result],
    };
  } finally {
    releaseSyncLock('sellmate');
  }
}

export function flattenCollectedItems(run: SyncRunResult): NormalizedReturn[] {
  return run.marketplaces.flatMap((item) => item.items || []);
}

export function flattenCollectedProducts(run: SyncRunResult): NormalizedProduct[] {
  return run.marketplaces.flatMap((item) => item.products || []);
}
