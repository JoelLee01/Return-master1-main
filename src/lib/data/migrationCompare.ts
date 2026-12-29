import type { ReturnItem } from '@/types/returns';
import type { BackupFile } from '@/lib/data/backup';

export type CompareKind =
  | 'exact'
  | 'likely-duplicate'
  | 'separate-return'
  | 'status-conflict'
  | 'tracking-conflict'
  | 'completed-date-conflict';

export interface CompareItem {
  kind: CompareKind;
  key: string;
  left?: ReturnItem;
  right?: ReturnItem;
  note: string;
}

function identityKey(item: ReturnItem): string {
  return [
    item.customerName || '',
    item.orderNumber || '',
    (item.productName || item.purchaseName || '').trim(),
    (item.optionName || '').trim(),
    item.returnTrackingNumber || item.pickupTrackingNumber || '',
  ].join('_');
}

function orderKey(item: ReturnItem): string {
  return `${item.customerName || ''}_${item.orderNumber || ''}`;
}

function sameDay(left?: Date | string, right?: Date | string): boolean {
  if (!left || !right) return !left && !right;
  return new Date(left).toISOString().slice(0, 10) === new Date(right).toISOString().slice(0, 10);
}

function sameTracking(left: ReturnItem, right: ReturnItem): boolean {
  const leftTracking = left.returnTrackingNumber || left.pickupTrackingNumber || '';
  const rightTracking = right.returnTrackingNumber || right.pickupTrackingNumber || '';
  return leftTracking === rightTracking;
}

export function compareBackups(left: BackupFile, right: BackupFile): CompareItem[] {
  const results: CompareItem[] = [];
  const rightByIdentity = new Map(right.pendingReturns.concat(right.completedReturns).map((item) => [identityKey(item), item]));
  const rightByOrder = new Map<string, ReturnItem[]>();

  for (const item of right.pendingReturns.concat(right.completedReturns)) {
    const key = orderKey(item);
    rightByOrder.set(key, [...(rightByOrder.get(key) || []), item]);
  }

  for (const item of left.pendingReturns.concat(left.completedReturns)) {
    const key = identityKey(item);
    const matched = rightByIdentity.get(key);
    if (matched) {
      if (item.status !== matched.status) {
        results.push({ kind: 'status-conflict', key, left: item, right: matched, note: '입고 전/입고 완료 상태가 다릅니다.' });
      } else if (!sameTracking(item, matched)) {
        results.push({ kind: 'tracking-conflict', key, left: item, right: matched, note: '송장번호가 다릅니다.' });
      } else if (item.status === 'COMPLETED' && !sameDay(item.completedAt, matched.completedAt)) {
        results.push({ kind: 'completed-date-conflict', key, left: item, right: matched, note: '완료일이 다릅니다.' });
      } else {
        results.push({ kind: 'exact', key, left: item, right: matched, note: '확실한 동일 데이터입니다.' });
      }
      continue;
    }

    const sameOrder = rightByOrder.get(orderKey(item)) || [];
    if (sameOrder.length === 0) continue;

    const likely = sameOrder.find((candidate) =>
      (candidate.productName || candidate.purchaseName) === (item.productName || item.purchaseName)
      && candidate.optionName === item.optionName
    );
    if (likely) {
      results.push({
        kind: sameTracking(item, likely) ? 'likely-duplicate' : 'tracking-conflict',
        key,
        left: item,
        right: likely,
        note: '중복 가능성이 있어 검수가 필요합니다.',
      });
    } else {
      results.push({
        kind: 'separate-return',
        key,
        left: item,
        right: sameOrder[0],
        note: '같은 주문의 별도 반품으로 보입니다.',
      });
    }
  }

  return results;
}

export function previewMerge(left: BackupFile, right: BackupFile) {
  const comparison = compareBackups(left, right);
  const review = comparison.filter((item) => item.kind !== 'exact' && item.kind !== 'separate-return');
  return {
    comparison,
    reviewCount: review.length,
    exactCount: comparison.filter((item) => item.kind === 'exact').length,
    leftCounts: left.counts,
    rightCounts: right.counts,
  };
}
