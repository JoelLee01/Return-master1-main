import { sliceByCodePoint } from '@/lib/data/unicodeId';

export function generateReturnItemId(
  orderNumber: string,
  productName: string,
  optionName: string,
  quantity: number,
  timestamp = Date.now(),
  random = Math.floor(Math.random() * 10000)
): string {
  const normalizedOrder = (orderNumber || '').toString().trim();
  const normalizedProduct = (productName || '').toString().trim();
  const normalizedOption = (optionName || '').toString().trim();
  return `${normalizedOrder}_${sliceByCodePoint(normalizedProduct, 10)}_${sliceByCodePoint(normalizedOption, 5)}_${quantity}_${timestamp}_${random}`;
}

export function generateProductItemId(
  barcode: string,
  productName: string,
  timestamp = Date.now(),
  random = Math.floor(Math.random() * 10000)
): string {
  const normalizedBarcode = (barcode || '').toString().trim();
  const normalizedProduct = (productName || '').toString().trim();
  return `${normalizedBarcode}_${sliceByCodePoint(normalizedProduct, 10)}_${timestamp}_${random}`;
}

export function generateSmartStoreProductId(
  productCode: string,
  productName: string,
  timestamp = Date.now(),
  random = Math.floor(Math.random() * 10000)
): string {
  const normalizedCode = (productCode || '').toString().trim();
  const normalizedProduct = (productName || '').toString().trim();
  return `smartstore_${normalizedCode}_${sliceByCodePoint(normalizedProduct, 10)}_${timestamp}_${random}`;
}
