import { simplifyOptionName, simplifyReturnReason } from '@/utils/excel';
import { NormalizedProduct, NormalizedReturn, ReturnMarketplaceId } from './types';

function text(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function qty(value: unknown): number {
  const parsed = parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function requestedAtIso(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 1e11) return new Date(numeric).toISOString();
  if (Number.isFinite(numeric) && numeric > 1e9) return new Date(numeric * 1000).toISOString();
  const parsed = new Date(String(value));
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  return String(value);
}

export function normalizeSmartstoreReturn(detail: any): NormalizedReturn | null {
  const order = detail?.order || {};
  const productOrder = detail?.productOrder || {};
  const currentClaim = detail?.currentClaim || {};
  const returnClaim = currentClaim.return || productOrder.return || {};
  const claimType = text(currentClaim.claimType || productOrder.claimType || returnClaim.claimType);
  const claimStatus = text(currentClaim.claimStatus || productOrder.claimStatus || returnClaim.claimStatus);

  if (claimType && claimType !== 'RETURN') return null;
  if (claimStatus && ['RETURN_REJECT', 'CANCEL_DONE', 'CANCEL_REQUEST'].includes(claimStatus) && claimType !== 'RETURN') {
    return null;
  }
  if (!claimType && !claimStatus.startsWith('RETURN') && !['COLLECTING', 'COLLECT_DONE'].includes(claimStatus)) {
    return null;
  }

  const orderNumber = text(order.orderId);
  const productOrderNumber = text(productOrder.productOrderId);
  const productName = text(productOrder.productName);
  if (!orderNumber || !productName) return null;

  const optionName = simplifyOptionName(text(productOrder.productOption));
  const reason = text(returnClaim.returnReason || returnClaim.claimRequestReason || productOrder.claimRequestReason);
  const pickup = text(returnClaim.collectTrackingNumber);

  return {
    marketplace: 'smartstore',
    claimId: text(returnClaim.claimId || currentClaim.claimId || productOrderNumber),
    orderNumber,
    productOrderNumber,
    customerName: text(order.ordererName),
    productName,
    optionName,
    quantity: qty(returnClaim.requestQuantity || productOrder.quantity),
    returnReason: simplifyReturnReason(reason) || reason,
    detailReason: text(returnClaim.returnDetailedReason) || undefined,
    pickupTrackingNumber: pickup || undefined,
    marketplaceStatus: claimStatus || undefined,
    collectStatus: text(returnClaim.collectStatus) || undefined,
    requestedAt: text(returnClaim.claimRequestDate || productOrder.claimRequestDate) || undefined,
    customProductCode: text(productOrder.sellerProductCode || productOrder.optionManageCode) || undefined,
  };
}

export function normalizeCoupangReturn(receipt: any, item: any): NormalizedReturn | null {
  if (text(receipt?.receiptType) && text(receipt.receiptType) !== 'RETURN') return null;
  const orderNumber = text(receipt?.orderId);
  const productName = text(item?.sellerProductName || item?.vendorItemPackageName);
  if (!orderNumber || !productName) return null;

  const invoice = Array.isArray(receipt?.returnDeliveryDtos)
    ? text(receipt.returnDeliveryDtos.find((d: any) => text(d?.deliveryInvoiceNo))?.deliveryInvoiceNo)
    : '';
  const reason = text(receipt?.reasonCodeText || receipt?.cancelReasonCategory2 || receipt?.cancelReason);

  return {
    marketplace: 'coupang',
    claimId: text(receipt?.receiptId),
    orderNumber,
    productOrderNumber: text(item?.vendorItemId || item?.shipmentBoxId),
    customerName: text(receipt?.requesterName),
    productName,
    optionName: simplifyOptionName(text(item?.vendorItemName)),
    quantity: qty(item?.cancelCount),
    returnReason: simplifyReturnReason(reason) || reason,
    detailReason: text(receipt?.cancelReason) || undefined,
    pickupTrackingNumber: invoice || undefined,
    marketplaceStatus: text(receipt?.receiptStatus) || undefined,
    collectStatus: text(receipt?.returnDeliveryType) || undefined,
    requestedAt: text(receipt?.createdAt) || undefined,
    customProductCode: text(item?.sellerProductId) || undefined,
  };
}

export function normalizeZigzagReturn(item: any, preferredType?: 'RETURN' | 'EXCHANGE'): NormalizedReturn | null {
  const requests = Array.isArray(item?.active_request_list) ? item.active_request_list : [];
  const wanted = preferredType || 'RETURN';
  const request =
    requests.find((entry: any) => text(entry?.type) === wanted) ||
    (wanted === 'RETURN' ? item?.active_request : null);
  const requestType = text(request?.type) as 'RETURN' | 'EXCHANGE' | '';
  if (!request || (requestType && requestType !== wanted && requestType !== 'RETURN' && requestType !== 'EXCHANGE')) {
    return null;
  }
  if (requestType && requestType !== wanted) return null;

  const orderNumber = text(item?.order?.order_number);
  const productName = text(item?.order_item_product?.kr_name || item?.product_info?.name);
  if (!orderNumber || !productName) return null;

  const optionName = simplifyOptionName(
    text(item?.order_item_product?.kr_options || item?.product_info?.options)
  );
  const reason = text(request.requested_reason);
  const claimType = (requestType === 'EXCHANGE' ? 'EXCHANGE' : 'RETURN') as 'RETURN' | 'EXCHANGE';
  const pickup = text(request.invoice_number);

  return {
    marketplace: 'zigzag',
    claimId: text(request.order_item_request_number),
    orderNumber,
    productOrderNumber: text(item?.order_item_number),
    customerName: text(item?.order?.orderer?.name || item?.order_item_receiver?.name),
    customerPhone: text(item?.order?.orderer?.mobile_tel || item?.order_item_receiver?.contract_number) || undefined,
    productName,
    optionName,
    quantity: qty(request.requested_quantity || item?.quantity),
    returnReason: simplifyReturnReason(reason) || reason || (claimType === 'EXCHANGE' ? '교환' : ''),
    detailReason: reason || undefined,
    pickupTrackingNumber: pickup || undefined,
    pickupShippingCompany: text(request.shipping_company) || undefined,
    marketplaceStatus: text(request.status) || undefined,
    collectStatus: text(request.collecting_type) || undefined,
    requestedAt: requestedAtIso(request.date_requested),
    customProductCode:
      text(
        item?.order_item_product?.custom_product_code ||
        item?.order_item_product?.custom_product_item_code ||
        item?.product_info?.custom_product_code
      ) || undefined,
    claimType,
  };
}

export function zigzagAggregateKey(item: Pick<NormalizedReturn, 'orderNumber' | 'productName' | 'optionName' | 'claimType'>): string {
  return [
    item.orderNumber || '',
    (item.productName || '').replace(/\s+/g, '').toLowerCase(),
    (item.optionName || '').replace(/\s+/g, '').toLowerCase(),
    item.claimType || 'RETURN',
  ].join('|');
}

export function aggregateZigzagReturns(items: NormalizedReturn[]): NormalizedReturn[] {
  const grouped = new Map<string, NormalizedReturn>();
  for (const item of items) {
    const key = zigzagAggregateKey(item);
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { ...item });
      continue;
    }
    existing.quantity = (existing.quantity || 1) + (item.quantity || 1);
    if (!existing.pickupTrackingNumber && item.pickupTrackingNumber) {
      existing.pickupTrackingNumber = item.pickupTrackingNumber;
      existing.pickupShippingCompany = item.pickupShippingCompany || existing.pickupShippingCompany;
    }
    if (!existing.claimId && item.claimId) existing.claimId = item.claimId;
  }
  return [...grouped.values()];
}

export function normalizeSellmateProduct(raw: any): NormalizedProduct | null {
  const barcode = text(raw?.barcode || raw?.barCode || raw?.바코드 || raw?.바코드번호);
  const productName = text(raw?.productName || raw?.product_name || raw?.상품명 || raw?.name);
  if (!barcode || !productName) return null;
  return {
    barcode,
    productName,
    purchaseName: text(raw?.purchaseName || raw?.사입상품명 || raw?.goods_name) || productName,
    optionName: simplifyOptionName(text(raw?.optionName || raw?.option_name || raw?.옵션명 || raw?.option)),
    zigzagProductCode: text(raw?.customProductCode || raw?.자체상품코드 || raw?.productCode || raw?.상품코드),
    customProductCode: text(raw?.customProductCode || raw?.자체상품코드 || raw?.productCode) || undefined,
  };
}

export function marketplaceDuplicateKey(item: {
  marketplace?: string;
  claimId?: string;
  productOrderNumber?: string;
  orderNumber?: string;
  optionName?: string;
  quantity?: number;
}): string {
  return [
    item.marketplace || '',
    item.claimId || '',
    item.productOrderNumber || '',
    item.orderNumber || '',
  ].join('|');
}

export function legacyReturnKey(item: {
  customerName?: string;
  orderNumber?: string;
  purchaseName?: string;
  productName?: string;
  optionName?: string;
  returnTrackingNumber?: string;
}): string {
  return `${item.customerName || ''}_${item.orderNumber || ''}_${item.purchaseName || item.productName || ''}_${item.optionName || ''}_${item.returnTrackingNumber || ''}`;
}

export function isReturnMarketplace(value: string): value is ReturnMarketplaceId {
  return value === 'smartstore' || value === 'coupang' || value === 'zigzag';
}
