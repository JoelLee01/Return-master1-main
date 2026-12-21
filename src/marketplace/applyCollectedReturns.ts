import { ReturnItem, ProductInfo } from '@/types/returns';
import { generateProductItemId, generateReturnItemId } from '@/utils/excel';
import { legacyReturnKey, marketplaceDuplicateKey } from './DataNormalizer';
import { NormalizedProduct, NormalizedReturn } from './types';

export interface ApplyReturnsResult {
  pendingReturns: ReturnItem[];
  newCount: number;
  updatedCount: number;
  duplicateCount: number;
}

function marketplaceKeyFromReturn(item: ReturnItem): string | null {
  if (!item.marketplace || !item.marketplaceClaimId) return null;
  return marketplaceDuplicateKey({
    marketplace: item.marketplace,
    claimId: item.marketplaceClaimId,
    productOrderNumber: item.productOrderNumber,
    orderNumber: item.orderNumber,
    optionName: item.optionName,
    quantity: item.quantity,
  });
}

function softKey(item: { orderNumber?: string; productName?: string; optionName?: string; quantity?: number }): string {
  return `${item.orderNumber || ''}|${item.productName || ''}|${item.optionName || ''}|${item.quantity || 1}`;
}

export function applyCollectedReturns(
  pendingReturns: ReturnItem[],
  completedReturns: ReturnItem[],
  collected: NormalizedReturn[]
): ApplyReturnsResult {
  const nextPending = pendingReturns.map((item) => ({ ...item }));
  let newCount = 0;
  let updatedCount = 0;
  let duplicateCount = 0;

  const completedKeys = new Set<string>();
  for (const item of completedReturns) {
    const marketKey = marketplaceKeyFromReturn(item);
    if (marketKey) completedKeys.add(marketKey);
    completedKeys.add(legacyReturnKey(item));
    completedKeys.add(softKey(item));
  }

  for (const incoming of collected) {
    const marketKey = marketplaceDuplicateKey(incoming);
    if (completedKeys.has(marketKey) || completedKeys.has(softKey(incoming))) {
      duplicateCount += 1;
      continue;
    }

    const existingIndex = nextPending.findIndex((item) => {
      const existingMarketKey = marketplaceKeyFromReturn(item);
      if (existingMarketKey && existingMarketKey === marketKey) return true;
      return softKey(item) === softKey(incoming);
    });

    if (existingIndex >= 0) {
      const existing = nextPending[existingIndex];
      if (existing.status === 'COMPLETED') {
        duplicateCount += 1;
        continue;
      }

      const pickup = incoming.pickupTrackingNumber || existing.pickupTrackingNumber;
      const changed =
        (pickup && pickup !== existing.pickupTrackingNumber) ||
        (incoming.marketplaceStatus && incoming.marketplaceStatus !== existing.marketplaceStatus) ||
        (!existing.marketplaceClaimId && incoming.claimId);

      nextPending[existingIndex] = {
        ...existing,
        pickupTrackingNumber: existing.pickupTrackingNumber || incoming.pickupTrackingNumber,
        marketplace: existing.marketplace || incoming.marketplace,
        marketplaceClaimId: existing.marketplaceClaimId || incoming.claimId,
        productOrderNumber: existing.productOrderNumber || incoming.productOrderNumber,
        marketplaceStatus: incoming.marketplaceStatus || existing.marketplaceStatus,
        collectStatus: incoming.collectStatus || existing.collectStatus,
        detailReason: existing.detailReason || incoming.detailReason,
        customProductCode: existing.customProductCode || incoming.customProductCode,
        zigzagProductCode: existing.zigzagProductCode || incoming.customProductCode || '',
        barcode: existing.barcode,
        status: existing.status,
      };

      if (changed) updatedCount += 1;
      else duplicateCount += 1;
      continue;
    }

    const created: ReturnItem = {
      id: generateReturnItemId(incoming.orderNumber, incoming.productName, incoming.optionName, incoming.quantity),
      customerName: incoming.customerName || '',
      orderNumber: incoming.orderNumber,
      productName: incoming.productName,
      optionName: incoming.optionName || '',
      quantity: incoming.quantity || 1,
      returnTrackingNumber: '',
      pickupTrackingNumber: incoming.pickupTrackingNumber || '',
      returnReason: incoming.returnReason || '',
      barcode: '',
      zigzagProductCode: incoming.customProductCode || '',
      customProductCode: incoming.customProductCode,
      status: 'PENDING',
      detailReason: incoming.detailReason,
      marketplace: incoming.marketplace,
      marketplaceClaimId: incoming.claimId,
      productOrderNumber: incoming.productOrderNumber,
      marketplaceStatus: incoming.marketplaceStatus,
      collectStatus: incoming.collectStatus,
    };
    nextPending.push(created);
    newCount += 1;
  }

  return { pendingReturns: nextPending, newCount, updatedCount, duplicateCount };
}

export interface ApplyProductsResult {
  products: ProductInfo[];
  newCount: number;
  updatedCount: number;
  duplicateCount: number;
}

export function applySyncedProducts(existing: ProductInfo[], incoming: NormalizedProduct[]): ApplyProductsResult {
  const next = existing.map((item) => ({ ...item }));
  let newCount = 0;
  let updatedCount = 0;
  let duplicateCount = 0;
  const indexByBarcode = new Map(next.map((item, index) => [item.barcode, index]));

  for (const product of incoming) {
    const found = indexByBarcode.get(product.barcode);
    if (found === undefined) {
      next.push({
        id: generateProductItemId(product.barcode, product.productName),
        barcode: product.barcode,
        productName: product.productName,
        purchaseName: product.purchaseName || product.productName,
        optionName: product.optionName || '',
        zigzagProductCode: product.zigzagProductCode || '',
        customProductCode: product.customProductCode,
      });
      indexByBarcode.set(product.barcode, next.length - 1);
      newCount += 1;
      continue;
    }

    const current = next[found];
    const changed =
      (product.productName && product.productName !== current.productName) ||
      (product.optionName && product.optionName !== current.optionName) ||
      (product.purchaseName && product.purchaseName !== current.purchaseName) ||
      (product.customProductCode && product.customProductCode !== current.customProductCode);

    if (!changed) {
      duplicateCount += 1;
      continue;
    }

    next[found] = {
      ...current,
      productName: product.productName || current.productName,
      purchaseName: product.purchaseName || current.purchaseName,
      optionName: product.optionName || current.optionName,
      zigzagProductCode: product.zigzagProductCode || current.zigzagProductCode,
      customProductCode: product.customProductCode || current.customProductCode,
      barcode: current.barcode,
    };
    updatedCount += 1;
  }

  return { products: next, newCount, updatedCount, duplicateCount };
}
