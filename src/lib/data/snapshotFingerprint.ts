import type { ProductInfo, ReturnItem, ReturnState, SmartStoreProductInfo } from '@/types/returns';

export interface FingerprintSnapshot {
  pendingReturns: ReturnItem[];
  completedReturns: ReturnItem[];
  products: ProductInfo[];
  smartStoreProducts: SmartStoreProductInfo[];
}

export function businessSnapshotFingerprint(snapshot: FingerprintSnapshot): string {
  const returns = [...snapshot.pendingReturns, ...snapshot.completedReturns]
    .map((item) => `${item.id}\t${item.status}\t${item.barcode || ''}\t${item.pickupTrackingNumber || ''}`)
    .join('\n');
  const products = snapshot.products.map((item) => item.id).join('\n');
  const smartStore = snapshot.smartStoreProducts.map((item) => item.id).join('\n');
  return `${returns}\n|\n${products}\n|\n${smartStore}`;
}

export function shouldSkipRemotePersist(
  current: FingerprintSnapshot,
  committed: { state: ReturnState; smartStoreProducts: SmartStoreProductInfo[] } | null
): boolean {
  if (!committed) return false;
  return businessSnapshotFingerprint(current) === businessSnapshotFingerprint({
    pendingReturns: committed.state.pendingReturns,
    completedReturns: committed.state.completedReturns,
    products: committed.state.products,
    smartStoreProducts: committed.smartStoreProducts,
  });
}
