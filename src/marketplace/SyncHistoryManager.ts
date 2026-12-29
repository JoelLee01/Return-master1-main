import { MarketplaceId, SyncMarketplaceResult, SyncRunResult } from './types';

export interface SyncHistoryRecord {
  runId: string;
  marketplace: MarketplaceId;
  startedAt: string;
  finishedAt: string;
  success: boolean;
  newCount: number;
  updatedCount: number;
  duplicateCount: number;
  error?: string;
}

const locks = new Map<string, number>();
const LOCK_TTL_MS = 5 * 60 * 1000;

export function acquireSyncLock(scope: string): boolean {
  const now = Date.now();
  const existing = locks.get(scope);
  if (existing && now - existing < LOCK_TTL_MS) return false;
  locks.set(scope, now);
  return true;
}

export function releaseSyncLock(scope: string) {
  locks.delete(scope);
}

export function toHistoryRecords(run: SyncRunResult): SyncHistoryRecord[] {
  return run.marketplaces.map((item: SyncMarketplaceResult) => ({
    runId: run.runId,
    marketplace: item.marketplace,
    startedAt: item.startedAt,
    finishedAt: item.finishedAt || run.finishedAt,
    success: item.success,
    newCount: item.newCount,
    updatedCount: item.updatedCount,
    duplicateCount: item.duplicateCount,
    error: item.error,
  }));
}
