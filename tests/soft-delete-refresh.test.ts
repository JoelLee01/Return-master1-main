import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canEditData } from '../src/lib/auth/types';
import { chunkIdsForInFilter, estimateInFilterUrlBytes, IN_FILTER_MAX_ENCODED_BYTES, IN_FILTER_MAX_IDS } from '../src/lib/data/inFilter';
import { shouldSkipRemotePersist } from '../src/lib/data/snapshotFingerprint';
import { replaceRemoteSnapshot, saveRemoteSnapshot, type DataSnapshot, type SnapshotWriter } from '../src/lib/data/returnRepository';
import { buildBackup, validateBackup } from '../src/lib/data/backup';
import type { ReturnItem } from '../src/types/returns';

const sampleReturn = (overrides: Partial<ReturnItem> = {}): ReturnItem => ({
  id: 'r1',
  customerName: '홍길동',
  orderNumber: 'A-1',
  productName: '[자체제작/울소재🤎] 도톰 울 스커트',
  optionName: '블랙,M',
  quantity: 1,
  returnTrackingNumber: 'R1',
  pickupTrackingNumber: 'P1',
  returnReason: '단순변심',
  barcode: 'B1',
  zigzagProductCode: 'Z1',
  status: 'PENDING',
  ...overrides,
});

function emptySnapshot(overrides: Partial<DataSnapshot> = {}): DataSnapshot {
  return {
    pendingReturns: [],
    completedReturns: [],
    products: [],
    smartStoreProducts: [],
    ...overrides,
  };
}

function createMemoryWriter(options?: { failOnDeleteChunk?: number }) {
  const live: Record<string, Map<string, object>> = {
    returns: new Map(),
    products: new Map(),
    smartstore_products: new Map(),
  };
  const deleteChunks: string[][] = [];
  let deleteCalls = 0;

  const writer: SnapshotWriter & { live: typeof live; deleteChunks: string[][] } = {
    live,
    deleteChunks,
    async upsertChunk(table, rows) {
      for (const row of rows) {
        live[table].set((row as { id: string }).id, row);
      }
    },
    async listIds(table) {
      return [...live[table].keys()];
    },
    async markDeleted(table, ids) {
      deleteCalls += 1;
      deleteChunks.push([...ids]);
      if (options?.failOnDeleteChunk === deleteCalls) {
        throw new Error('Warp: Request headers too large, possible memory attack detected. Closing connection.');
      }
      for (const id of ids) live[table].delete(id);
    },
    async insertDeletionLogs() {},
  };
  return writer;
}

test('조회 스냅샷이 커밋과 같으면 원격 쓰기를 건너뛴다', () => {
  const current = emptySnapshot({
    pendingReturns: [sampleReturn({ id: 'keep-1' })],
    completedReturns: [sampleReturn({ id: 'keep-2', status: 'COMPLETED' })],
  });
  const committed = {
    state: {
      pendingReturns: current.pendingReturns,
      completedReturns: current.completedReturns,
      products: current.products,
    },
    smartStoreProducts: current.smartStoreProducts,
  };
  assert.equal(shouldSkipRemotePersist(current, committed), true);
  assert.equal(shouldSkipRemotePersist({
    ...current,
    pendingReturns: [sampleReturn({ id: 'keep-1', barcode: 'NEW' })],
  }, committed), false);
  assert.equal(shouldSkipRemotePersist(current, null), false);
});

test('대량 ID soft-delete 청크는 URL 헤더 한도를 넘지 않는다', () => {
  const ids = Array.from({ length: 900 }, (_, index) => (
    `139822328286574321_[자체제작/울소재🤎]_블랙,M_1_1797320195367_${index}`
  ));
  const groups = chunkIdsForInFilter(ids);
  assert.ok(groups.length > 5);
  for (const group of groups) {
    assert.ok(group.length <= IN_FILTER_MAX_IDS);
    assert.ok(estimateInFilterUrlBytes(group) <= IN_FILTER_MAX_ENCODED_BYTES + 80);
  }
  assert.equal(groups.flat().length, 900);
});

test('대량 반품 조회 목록은 페이지 크기보다 커도 스냅샷에 남는다', async () => {
  const writer = createMemoryWriter();
  const pendingReturns = Array.from({ length: 650 }, (_, index) => sampleReturn({ id: `p-${index}` }));
  const completedReturns = Array.from({ length: 500 }, (_, index) => (
    sampleReturn({ id: `c-${index}`, status: 'COMPLETED' })
  ));
  const saved = await saveRemoteSnapshot({
    pendingReturns,
    completedReturns,
    products: [],
    smartStoreProducts: [],
  }, writer);
  assert.equal(saved.pendingReturns.length + saved.completedReturns.length, 1150);
  assert.equal(writer.live.returns.size, 1150);
});

test('soft-delete는 작은 ID 청크로 나가고 중간 실패 시 기존 스냅샷을 복구한다', async () => {
  const previous = emptySnapshot({
    pendingReturns: [sampleReturn({ id: 'keep-1' }), sampleReturn({ id: 'keep-2', orderNumber: 'A-2' })],
  });
  const writer = createMemoryWriter({ failOnDeleteChunk: 2 });
  for (const item of previous.pendingReturns) {
    writer.live.returns.set(item.id, { id: item.id });
  }
  for (let index = 0; index < 40; index += 1) {
    writer.live.returns.set(`extra-${index}`, { id: `extra-${index}` });
  }

  const result = await replaceRemoteSnapshot(previous, previous, writer);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.stage.includes('returns soft-delete 청크 2/'), true);
  assert.equal(result.error.includes('Request headers too large'), true);
  assert.equal(result.recovered, true);
  assert.ok(writer.deleteChunks[0].length <= IN_FILTER_MAX_IDS);
  assert.ok(writer.live.returns.has('keep-1'));
  assert.ok(writer.live.returns.has('keep-2'));
});

test('정상 복원은 기존 ID를 유지하고 1.0 백업 검증을 통과한다', async () => {
  const backup = buildBackup({
    pendingReturns: [sampleReturn({ id: 'ok-1' })],
    completedReturns: [sampleReturn({ id: 'ok-2', status: 'COMPLETED' })],
    products: [{ id: 'prod-1', barcode: 'B1', productName: '코트', purchaseName: '코트', optionName: '블랙', zigzagProductCode: 'Z1' }],
    smartStoreProducts: [],
  });
  assert.equal(validateBackup(backup).ok, true);
  const writer = createMemoryWriter();
  const saved = await saveRemoteSnapshot({
    pendingReturns: backup.pendingReturns,
    completedReturns: backup.completedReturns,
    products: backup.products,
    smartStoreProducts: backup.smartStoreProducts,
  }, writer);
  assert.equal(saved.pendingReturns[0].id, 'ok-1');
  assert.equal(saved.completedReturns[0].id, 'ok-2');
  assert.equal(writer.live.returns.size, 2);
});

test('관리자만 쓰고 일반 조회는 수정할 수 없다', () => {
  assert.equal(canEditData('admin'), true);
  assert.equal(canEditData('viewer'), false);
  assert.equal(canEditData(null), false);
  const page = readFileSync(new URL('../src/app/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /최신 데이터 조회/);
  assert.match(page, /shouldSkipRemotePersist/);
  assert.doesNotMatch(page, /centralMode\) \{\s*const snapshot = await loadRemoteSnapshot\(\);\s*storedPendingReturns/);
});
