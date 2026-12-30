import type { ProductInfo, ReturnItem, SmartStoreProductInfo } from '@/types/returns';

export interface BackupFile {
  pendingReturns: ReturnItem[];
  completedReturns: ReturnItem[];
  products: ProductInfo[];
  smartStoreProducts: SmartStoreProductInfo[];
  exportDate: string;
  version: string;
  sourceLabel?: string;
  counts: {
    pendingReturns: number;
    completedReturns: number;
    products: number;
    smartStoreProducts: number;
  };
  checksum: string;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value);
}

export function checksumOf(payload: Omit<BackupFile, 'checksum'>): string {
  const text = stableStringify({
    pendingReturns: payload.pendingReturns,
    completedReturns: payload.completedReturns,
    products: payload.products,
    smartStoreProducts: payload.smartStoreProducts,
    counts: payload.counts,
  });
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function buildBackup(input: {
  pendingReturns: ReturnItem[];
  completedReturns: ReturnItem[];
  products: ProductInfo[];
  smartStoreProducts: SmartStoreProductInfo[];
  sourceLabel?: string;
}): BackupFile {
  const base = {
    pendingReturns: input.pendingReturns,
    completedReturns: input.completedReturns,
    products: input.products,
    smartStoreProducts: input.smartStoreProducts,
    exportDate: new Date().toISOString(),
    version: '2.0',
    sourceLabel: input.sourceLabel,
    counts: {
      pendingReturns: input.pendingReturns.length,
      completedReturns: input.completedReturns.length,
      products: input.products.length,
      smartStoreProducts: input.smartStoreProducts.length,
    },
  };
  return { ...base, checksum: checksumOf(base) };
}

export function validateBackup(raw: unknown): { ok: true; backup: BackupFile } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '백업 파일이 객체가 아닙니다.' };
  }
  const data = raw as Partial<BackupFile>;
  if (!data.version || !data.exportDate) {
    return { ok: false, error: '유효하지 않은 백업 파일입니다.' };
  }
  if (!Array.isArray(data.pendingReturns) || !Array.isArray(data.completedReturns) || !Array.isArray(data.products)) {
    return { ok: false, error: '반품 또는 상품 목록 구조가 올바르지 않습니다.' };
  }

  const smartStoreProducts = Array.isArray(data.smartStoreProducts) ? data.smartStoreProducts : [];
  const counts = {
    pendingReturns: data.pendingReturns.length,
    completedReturns: data.completedReturns.length,
    products: data.products.length,
    smartStoreProducts: smartStoreProducts.length,
  };

  if (data.counts) {
    const mismatch = (Object.keys(counts) as Array<keyof typeof counts>).some((key) => data.counts?.[key] !== counts[key]);
    if (mismatch) return { ok: false, error: '백업 건수가 실제 목록과 다릅니다.' };
  }

  const backup: BackupFile = {
    pendingReturns: data.pendingReturns,
    completedReturns: data.completedReturns,
    products: data.products,
    smartStoreProducts,
    exportDate: data.exportDate,
    version: data.version,
    sourceLabel: data.sourceLabel,
    counts,
    checksum: data.checksum || '',
  };

  if (data.checksum) {
    const expected = checksumOf({
      pendingReturns: backup.pendingReturns,
      completedReturns: backup.completedReturns,
      products: backup.products,
      smartStoreProducts: backup.smartStoreProducts,
      exportDate: backup.exportDate,
      version: backup.version,
      sourceLabel: backup.sourceLabel,
      counts: backup.counts,
    });
    if (expected !== data.checksum) {
      return { ok: false, error: '백업 파일 무결성 확인에 실패했습니다.' };
    }
  }

  return { ok: true, backup };
}
