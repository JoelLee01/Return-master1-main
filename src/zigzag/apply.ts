import { ReturnItem } from '@/types/returns';
import { generateReturnItemId, simplifyOptionName } from '@/utils/excel';
import { normalizeVersionToken, parseOptionGroups } from '@/utils/optionMatching';
import { excelDuplicateKey, zigzagDuplicateKey } from './map';
import { ZigzagNormalizedReturn } from './types';

export interface ApplyZigzagResult {
  pendingReturns: ReturnItem[];
  newCount: number;
  updatedCount: number;
  duplicateCount: number;
}

function marketKeyFromReturn(item: ReturnItem): string | null {
  if (item.marketplace !== 'zigzag' || !item.marketplaceClaimId || !item.productOrderNumber || !item.orderNumber) {
    return null;
  }
  return zigzagDuplicateKey({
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

function namesAlign(existing: ReturnItem, incoming: ZigzagNormalizedReturn): boolean {
  const incomingName = normalizeName(incoming.productName);
  if (!incomingName) return false;
  return normalizeName(existing.productName) === incomingName || normalizeName(existing.purchaseName) === incomingName;
}

function excelStyleMatch(existing: ReturnItem, incoming: ZigzagNormalizedReturn): boolean {
  if (!existing.orderNumber || existing.orderNumber !== incoming.orderNumber) return false;
  if (existing.claimType && incoming.claimType && existing.claimType !== incoming.claimType) return false;
  if (!namesAlign(existing, incoming)) return false;
  const existingOption = optionSignature(existing.optionName);
  const incomingOption = optionSignature(incoming.optionName);
  if (!existingOption || existingOption === '|||' || !incomingOption || incomingOption === '|||') {
    return excelDuplicateKey(existing) === excelDuplicateKey({
      customerName: incoming.customerName,
      orderNumber: incoming.orderNumber,
      productName: incoming.productName,
      optionName: incoming.optionName,
      returnTrackingNumber: existing.returnTrackingNumber,
    });
  }
  return existingOption === incomingOption;
}

function nextPickup(existing: ReturnItem, incoming: ZigzagNormalizedReturn): { value: string; changed: boolean } {
  const incomingPickup = incoming.pickupTrackingNumber || '';
  const existingPickup = existing.pickupTrackingNumber || '';
  if (incomingPickup && incomingPickup !== existingPickup) {
    return { value: incomingPickup, changed: true };
  }
  return { value: existingPickup, changed: false };
}

function pickupOnlyMerge(existing: ReturnItem, incoming: ZigzagNormalizedReturn): ReturnItem {
  const pickup = nextPickup(existing, incoming);
  return {
    ...existing,
    pickupTrackingNumber: pickup.value,
    pickupShippingCompany: incoming.pickupShippingCompany || existing.pickupShippingCompany,
    marketplace: existing.marketplace || 'zigzag',
    marketplaceClaimId: existing.marketplaceClaimId || incoming.claimId,
    productOrderNumber: existing.productOrderNumber || incoming.productOrderNumber,
    claimType: existing.claimType || incoming.claimType,
  };
}

export function applyZigzagCollectedReturns(
  pendingReturns: ReturnItem[],
  completedReturns: ReturnItem[],
  collected: ZigzagNormalizedReturn[]
): ApplyZigzagResult {
  const nextPending = pendingReturns.map((item) => ({ ...item }));
  let newCount = 0;
  let updatedCount = 0;
  let duplicateCount = 0;

  for (const incoming of collected) {
    const marketKey = zigzagDuplicateKey(incoming);

    const completedMarket = completedReturns.find((item) => marketKeyFromReturn(item) === marketKey);
    if (completedMarket) {
      duplicateCount += 1;
      continue;
    }

    const completedExcel = completedReturns.filter((item) => excelStyleMatch(item, incoming));
    if (completedExcel.length >= 1) {
      duplicateCount += 1;
      continue;
    }

    const pendingMarketIndex = nextPending.findIndex((item) => marketKeyFromReturn(item) === marketKey);
    if (pendingMarketIndex >= 0) {
      const existing = nextPending[pendingMarketIndex];
      if (existing.status === 'COMPLETED') {
        duplicateCount += 1;
        continue;
      }
      const pickup = nextPickup(existing, incoming);
      nextPending[pendingMarketIndex] = pickupOnlyMerge(existing, incoming);
      if (pickup.changed) updatedCount += 1;
      else duplicateCount += 1;
      continue;
    }

    const pendingExcel = nextPending
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => excelStyleMatch(item, incoming));
    if (pendingExcel.length === 1) {
      const { item: existing, index } = pendingExcel[0];
      if (existing.status === 'COMPLETED') {
        duplicateCount += 1;
        continue;
      }
      const pickup = nextPickup(existing, incoming);
      nextPending[index] = pickupOnlyMerge(existing, incoming);
      if (pickup.changed) updatedCount += 1;
      else duplicateCount += 1;
      continue;
    }
    if (pendingExcel.length > 1) {
      duplicateCount += 1;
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
      marketplace: 'zigzag',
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
  };
}

export function classifyZigzagPreview(
  pendingReturns: ReturnItem[],
  completedReturns: ReturnItem[],
  collected: ZigzagNormalizedReturn[]
) {
  const applied = applyZigzagCollectedReturns(pendingReturns, completedReturns, collected);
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
