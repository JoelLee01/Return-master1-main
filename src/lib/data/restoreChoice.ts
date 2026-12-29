import type { ProductInfo, ReturnItem, SmartStoreProductInfo } from '@/types/returns';
import type { BackupFile } from '@/lib/data/backup';

export type RestoreChoice = 'keep' | 'replace';

export interface RestoreSnapshot {
  pendingReturns: ReturnItem[];
  completedReturns: ReturnItem[];
  products: ProductInfo[];
  smartStoreProducts: SmartStoreProductInfo[];
}

export function snapshotFromBackup(
  backup: BackupFile,
  currentSmartStore: SmartStoreProductInfo[]
): RestoreSnapshot {
  return {
    pendingReturns: backup.pendingReturns || [],
    completedReturns: backup.completedReturns || [],
    products: backup.products || [],
    smartStoreProducts: backup.smartStoreProducts?.length
      ? backup.smartStoreProducts
      : currentSmartStore,
  };
}

export function applyRestoreChoice(
  current: RestoreSnapshot,
  incoming: RestoreSnapshot,
  choice: RestoreChoice
): { applied: boolean; next: RestoreSnapshot } {
  if (choice === 'keep') {
    return { applied: false, next: current };
  }
  return { applied: true, next: incoming };
}
