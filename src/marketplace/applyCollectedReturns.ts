import { ReturnItem, ProductInfo } from '@/types/returns';
import { generateProductItemId, generateReturnItemId, simplifyOptionName } from '@/utils/excel';
import { normalizeVersionToken, parseOptionGroups } from '@/utils/optionMatching';
import { marketplaceDuplicateKey } from './DataNormalizer';
import { NormalizedProduct, NormalizedReturn } from './types';

export interface MatchReviewItem {
  reason: string;
  marketplace: string;
  orderNumber: string;
  productName: string;
  optionName: string;
  quantity: number;
  claimId: string;
  candidateIds: string[];
}

export interface ApplyReturnsResult {
  pendingReturns: ReturnItem[];
  newCount: number;
  updatedCount: number;
  duplicateCount: number;
  reviewCount: number;
  reviewItems: MatchReviewItem[];
}

function marketplaceKeyFromReturn(item: ReturnItem): string | null {
  if (!item.marketplace || !item.marketplaceClaimId || !item.productOrderNumber || !item.orderNumber) {
    return null;
  }
  return marketplaceDuplicateKey({
    marketplace: item.marketplace,
    claimId: item.marketplaceClaimId,
    productOrderNumber: item.productOrderNumber,
    orderNumber: item.orderNumber,
  });
}

function normalizeName(value?: string): string {
  return (value || '').replace(/\s+/g, '').trim().toLowerCase();
}

function optionSignature(optionName?: string): string {
  const simplified = simplifyOptionName(optionName || '') || optionName || '';
  const groups = parseOptionGroups(simplified);
  const colors = [...groups.colors].map((value) => value.toLowerCase()).sort();
  const sizes = [...groups.sizes, ...groups.letterSizes].map((value) => value.toLowerCase()).sort();
  const lengths = [...groups.lengths].map((value) => value.toLowerCase()).sort();
  const versions = [...groups.versions].map((value) => normalizeVersionToken(value)).sort();
  return `${colors.join(',')}|${sizes.join(',')}|${lengths.join(',')}|${versions.join(',')}`;
}

function namesAlign(existing: ReturnItem, incoming: NormalizedReturn): boolean {
  const incomingName = normalizeName(incoming.productName);
  if (!incomingName) return false;
  return normalizeName(existing.productName) === incomingName || normalizeName(existing.purchaseName) === incomingName;
}

function confidentExcelMatch(existing: ReturnItem, incoming: NormalizedReturn): boolean {
  if (!existing.orderNumber || existing.orderNumber !== incoming.orderNumber) return false;
  if ((existing.quantity || 1) !== (incoming.quantity || 1)) return false;
  if (!namesAlign(existing, incoming)) return false;
  const existingOption = optionSignature(existing.optionName);
  const incomingOption = optionSignature(incoming.optionName);
  if (!existingOption || existingOption === '|||' || !incomingOption || incomingOption === '|||') return false;
  return existingOption === incomingOption;
}

function optionComparable(optionName?: string): boolean {
  const signature = optionSignature(optionName);
  return Boolean(signature && signature !== '|||');
}

function uncertainMatch(existing: ReturnItem, incoming: NormalizedReturn): boolean {
  if (!existing.orderNumber || existing.orderNumber !== incoming.orderNumber) return false;
  if ((existing.quantity || 1) !== (incoming.quantity || 1)) return false;
  const existingOption = optionSignature(existing.optionName);
  const incomingOption = optionSignature(incoming.optionName);
  if (optionComparable(existing.optionName) && optionComparable(incoming.optionName) && existingOption !== incomingOption) {
    return false;
  }
  const nameMatch = namesAlign(existing, incoming);
  const optionMatch = Boolean(existingOption && incomingOption && existingOption === incomingOption && existingOption !== '|||');
  if (nameMatch && optionMatch) return false;
  return nameMatch || optionMatch;
}

function nextPickup(existing: ReturnItem, incoming: NormalizedReturn): { value: string; changed: boolean } {
  const incomingPickup = incoming.pickupTrackingNumber || '';
  const existingPickup = existing.pickupTrackingNumber || '';
  if (incoming.marketplace === 'zigzag') {
    if (incomingPickup && incomingPickup !== existingPickup) {
      return { value: incomingPickup, changed: true };
    }
    return { value: existingPickup, changed: false };
  }
  if (!existingPickup && incomingPickup) {
    return { value: incomingPickup, changed: true };
  }
  return { value: existingPickup, changed: false };
}

function mergeExistingReturn(existing: ReturnItem, incoming: NormalizedReturn, pickupOnly: boolean): ReturnItem {
  const pickup = nextPickup(existing, incoming);
  if (pickupOnly) {
    return {
      ...existing,
      pickupTrackingNumber: pickup.value,
    };
  }
  return {
    ...existing,
    pickupTrackingNumber: pickup.value,
    marketplace: existing.marketplace || incoming.marketplace,
    marketplaceClaimId: existing.marketplaceClaimId || incoming.claimId,
    productOrderNumber: existing.productOrderNumber || incoming.productOrderNumber,
    marketplaceStatus: incoming.marketplaceStatus || existing.marketplaceStatus,
    collectStatus: incoming.collectStatus || existing.collectStatus,
    detailReason: existing.detailReason || incoming.detailReason,
    customProductCode: existing.customProductCode || incoming.customProductCode,
    zigzagProductCode: existing.zigzagProductCode || incoming.customProductCode || '',
    barcode: existing.barcode,
    quantity: existing.quantity,
    status: existing.status,
    completedAt: existing.completedAt,
    customerPhone: existing.customerPhone || incoming.customerPhone,
    requestedAt: existing.requestedAt || incoming.requestedAt,
    claimType: existing.claimType || incoming.claimType,
    pickupShippingCompany: existing.pickupShippingCompany || incoming.pickupShippingCompany,
  };
}

function reviewOf(incoming: NormalizedReturn, reason: string, candidates: ReturnItem[]): MatchReviewItem {
  return {
    reason,
    marketplace: incoming.marketplace,
    orderNumber: incoming.orderNumber,
    productName: incoming.productName,
    optionName: incoming.optionName,
    quantity: incoming.quantity || 1,
    claimId: incoming.claimId,
    candidateIds: candidates.map((item) => item.id),
  };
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
  const reviewItems: MatchReviewItem[] = [];

  for (const incoming of collected) {
    const marketKey = marketplaceDuplicateKey(incoming);

    const completedMarket = completedReturns.find((item) => marketplaceKeyFromReturn(item) === marketKey);
    if (completedMarket) {
      duplicateCount += 1;
      continue;
    }

    const completedConfident = completedReturns.filter((item) => confidentExcelMatch(item, incoming));
    if (completedConfident.length === 1) {
      duplicateCount += 1;
      continue;
    }
    if (completedConfident.length > 1) {
      reviewItems.push(reviewOf(incoming, '입고완료 후보가 여러 건이라 자동 연결하지 않았습니다.', completedConfident));
      continue;
    }

    const completedUncertain = completedReturns.filter((item) => uncertainMatch(item, incoming));
    if (completedUncertain.length > 0) {
      reviewItems.push(reviewOf(incoming, '입고완료 데이터와 일부만 일치해 검토 대상으로 남겼습니다.', completedUncertain));
      continue;
    }

    const pendingMarketIndex = nextPending.findIndex((item) => marketplaceKeyFromReturn(item) === marketKey);
    if (pendingMarketIndex >= 0) {
      const existing = nextPending[pendingMarketIndex];
      if (existing.status === 'COMPLETED') {
        duplicateCount += 1;
        continue;
      }
      const pickupOnly = incoming.marketplace === 'zigzag';
      const pickup = nextPickup(existing, incoming);
      const changed = pickup.changed || (!pickupOnly && (
        (incoming.marketplaceStatus && incoming.marketplaceStatus !== existing.marketplaceStatus) ||
        (!existing.marketplaceClaimId && Boolean(incoming.claimId))
      ));
      nextPending[pendingMarketIndex] = mergeExistingReturn(existing, incoming, pickupOnly);
      if (changed) updatedCount += 1;
      else duplicateCount += 1;
      continue;
    }

    const pendingConfident = nextPending
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !item.marketplaceClaimId && confidentExcelMatch(item, incoming));
    if (pendingConfident.length === 1) {
      const { item: existing, index } = pendingConfident[0];
      if (existing.status === 'COMPLETED') {
        duplicateCount += 1;
        continue;
      }
      nextPending[index] = mergeExistingReturn(existing, incoming, false);
      if (incoming.marketplace === 'zigzag') {
        nextPending[index] = {
          ...nextPending[index],
          marketplace: incoming.marketplace,
          marketplaceClaimId: incoming.claimId,
          productOrderNumber: incoming.productOrderNumber,
          claimType: incoming.claimType,
        };
      }
      updatedCount += 1;
      continue;
    }
    if (pendingConfident.length > 1) {
      reviewItems.push(reviewOf(incoming, '대기 후보가 여러 건이라 자동 병합하지 않았습니다.', pendingConfident.map((entry) => entry.item)));
      continue;
    }

    const pendingUncertain = nextPending.filter((item) => uncertainMatch(item, incoming));
    if (pendingUncertain.length > 0) {
      reviewItems.push(reviewOf(incoming, '엑셀 데이터와 일부만 일치해 자동 병합하지 않았습니다.', pendingUncertain));
      continue;
    }

    nextPending.push({
      id: generateReturnItemId(incoming.orderNumber, incoming.productName, incoming.optionName, incoming.quantity),
      customerName: incoming.customerName || '',
      customerPhone: incoming.customerPhone,
      orderNumber: incoming.orderNumber,
      productName: incoming.productName,
      optionName: incoming.optionName || '',
      quantity: incoming.quantity || 1,
      returnTrackingNumber: '',
      pickupTrackingNumber: incoming.pickupTrackingNumber || '',
      pickupShippingCompany: incoming.pickupShippingCompany,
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
      requestedAt: incoming.requestedAt,
      claimType: incoming.claimType,
    });
    newCount += 1;
  }

  return {
    pendingReturns: nextPending,
    newCount,
    updatedCount,
    duplicateCount,
    reviewCount: reviewItems.length,
    reviewItems,
  };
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

export function classifyCollectedPreview(
  pendingReturns: ReturnItem[],
  completedReturns: ReturnItem[],
  collected: NormalizedReturn[]
) {
  const applied = applyCollectedReturns(pendingReturns, completedReturns, collected);
  const previousIds = new Set(pendingReturns.map((item) => item.id));
  const newItems = applied.pendingReturns.filter((item) => !previousIds.has(item.id));
  const invoiceUpdates = applied.pendingReturns.filter((item) => {
    const previous = pendingReturns.find((entry) => entry.id === item.id);
    return Boolean(previous && (previous.pickupTrackingNumber || '') !== (item.pickupTrackingNumber || ''));
  });
  return {
    ...applied,
    newItems,
    invoiceUpdates,
  };
}
