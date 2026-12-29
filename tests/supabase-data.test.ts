import test from 'node:test';
import assert from 'node:assert/strict';
import { canEditData } from '../src/lib/auth/types';
import { returnToRow, rowToReturn } from '../src/lib/data/mappers';
import { buildBackup, validateBackup } from '../src/lib/data/backup';
import { compareBackups, previewMerge } from '../src/lib/data/migrationCompare';
import type { ReturnItem } from '../src/types/returns';
import { readFileSync } from 'node:fs';

const sample = (overrides: Partial<ReturnItem> = {}): ReturnItem => ({
  id: 'r1',
  customerName: '홍길동',
  orderNumber: 'A-1',
  productName: '코트',
  purchaseName: '코트사입',
  optionName: '블랙',
  quantity: 1,
  returnTrackingNumber: 'R1',
  pickupTrackingNumber: 'P1',
  returnReason: '단순변심',
  barcode: 'B1',
  zigzagProductCode: 'Z1',
  customProductCode: '2209',
  status: 'PENDING',
  detailReason: '상세',
  matchType: 'manual',
  matchedProductName: '코트',
  matchedProductOption: '블랙',
  ...overrides,
});

test('admin만 수정할 수 있다', () => {
  assert.equal(canEditData('admin'), true);
  assert.equal(canEditData('viewer'), false);
  assert.equal(canEditData(null), false);
});

test('반품 필드는 저장 후에도 유지된다', () => {
  const item = sample({ status: 'COMPLETED', completedAt: new Date('2026-12-29T00:00:00.000Z') });
  const restored = rowToReturn(returnToRow(item));
  assert.equal(restored.customerName, item.customerName);
  assert.equal(restored.pickupTrackingNumber, item.pickupTrackingNumber);
  assert.equal(restored.customProductCode, item.customProductCode);
  assert.equal(restored.detailReason, item.detailReason);
  assert.equal(restored.status, 'COMPLETED');
  assert.equal(restored.completedAt?.toISOString(), '2026-12-29T00:00:00.000Z');
});

test('백업은 스마트스토어 목록과 무결성 값을 포함한다', () => {
  const backup = buildBackup({
    pendingReturns: [sample()],
    completedReturns: [],
    products: [],
    smartStoreProducts: [{ id: 's1', productCode: '11', productName: '코트', optionName: '블랙' }],
    sourceLabel: 'pc-a',
  });
  const checked = validateBackup(backup);
  assert.equal(checked.ok, true);
  if (checked.ok) {
    assert.equal(checked.backup.counts.smartStoreProducts, 1);
  }

  const broken = { ...backup, checksum: '00000000' };
  const failed = validateBackup(broken);
  assert.equal(failed.ok, false);
});

test('백업 비교는 상태 충돌과 별도 반품을 구분한다', () => {
  const left = buildBackup({
    pendingReturns: [sample()],
    completedReturns: [],
    products: [],
    smartStoreProducts: [],
  });
  const right = buildBackup({
    pendingReturns: [],
    completedReturns: [sample({ id: 'r2', status: 'COMPLETED', completedAt: new Date('2026-12-28') })],
    products: [],
    smartStoreProducts: [],
  });
  const status = compareBackups(left, right);
  assert.equal(status[0]?.kind, 'status-conflict');

  const separateRight = buildBackup({
    pendingReturns: [sample({ id: 'r3', productName: '바지', optionName: 'M', returnTrackingNumber: 'R9' })],
    completedReturns: [],
    products: [],
    smartStoreProducts: [],
  });
  const separate = previewMerge(left, separateRight);
  assert.equal(separate.comparison[0]?.kind, 'separate-return');
});

test('마이그레이션 SQL은 viewer 쓰기를 막고 권한 함수를 분리한다', () => {
  const sql = readFileSync(new URL('../supabase/migrations/202612290001_return_master_schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /current_staff_role/);
  assert.match(sql, /security definer/);
  assert.match(sql, /role in \('admin', 'viewer'\)/);
  assert.match(sql, /returns_admin_insert/);
  assert.match(sql, /receive_returns/);
  assert.doesNotMatch(sql, /service_role/);
});
