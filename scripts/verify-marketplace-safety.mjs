/**
 * Marketplace safety checks with fixture data only.
 * Does not use seller credentials or production return rows.
 */
import { pathToFileURL } from 'url';
import path from 'path';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const { register } = await import('tsx/esm/api').catch(() => ({ register: null }));
  if (register) register();

  const apply = await import('../src/marketplace/applyCollectedReturns.ts');
  const normalizer = await import('../src/marketplace/DataNormalizer.ts');
  const coupang = await import('../src/marketplace/connectors/CoupangConnector.ts');
  const guard = await import('../src/marketplace/requestGuard.ts');
  const sync = await import('../src/marketplace/SyncManager.ts');

  const collected = {
    marketplace: 'smartstore',
    claimId: 'C1',
    orderNumber: '100',
    productOrderNumber: 'P1',
    customerName: '홍길동',
    productName: '2209',
    optionName: '블랙,3기본',
    quantity: 1,
    returnReason: '단순변심',
    pickupTrackingNumber: '111',
    marketplaceStatus: 'RETURN_REQUEST',
  };

  const first = apply.applyCollectedReturns([], [], [collected]);
  const second = apply.applyCollectedReturns(first.pendingReturns, [], [collected]);
  assert(second.newCount === 0 && second.pendingReturns.length === 1, 'same API row is not inserted twice');

  const excelPending = [{
    id: 'excel-1',
    customerName: '홍길동',
    orderNumber: '100',
    productName: '2209 니트 원피스',
    optionName: '블랙, 3 기본',
    quantity: 1,
    returnTrackingNumber: '',
    pickupTrackingNumber: '',
    returnReason: '단순변심',
    barcode: 'KEEP',
    zigzagProductCode: '',
    status: 'PENDING',
  }];
  const nameMismatch = apply.applyCollectedReturns(excelPending, [], [collected]);
  assert(nameMismatch.pendingReturns.length === 1, 'different product names are not auto-merged');
  assert(nameMismatch.reviewCount === 1, 'name mismatch stays in review');
  assert(nameMismatch.pendingReturns[0].barcode === 'KEEP', 'existing excel row is unchanged');

  const excelSame = [{
    ...excelPending[0],
    productName: '2209',
    optionName: '블랙, 3 기본',
  }];
  const optionMatch = apply.applyCollectedReturns(excelSame, [], [collected]);
  assert(optionMatch.updatedCount === 1 && optionMatch.pendingReturns.length === 1, 'normalized color and size match');
  assert(optionMatch.pendingReturns[0].barcode === 'KEEP', 'matched excel barcode stays');

  const otherColor = apply.applyCollectedReturns([{
    ...excelSame[0],
    optionName: '화이트,3기본',
  }], [], [collected]);
  assert(otherColor.updatedCount === 0, 'different color is not merged');

  const completed = [{
    id: 'done-1',
    customerName: '홍길동',
    orderNumber: '100',
    productName: '2209',
    optionName: '블랙,3기본',
    quantity: 1,
    returnTrackingNumber: '',
    pickupTrackingNumber: '111',
    returnReason: '단순변심',
    barcode: 'B-DONE',
    zigzagProductCode: '',
    status: 'COMPLETED',
    completedAt: '2026-12-01',
  }];
  const completedAgain = apply.applyCollectedReturns([], completed, [{ ...collected, marketplaceStatus: 'RETURN_DONE' }]);
  assert(completedAgain.newCount === 0 && completedAgain.pendingReturns.length === 0, 'completed return is not re-registered');
  assert(completed[0].status === 'COMPLETED' && completed[0].quantity === 1, 'completed status and quantity stay');

  const completedNameGap = apply.applyCollectedReturns([], [{
    ...completed[0],
    productName: '2209 니트 원피스',
  }], [collected]);
  assert(completedNameGap.newCount === 0, 'uncertain completed match is not re-registered');
  assert(completedNameGap.reviewCount === 1, 'uncertain completed match stays in review');
  assert(completed[0].status === 'COMPLETED', 'completed row is not modified');

  const partial = apply.applyCollectedReturns([], [], [
    collected,
    { ...collected, claimId: 'C2', productOrderNumber: 'P2', optionName: '블랙,1기본' },
  ]);
  assert(partial.newCount === 2 && partial.pendingReturns.length === 2, 'partial returns stay separate');

  const coupangQuery = coupang.buildCoupangReturnQuery({
    createdAtFrom: '2026-12-01',
    createdAtTo: '2026-12-07',
    status: 'UC',
    nextToken: 'abc',
  });
  assert(coupangQuery.includes('status=UC'), 'coupang query includes status');
  assert(coupangQuery.includes('nextToken=abc'), 'coupang query keeps nextToken');
  assert(!coupangQuery.includes('orderId='), 'list query does not invent orderId');

  const keyA = normalizer.marketplaceDuplicateKey(collected);
  const keyB = normalizer.marketplaceDuplicateKey({ ...collected, optionName: '블랙, 3 기본', quantity: 2 });
  assert(keyA === keyB, 'marketplace identity ignores option text and quantity');

  process.env.NODE_ENV = 'development';
  delete process.env.VERCEL_ENV;
  const origins = guard.allowedMarketplaceOrigins();
  assert(origins.includes('https://return-master1-main.vercel.app'), 'production origin is listed');
  assert(origins.includes('http://localhost:3002'), 'local origin is listed outside production');
  assert(!origins.includes('https://evil.example'), 'arbitrary origin is not listed');

  const mixed = await sync.collectMarketplaceReturns({
    marketplaces: ['smartstore', 'coupang'],
    credentials: {},
    lookbackDays: 1,
  });
  assert(mixed.marketplaces.length === 2, 'both marketplaces return a result');
  assert(mixed.marketplaces.every((item) => item.success === false), 'missing credentials fail independently');

  console.log('marketplace safety checks passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
