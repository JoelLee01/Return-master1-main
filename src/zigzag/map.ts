import { simplifyOptionName, simplifyReturnReason } from '@/utils/excel';
import { ZigzagNormalizedReturn } from './types';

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

export function normalizeZigzagReturn(
  item: any,
  preferredType: 'RETURN' | 'EXCHANGE'
): ZigzagNormalizedReturn | null {
  const requests = Array.isArray(item?.active_request_list) ? item.active_request_list : [];
  const request = requests.find((entry: any) => text(entry?.type) === preferredType);
  if (!request) return null;
  const requestType = text(request.type);
  if (requestType !== preferredType) return null;

  const orderNumber = text(item?.order?.order_number);
  const productName = text(item?.order_item_product?.kr_name);
  if (!orderNumber || !productName) return null;

  const optionName = simplifyOptionName(text(item?.order_item_product?.kr_options));
  const reason = text(request.requested_reason);
  // 수거송장은 OrderItemRequest.invoice_number만 사용. OrderItem.invoice_number(원배송)는 쓰지 않는다.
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
    returnReason: simplifyReturnReason(reason) || reason || (preferredType === 'EXCHANGE' ? '교환' : ''),
    detailReason: reason || undefined,
    pickupTrackingNumber: pickup || undefined,
    pickupShippingCompany: text(request.shipping_company) || undefined,
    marketplaceStatus: text(request.status) || undefined,
    collectStatus: text(request.collecting_type) || undefined,
    requestedAt: requestedAtIso(request.date_requested),
    customProductCode:
      text(item?.order_item_product?.custom_product_code || item?.order_item_product?.custom_product_item_code) ||
      undefined,
    claimType: preferredType,
  };
}

export function zigzagAggregateKey(
  item: Pick<ZigzagNormalizedReturn, 'orderNumber' | 'productName' | 'optionName' | 'claimType'>
): string {
  return [
    item.orderNumber || '',
    (item.productName || '').replace(/\s+/g, '').toLowerCase(),
    (item.optionName || '').replace(/\s+/g, '').toLowerCase(),
    item.claimType || 'RETURN',
  ].join('|');
}

export function aggregateZigzagReturns(items: ZigzagNormalizedReturn[]): ZigzagNormalizedReturn[] {
  const grouped = new Map<string, ZigzagNormalizedReturn>();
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

export function zigzagDuplicateKey(item: {
  claimId?: string;
  productOrderNumber?: string;
  orderNumber?: string;
}): string {
  return ['zigzag', item.claimId || '', item.productOrderNumber || '', item.orderNumber || ''].join('|');
}

export function excelDuplicateKey(item: {
  customerName?: string;
  orderNumber?: string;
  purchaseName?: string;
  productName?: string;
  optionName?: string;
  returnTrackingNumber?: string;
}): string {
  return `${item.customerName || ''}_${item.orderNumber || ''}_${item.purchaseName || item.productName || ''}_${item.optionName || ''}_${item.returnTrackingNumber || ''}`;
}
