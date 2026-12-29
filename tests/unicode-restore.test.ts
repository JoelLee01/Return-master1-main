import test from 'node:test';
import assert from 'node:assert/strict';
import { generateProductItemId, generateReturnItemId, generateSmartStoreProductId } from '../src/lib/data/ids';
import { restoreFailureMessage, redactSensitiveText } from '../src/lib/data/persistError';
import {
  CHUNK_SIZE,
  replaceRemoteSnapshot,
  saveRemoteSnapshot,
  type DataSnapshot,
  type SnapshotWriter,
} from '../src/lib/data/returnRepository';
import { sanitizeBusinessSnapshot } from '../src/lib/data/sanitizeIds';
import { containsUnpairedSurrogatesDeep, hasUnpairedSurrogates, sliceByCodePoint } from '../src/lib/data/unicodeId';
import { returnToRow } from '../src/lib/data/mappers';
import { buildBackup, validateBackup } from '../src/lib/data/backup';
import { applyRestoreChoice, snapshotFromBackup } from '../src/lib/data/restoreChoice';
import type { ReturnItem } from '../src/types/returns';

const BROKEN_ID = '139822328286574321_[자체제작/울소재\uD83E_블랙,M_1_1797320195367_1127';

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

function createMemoryWriter(options?: { failOnce?: { table: string; whenLiveAtLeast: number } }) {
  const live: Record<string, Map<string, object>> = {
    returns: new Map(),
    products: new Map(),
    smartstore_products: new Map(),
  };
  let failArmed = Boolean(options?.failOnce);
  let maxLiveReturns = 0;

  const writer: SnapshotWriter & { maxLiveReturns: number; live: typeof live } = {
    live,
    get maxLiveReturns() {
      return maxLiveReturns;
    },
    async upsertChunk(table, rows) {
      if (
        failArmed &&
        options?.failOnce &&
        options.failOnce.table === table &&
        live[table].size >= options.failOnce.whenLiveAtLeast
      ) {
        failArmed = false;
        throw new Error('unsupported Unicode escape sequence');
      }
      for (const row of rows) {
        const id = (row as { id: string }).id;
        live[table].set(id, row);
      }
      maxLiveReturns = Math.max(maxLiveReturns, live.returns.size);
    },
    async listIds(table) {
      return [...live[table].keys()];
    },
    async markDeleted(table, ids) {
      for (const id of ids) live[table].delete(id);
    },
    async insertDeletionLogs() {},
  };
  return writer;
}

test('이모지가 포함된 상품명은 코드 포인트 기준으로 ID를 만들고 서로게이트를 자르지 않는다', () => {
  const productName = '[자체제작/울소재🤎] 도톰 울 스커트';
  const optionName = '블랙✨';
  const first = generateReturnItemId('1398', productName, optionName, 1, 1700000000000, 42);
  const second = generateReturnItemId('1398', productName, optionName, 1, 1700000000000, 42);
  assert.equal(first, second);
  assert.equal(hasUnpairedSurrogates(first), false);
  assert.equal(first.includes('🤎'), true);
  assert.equal(first.includes('\uD83E') && !first.includes('🤎'), false);

  const hangul = '가나다라마바사아자차카';
  assert.equal(sliceByCodePoint(hangul, 10), hangul.substring(0, 10));
  const ascii = 'ABCDEFGHIJK';
  assert.equal(sliceByCodePoint(ascii, 10), ascii.substring(0, 10));

  const productId = generateProductItemId('B-1', productName, 1, 1);
  const smartId = generateSmartStoreProductId('11', productName, 1, 1);
  assert.equal(hasUnpairedSurrogates(productId), false);
  assert.equal(hasUnpairedSurrogates(smartId), false);
});

test('짝이 깨진 기존 반품 ID는 복원 전에 정규화하고 상품명·옵션·수량은 유지한다', () => {
  assert.equal(hasUnpairedSurrogates(BROKEN_ID), true);
  const snapshot = emptySnapshot({
    completedReturns: [
      sampleReturn({
        id: BROKEN_ID,
        status: 'COMPLETED',
        productName: '[자체제작/울소재🤎] 도톰 울 스커트',
        optionName: '블랙,M',
        quantity: 2,
      }),
    ],
  });
  const { snapshot: safe, remaps } = sanitizeBusinessSnapshot(snapshot);
  assert.equal(remaps.length, 1);
  assert.equal(hasUnpairedSurrogates(safe.completedReturns[0].id), false);
  assert.equal(safe.completedReturns[0].productName, '[자체제작/울소재🤎] 도톰 울 스커트');
  assert.equal(safe.completedReturns[0].optionName, '블랙,M');
  assert.equal(safe.completedReturns[0].quantity, 2);
  assert.equal(safe.completedReturns[0].legacyId?.includes('ud83e') || safe.completedReturns[0].legacyId?.includes('\\ud83e'), true);
  assert.equal(containsUnpairedSurrogatesDeep(returnToRow(safe.completedReturns[0])), false);
});

test('정규화된 ID가 기존 정상 ID와 겹치면 접미사를 붙여 충돌을 피한다', () => {
  const stripped = BROKEN_ID.replace('\uD83E', '');
  const { snapshot: safe, remaps } = sanitizeBusinessSnapshot(emptySnapshot({
    pendingReturns: [
      sampleReturn({ id: BROKEN_ID, productId: 'p-broken\uD83E' }),
      sampleReturn({ id: stripped, orderNumber: 'other' }),
    ],
    products: [
      { id: 'p-broken\uD83E', barcode: 'B1', productName: '코트', purchaseName: '코트', optionName: '블랙', zigzagProductCode: 'Z1' },
      { id: 'p-ok', barcode: 'B2', productName: '바지', purchaseName: '바지', optionName: 'M', zigzagProductCode: 'Z2' },
    ],
  }));
  const ids = safe.pendingReturns.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.includes(stripped), true);
  assert.equal(ids.includes(BROKEN_ID), false);
  assert.equal(remaps.some((remap) => remap.from === BROKEN_ID && remap.to !== stripped), true);
  assert.equal(hasUnpairedSurrogates(safe.pendingReturns.find((item) => item.id !== stripped)!.id), false);
  const remappedProduct = safe.products.find((item) => item.barcode === 'B1')!;
  assert.equal(hasUnpairedSurrogates(remappedProduct.id), false);
  assert.equal(safe.pendingReturns[0].productId, remappedProduct.id);
  assert.equal(safe.products.find((item) => item.id === 'p-ok')?.id, 'p-ok');
});

test('400건 이상 백업은 청크 저장 후에도 전건이 남는다', async () => {
  const pendingReturns = Array.from({ length: 250 }, (_, index) => sampleReturn({ id: `p-${index}` }));
  const completedReturns = Array.from({ length: 200 }, (_, index) => (
    sampleReturn({ id: `c-${index}`, status: 'COMPLETED' })
  ));
  const products = Array.from({ length: 40 }, (_, index) => ({
    id: `prod-${index}`,
    barcode: `B${index}`,
    productName: '코트',
    purchaseName: '코트',
    optionName: '블랙',
    zigzagProductCode: `Z${index}`,
  }));
  const writer = createMemoryWriter();
  const saved = await saveRemoteSnapshot({
    pendingReturns,
    completedReturns,
    products,
    smartStoreProducts: [],
  }, writer);
  assert.equal(saved.pendingReturns.length + saved.completedReturns.length, 450);
  assert.equal(writer.live.returns.size, 450);
  assert.equal(writer.live.products.size, 40);
  assert.ok(450 > CHUNK_SIZE);
});

test('두 번째 청크 실패 시 부분 저장된 행을 되돌리고 기존 데이터를 유지한다', async () => {
  const previous = emptySnapshot({
    pendingReturns: [sampleReturn({ id: 'keep-1' }), sampleReturn({ id: 'keep-2', orderNumber: 'A-2' })],
  });
  const writer = createMemoryWriter({ failOnce: { table: 'returns', whenLiveAtLeast: 200 } });
  await saveRemoteSnapshot(previous, writer);
  assert.equal(writer.live.returns.size, 2);

  const incoming = emptySnapshot({
    pendingReturns: Array.from({ length: 401 }, (_, index) => sampleReturn({
      id: `new-${index}`,
      productName: '코트',
    })),
  });
  const result = await replaceRemoteSnapshot(incoming, previous, writer);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.recovered, true);
  assert.equal(result.stage.includes('returns UPSERT 청크 2/'), true);
  assert.equal(result.error, 'unsupported Unicode escape sequence');
  assert.equal(writer.maxLiveReturns >= 200, true);
  assert.deepEqual([...writer.live.returns.keys()].sort(), ['keep-1', 'keep-2']);
  const message = restoreFailureMessage(result);
  assert.equal(message.includes('복원에 실패해 기존 데이터를 유지합니다.'), true);
  assert.equal(message.includes('단계: returns UPSERT 청크 2/'), true);
  assert.equal(message.includes('unsupported Unicode escape sequence'), true);
});

test('정상 백업 ID는 바꾸지 않고 1.0 복원 검증을 통과한다', () => {
  const backup = {
    pendingReturns: [sampleReturn({ id: 'ok-1' })],
    completedReturns: [sampleReturn({ id: 'ok-2', status: 'COMPLETED' as const })],
    products: [{ id: 'prod-1', barcode: 'B1', productName: '코트', purchaseName: '코트', optionName: '블랙', zigzagProductCode: 'Z1' }],
    exportDate: '2026-12-29T00:00:00.000Z',
    version: '1.0',
  };
  const checked = validateBackup(backup);
  assert.equal(checked.ok, true);
  if (!checked.ok) return;
  const incoming = snapshotFromBackup(checked.backup, []);
  const { snapshot: safe, remaps } = sanitizeBusinessSnapshot(incoming);
  assert.equal(remaps.length, 0);
  assert.equal(safe.pendingReturns[0].id, 'ok-1');
  assert.equal(safe.completedReturns[0].id, 'ok-2');
  assert.equal(safe.products[0].id, 'prod-1');
  assert.equal(applyRestoreChoice(incoming, incoming, 'keep').applied, false);

  const current = buildBackup({
    pendingReturns: [sampleReturn({ id: 'ok-1' })],
    completedReturns: [],
    products: [],
    smartStoreProducts: [],
  });
  assert.equal(validateBackup(current).ok, true);
});

test('오류 메시지는 토큰과 비밀번호를 숨긴다', () => {
  const redacted = redactSensitiveText('authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaa.bbb password=123456');
  assert.equal(redacted.includes('eyJ'), false);
  assert.equal(redacted.includes('123456'), false);
  assert.equal(redacted.includes('[redacted]'), true);
});
