import type { ProductInfo, ReturnItem, ReturnState, SmartStoreProductInfo } from '@/types/returns';
import { encodeLegacyId, hasUnpairedSurrogates, stripUnpairedSurrogates } from '@/lib/data/unicodeId';

export interface SnapshotIds extends ReturnState {
  smartStoreProducts: SmartStoreProductInfo[];
}

export interface IdRemap {
  table: 'returns' | 'products' | 'smartstore_products';
  from: string;
  to: string;
}

function shortHash(value: string): string {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(16);
}

function allocateSafeId(original: string, used: Set<string>): string {
  if (!hasUnpairedSurrogates(original)) return original;
  const stripped = stripUnpairedSurrogates(original);
  let candidate = stripped || `fixed_${shortHash(original)}`;
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  let suffix = 1;
  while (used.has(`${candidate}_u${suffix}`)) suffix += 1;
  const unique = `${candidate}_u${suffix}`;
  used.add(unique);
  return unique;
}

function remapItems<T extends { id: string }>(
  items: T[],
  table: IdRemap['table'],
  used: Set<string>,
  remaps: IdRemap[],
  attachLegacy: (item: T, originalId: string) => T
): T[] {
  return items.map((item) => {
    const nextId = allocateSafeId(item.id, used);
    if (nextId === item.id) return item;
    remaps.push({ table, from: item.id, to: nextId });
    return attachLegacy({ ...item, id: nextId }, item.id);
  });
}

export function sanitizeBusinessSnapshot(snapshot: SnapshotIds): {
  snapshot: SnapshotIds;
  remaps: IdRemap[];
} {
  const remaps: IdRemap[] = [];
  const usedReturnIds = new Set(
    [...snapshot.pendingReturns, ...snapshot.completedReturns]
      .map((item) => item.id)
      .filter((id) => !hasUnpairedSurrogates(id))
  );
  const usedProductIds = new Set(
    snapshot.products.map((item) => item.id).filter((id) => !hasUnpairedSurrogates(id))
  );
  const usedSmartStoreIds = new Set(
    snapshot.smartStoreProducts.map((item) => item.id).filter((id) => !hasUnpairedSurrogates(id))
  );

  const withReturnLegacy = (item: ReturnItem, originalId: string): ReturnItem => ({
    ...item,
    legacyId: item.legacyId || encodeLegacyId(originalId),
  });
  const withProductLegacy = (item: ProductInfo, originalId: string): ProductInfo => ({
    ...item,
    legacyId: item.legacyId || encodeLegacyId(originalId),
  });
  const withSmartStore = (item: SmartStoreProductInfo): SmartStoreProductInfo => item;

  const pendingReturns = remapItems(snapshot.pendingReturns, 'returns', usedReturnIds, remaps, withReturnLegacy);
  const completedReturns = remapItems(snapshot.completedReturns, 'returns', usedReturnIds, remaps, withReturnLegacy);
  const products = remapItems(snapshot.products, 'products', usedProductIds, remaps, withProductLegacy);
  const smartStoreProducts = remapItems(
    snapshot.smartStoreProducts,
    'smartstore_products',
    usedSmartStoreIds,
    remaps,
    withSmartStore
  );

  const productIdMap = new Map(
    remaps.filter((remap) => remap.table === 'products').map((remap) => [remap.from, remap.to])
  );
  const patchProductRef = (item: ReturnItem): ReturnItem => {
    if (!item.productId || !productIdMap.has(item.productId)) return item;
    return { ...item, productId: productIdMap.get(item.productId) };
  };

  return {
    remaps,
    snapshot: {
      pendingReturns: pendingReturns.map(patchProductRef),
      completedReturns: completedReturns.map(patchProductRef),
      products,
      smartStoreProducts,
    },
  };
}
