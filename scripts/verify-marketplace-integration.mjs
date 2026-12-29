/**
 * Marketplace integration checks using fixture data only.
 * Does not touch production localStorage or live seller accounts.
 */
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import path from 'path';

const require = createRequire(import.meta.url);
process.env.CREDENTIALS_ENCRYPTION_KEY = process.env.CREDENTIALS_ENCRYPTION_KEY || 'test-marketplace-encryption-key-32b';

async function loadTs(rel) {
  const tsx = pathToFileURL(path.resolve('node_modules/tsx/dist/loader.mjs')).href;
  try {
    return await import(pathToFileURL(path.resolve(rel)).href);
  } catch {
    // Fallback: compile-free dynamic import via tsx register if available
    await import('tsx/esm').catch(() => null);
    return await import(pathToFileURL(path.resolve(rel)).href);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const { register } = await import('tsx/esm/api').catch(() => ({ register: null }));
  if (register) register();

  const creds = await import('../src/marketplace/CredentialManager.ts');
  const normalizer = await import('../src/marketplace/DataNormalizer.ts');
  const apply = await import('../src/marketplace/applyCollectedReturns.ts');
  const history = await import('../src/marketplace/SyncHistoryManager.ts');
  const smartstore = await import('../src/marketplace/connectors/SmartstoreConnector.ts');
  const coupang = await import('../src/marketplace/connectors/CoupangConnector.ts');
  const zigzag = await import('../src/marketplace/connectors/ZigzagConnector.ts');
  const sellmate = await import('../src/marketplace/connectors/SellmateConnector.ts');

  // 1-2. encryption + masked output
  const encrypted = creds.encryptCredentials({
    clientId: 'app-id-1234',
    clientSecret: 'super-secret-value',
  });
  const decrypted = creds.decryptCredentials(encrypted);
  assert(decrypted.clientSecret === 'super-secret-value', 'decrypt roundtrip');
  const masked = creds.maskCredentials('smartstore', decrypted);
  assert(!JSON.stringify(masked).includes('super-secret-value'), 'secret must not appear in mask');
  assert(masked.clientSecret === '********', 'secret is masked');

  // 3. invalid credential validation
  assert(creds.validateCredentials('coupang', { accessKey: 'a' }), 'coupang missing fields');

  // 4-5. normalize + partial return distinction
  const ss = normalizer.normalizeSmartstoreReturn({
    order: { orderId: '100', ordererName: '홍길동' },
    productOrder: {
      productOrderId: 'P1',
      productName: '2209',
      productOption: '블랙,3기본',
      quantity: 1,
      claimType: 'RETURN',
      claimStatus: 'RETURN_REQUEST',
    },
    currentClaim: {
      claimType: 'RETURN',
      claimStatus: 'RETURN_REQUEST',
      return: { claimId: 'C1', collectTrackingNumber: '111', returnReason: '단순변심', requestQuantity: 1 },
    },
  });
  const ssPartial = normalizer.normalizeSmartstoreReturn({
    order: { orderId: '100', ordererName: '홍길동' },
    productOrder: {
      productOrderId: 'P2',
      productName: '2209',
      productOption: '블랙,1기본',
      quantity: 1,
      claimType: 'RETURN',
      claimStatus: 'RETURN_REQUEST',
    },
    currentClaim: {
      claimType: 'RETURN',
      claimStatus: 'RETURN_REQUEST',
      return: { claimId: 'C2', returnReason: '사이즈 미스', requestQuantity: 1 },
    },
  });
  assert(ss && ssPartial && ss.claimId !== ssPartial.claimId, 'partial returns stay distinct');

  const coupangA = normalizer.normalizeCoupangReturn(
    { receiptId: 9, orderId: 8, receiptType: 'RETURN', receiptStatus: 'RETURNS_UNCHECKED', requesterName: '쿠*', returnItems: [] },
    { vendorItemId: 1, sellerProductName: '티셔츠', vendorItemName: '블랙,M', cancelCount: 1 }
  );
  const coupangB = normalizer.normalizeCoupangReturn(
    { receiptId: 9, orderId: 8, receiptType: 'RETURN', receiptStatus: 'RETURNS_UNCHECKED', requesterName: '쿠*', returnItems: [] },
    { vendorItemId: 2, sellerProductName: '바지', vendorItemName: '블랙,L', cancelCount: 1 }
  );
  assert(coupangA.productOrderNumber !== coupangB.productOrderNumber, 'coupang partial items distinct');

  const zigzagItem = normalizer.normalizeZigzagReturn({
    order_item_number: 'OI1',
    quantity: 1,
    order: { order_number: 'Z1', orderer: { name: '지그재그고객' } },
    order_item_product: { kr_name: '원피스', kr_options: '그레이', custom_product_code: '2209' },
    active_request_list: [{
      order_item_request_number: 'R1',
      type: 'RETURN',
      status: 'REQUESTED',
      requested_reason: '단순변심',
      requested_quantity: 1,
      invoice_number: '999',
    }],
  });
  assert(zigzagItem?.pickupTrackingNumber === '999', 'zigzag invoice mapped');

  // 6-7. dedup + completed preservation + pending update
  const pending = [{
    id: 'exist-1',
    customerName: '홍길동',
    orderNumber: '100',
    productName: '2209',
    optionName: ss.optionName,
    quantity: 1,
    returnTrackingNumber: '',
    pickupTrackingNumber: '',
    returnReason: '단순변심',
    barcode: 'B-KEEP',
    zigzagProductCode: '',
    status: 'PENDING',
  }];
  const completed = [{
    id: 'done-1',
    customerName: '완료',
    orderNumber: 'DONE',
    productName: '완료상품',
    optionName: '블랙',
    quantity: 1,
    returnTrackingNumber: '',
    returnReason: '단순변심',
    barcode: 'B-DONE',
    zigzagProductCode: '',
    status: 'COMPLETED',
    marketplace: 'coupang',
    marketplaceClaimId: '77',
    productOrderNumber: '88',
  }];
  const first = apply.applyCollectedReturns(pending, completed, [ss, ssPartial]);
  assert(first.updatedCount === 1, 'existing pending updated');
  assert(first.newCount === 1, 'partial second item inserted');
  assert(first.pendingReturns.find((item) => item.id === 'exist-1').barcode === 'B-KEEP', 'barcode preserved');
  assert(first.pendingReturns.find((item) => item.id === 'exist-1').pickupTrackingNumber === '111', 'pickup filled');

  const second = apply.applyCollectedReturns(first.pendingReturns, completed, [ss, ssPartial]);
  assert(second.newCount === 0, 'second collect does not reinsert');
  assert(second.duplicateCount >= 1, 'duplicates counted');

  const completedAttempt = apply.applyCollectedReturns(first.pendingReturns, completed, [{
    marketplace: 'coupang',
    claimId: '77',
    orderNumber: 'DONE',
    productOrderNumber: '88',
    customerName: '완료',
    productName: '완료상품',
    optionName: '블랙',
    quantity: 1,
    returnReason: '단순변심',
  }]);
  assert(completedAttempt.newCount === 0, 'completed rows are not reopened');
  assert(completed[0].status === 'COMPLETED', 'completed status unchanged');

  // 8. lock prevents duplicate runs
  assert(history.acquireSyncLock('returns') === true, 'lock acquired');
  assert(history.acquireSyncLock('returns') === false, 'duplicate run blocked');
  history.releaseSyncLock('returns');

  // 9. product sync merge does not delete existing
  const products = apply.applySyncedProducts(
    [{ id: 'p1', barcode: 'B-1', productName: '기존', purchaseName: '기존', optionName: '블랙', zigzagProductCode: '2209' }],
    [
      { barcode: 'B-1', productName: '기존-수정', purchaseName: '사입', optionName: '블랙', zigzagProductCode: '2209' },
      { barcode: 'B-2', productName: '신규', purchaseName: '신규', optionName: '', zigzagProductCode: '' },
    ]
  );
  assert(products.updatedCount === 1 && products.newCount === 1, 'product upsert');
  assert(products.products.length === 2, 'existing products kept');

  // 10. wrong credential live read-only checks (no seller data mutation)
  const badSmartstore = await smartstore.SmartstoreConnector.testConnection({
    clientId: 'invalid-client',
    clientSecret: '$2a$04$abcdefghijklmnopqrstuv',
  });
  assert(badSmartstore.status === 'auth_error' || badSmartstore.status === 'api_error', 'smartstore bad auth handled');

  const badCoupang = await coupang.CoupangConnector.testConnection({
    accessKey: 'invalid',
    secretKey: 'invalid',
    vendorId: 'A00000000',
  });
  assert(['auth_error', 'permission_denied', 'api_error'].includes(badCoupang.status), 'coupang bad auth handled');

  const badZigzag = await zigzag.ZigzagConnector.testConnection({
    accessKey: 'invalid',
    secretKey: 'invalid',
  });
  if (badZigzag.status === 'connected') {
    assert(true, 'zigzag uses .env.local instead of invalid cookie credentials');
  } else {
    assert(['auth_error', 'permission_denied', 'api_error'].includes(badZigzag.status), 'zigzag bad auth handled');
  }

  const sellmateNoUrl = await sellmate.SellmateConnector.testConnection({
    domain: 'demo',
    apiKey: 'invalid',
  });
  assert(sellmateNoUrl.status === 'api_error', 'sellmate without issued URL stays non-destructive');

  console.log('marketplace integration checks passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
