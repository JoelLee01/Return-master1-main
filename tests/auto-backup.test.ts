import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backupNamesToDelete, isFridaySeoul, seoulDateKey, shouldAutoBackup } from '../src/lib/data/autoBackup';
import { applyRestoreChoice, snapshotFromBackup } from '../src/lib/data/restoreChoice';
import { buildBackup, validateBackup } from '../src/lib/data/backup';
import type { ReturnItem } from '../src/types/returns';

const sample = (id: string): ReturnItem => ({
  id,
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
});

test('서울 금요일 첫 접속에만 자동 백업한다', () => {
  const friday = new Date('2026-12-25T01:00:00.000Z');
  const saturday = new Date('2026-12-26T01:00:00.000Z');
  assert.equal(isFridaySeoul(friday), true);
  assert.equal(isFridaySeoul(saturday), false);
  assert.equal(shouldAutoBackup(friday, null), true);
  assert.equal(shouldAutoBackup(friday, seoulDateKey(friday)), false);
  assert.equal(shouldAutoBackup(saturday, null), false);
});

test('자동 백업은 최근 12개만 남긴다', () => {
  const names = Array.from({ length: 14 }, (_, index) => `반품데이터_자동백업_2026-01-${String(index + 1).padStart(2, '0')}.json`);
  const removed = backupNamesToDelete(names, 12).sort();
  assert.deepEqual(removed, ['반품데이터_자동백업_2026-01-01.json', '반품데이터_자동백업_2026-01-02.json']);
});

test('복원은 기존 유지와 전체 교체를 구분하고 실패 시 현재 값을 그대로 둔다', () => {
  const current = {
    pendingReturns: [sample('cur')],
    completedReturns: [],
    products: [],
    smartStoreProducts: [{ id: 's1', productCode: '11', productName: '코트', optionName: '블랙' }],
  };
  const incoming = {
    pendingReturns: [sample('new')],
    completedReturns: [],
    products: [],
    smartStoreProducts: [],
  };
  assert.equal(applyRestoreChoice(current, incoming, 'keep').applied, false);
  assert.equal(applyRestoreChoice(current, incoming, 'keep').next.pendingReturns[0].id, 'cur');
  assert.equal(applyRestoreChoice(current, incoming, 'replace').applied, true);
  assert.equal(applyRestoreChoice(current, incoming, 'replace').next.pendingReturns[0].id, 'new');
});

test('1.0 백업은 스마트스토어가 없어도 검증되고 현재 스마트스토어를 유지한다', () => {
  const legacy = {
    pendingReturns: [sample('r1')],
    completedReturns: [],
    products: [],
    exportDate: '2026-12-29T00:00:00.000Z',
    version: '1.0',
  };
  const checked = validateBackup(legacy);
  assert.equal(checked.ok, true);
  if (!checked.ok) return;
  const currentSmartStore = [{ id: 'keep', productCode: '11', productName: '코트', optionName: '블랙' }];
  const snapshot = snapshotFromBackup(checked.backup, currentSmartStore);
  assert.equal(snapshot.smartStoreProducts[0].id, 'keep');
});

test('2.0 백업은 건수와 무결성 값을 포함한다', () => {
  const backup = buildBackup({
    pendingReturns: [sample('r1')],
    completedReturns: [],
    products: [],
    smartStoreProducts: [{ id: 's1', productCode: '11', productName: '코트', optionName: '블랙' }],
  });
  const checked = validateBackup(backup);
  assert.equal(checked.ok, true);
  if (checked.ok) {
    assert.equal(checked.backup.counts.smartStoreProducts, 1);
    assert.equal(checked.backup.counts.pendingReturns, 1);
  }
});

test('클라이언트 인증 코드에 비밀번호를 두지 않는다', () => {
  const files = [
    '../src/lib/auth/adminLogin.ts',
    '../src/lib/auth/AuthProvider.tsx',
    '../src/components/LoginScreen.tsx',
  ];
  for (const file of files) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /123456/);
    assert.doesNotMatch(source, /1234/);
  }
});
