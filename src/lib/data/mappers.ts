import type { ProductInfo, ReturnItem, SmartStoreProductInfo } from '@/types/returns';

export interface ReturnRow {
  id: string;
  legacy_id: string | null;
  customer_name: string;
  order_number: string;
  product_name: string;
  purchase_name: string | null;
  option_name: string;
  quantity: number;
  return_tracking_number: string;
  pickup_tracking_number: string | null;
  return_reason: string;
  detail_reason: string | null;
  barcode: string;
  zigzag_product_code: string;
  custom_product_code: string | null;
  status: 'PENDING' | 'COMPLETED';
  completed_at: string | null;
  order_id: string | null;
  product_id: string | null;
  match_similarity: number | null;
  match_type: string | null;
  matched_product_name: string | null;
  matched_product_option: string | null;
}

export interface ProductRow {
  id: string;
  legacy_id: string | null;
  barcode: string;
  product_name: string;
  purchase_name: string;
  option_name: string;
  zigzag_product_code: string;
  custom_product_code: string | null;
}

export interface SmartStoreRow {
  id: string;
  product_code: string;
  product_name: string;
  option_name: string;
  barcode: string | null;
  category: string | null;
  price: number | null;
  stock: number | null;
}

export function returnToRow(item: ReturnItem): ReturnRow {
  return {
    id: item.id,
    legacy_id: item.legacyId || null,
    customer_name: item.customerName || '',
    order_number: item.orderNumber || '',
    product_name: item.productName || '',
    purchase_name: item.purchaseName || null,
    option_name: item.optionName || '',
    quantity: item.quantity || 1,
    return_tracking_number: item.returnTrackingNumber || '',
    pickup_tracking_number: item.pickupTrackingNumber || null,
    return_reason: item.returnReason || '',
    detail_reason: item.detailReason || null,
    barcode: item.barcode || '',
    zigzag_product_code: item.zigzagProductCode || '',
    custom_product_code: item.customProductCode || null,
    status: item.status === 'COMPLETED' ? 'COMPLETED' : 'PENDING',
    completed_at: item.completedAt ? new Date(item.completedAt).toISOString() : null,
    order_id: item.orderId || null,
    product_id: item.productId || null,
    match_similarity: item.matchSimilarity ?? null,
    match_type: item.matchType || null,
    matched_product_name: item.matchedProductName || null,
    matched_product_option: item.matchedProductOption || null,
  };
}

export function rowToReturn(row: ReturnRow): ReturnItem {
  return {
    id: row.id,
    legacyId: row.legacy_id || undefined,
    customerName: row.customer_name || '',
    orderNumber: row.order_number || '',
    productName: row.product_name || '',
    purchaseName: row.purchase_name || undefined,
    optionName: row.option_name || '',
    quantity: row.quantity || 1,
    returnTrackingNumber: row.return_tracking_number || '',
    pickupTrackingNumber: row.pickup_tracking_number || undefined,
    returnReason: row.return_reason || '',
    barcode: row.barcode || '',
    zigzagProductCode: row.zigzag_product_code || '',
    customProductCode: row.custom_product_code || undefined,
    status: row.status === 'COMPLETED' ? 'COMPLETED' : 'PENDING',
    completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
    orderId: row.order_id || undefined,
    productId: row.product_id || undefined,
    detailReason: row.detail_reason || undefined,
    matchSimilarity: row.match_similarity ?? undefined,
    matchType: row.match_type || undefined,
    matchedProductName: row.matched_product_name || undefined,
    matchedProductOption: row.matched_product_option || undefined,
  };
}

export function productToRow(item: ProductInfo): ProductRow {
  return {
    id: item.id,
    legacy_id: item.legacyId || null,
    barcode: item.barcode || '',
    product_name: item.productName || '',
    purchase_name: item.purchaseName || '',
    option_name: item.optionName || '',
    zigzag_product_code: item.zigzagProductCode || '',
    custom_product_code: item.customProductCode || null,
  };
}

export function rowToProduct(row: ProductRow): ProductInfo {
  return {
    id: row.id,
    legacyId: row.legacy_id || undefined,
    barcode: row.barcode || '',
    productName: row.product_name || '',
    purchaseName: row.purchase_name || '',
    optionName: row.option_name || '',
    zigzagProductCode: row.zigzag_product_code || '',
    customProductCode: row.custom_product_code || undefined,
  };
}

export function smartStoreToRow(item: SmartStoreProductInfo): SmartStoreRow {
  return {
    id: item.id,
    product_code: item.productCode || '',
    product_name: item.productName || '',
    option_name: item.optionName || '',
    barcode: item.barcode || null,
    category: item.category || null,
    price: item.price ?? null,
    stock: item.stock ?? null,
  };
}

export function rowToSmartStore(row: SmartStoreRow): SmartStoreProductInfo {
  return {
    id: row.id,
    productCode: row.product_code || '',
    productName: row.product_name || '',
    optionName: row.option_name || '',
    barcode: row.barcode || undefined,
    category: row.category || undefined,
    price: row.price ?? undefined,
    stock: row.stock ?? undefined,
  };
}
