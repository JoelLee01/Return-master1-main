/**
 * Zigzag collect mapping, invoice, duplicate, window, and preview checks.
 * Uses fixtures. Optional live query uses gitignored .env.local and never prints secrets or PII.
 */
import fs from 'node:fs';
import path from 'node:path';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function parseEnvFile(contents) {
  const out = {};
  for (const raw of contents.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[line.slice(0, eq).trim()] = value;
  }
  return out;
}

function loadLocalEnv() {
  const file = path.resolve('.env.local');
  if (!fs.existsSync(file)) return;
  const parsed = parseEnvFile(fs.readFileSync(file, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (!process.env[key]) process.env[key] = value;
  }
}

async function main() {
  loadLocalEnv();

  const sessionMod = await import('../src/zigzag/session.ts');
  const previousPassword = process.env.ZIGZAG_COLLECT_PASSWORD;
  process.env.ZIGZAG_COLLECT_PASSWORD = 'fixture-pass';
  assert(sessionMod.passwordMatches('fixture-pass'), 'matching password is accepted');
  assert(!sessionMod.passwordMatches('wrong-pass'), 'wrong password is rejected');
  process.env.ZIGZAG_COLLECT_PASSWORD = '';
  assert(!sessionMod.passwordMatches('fixture-pass'), 'missing server password is rejected');
  if (previousPassword) process.env.ZIGZAG_COLLECT_PASSWORD = previousPassword;

  const mapper = await import('../src/zigzag/map.ts');
  const apply = await import('../src/zigzag/apply.ts');
  const windowing = await import('../src/zigzag/window.ts');
  const auth = await import('../src/zigzag/auth.ts');
  const client = await import('../src/zigzag/client.ts');
  const collectMod = await import('../src/zigzag/collect.ts');
  const connectors = await import('../src/zigzag/connectors.ts');

  const fixture = {
    order_item_number: 'OI-1',
    quantity: 1,
    invoice_number: 'ORIGIN-SHIP',
    shipping_company: 'CJ',
    order: { order_number: 'Z-100', orderer: { name: '고객A', mobile_tel: '01011112222' } },
    order_item_product: { kr_name: '2209', kr_options: '블랙,3기본', custom_product_code: '2209' },
    active_request_list: [{
      order_item_request_number: 'REQ-1',
      type: 'RETURN',
      status: 'REQUESTED',
      requested_reason: '단순변심',
      requested_quantity: 1,
      invoice_number: 'PICKUP-1',
      shipping_company: 'LOTTE',
      date_requested: 1766700000000,
    }],
  };

  const mapped = mapper.normalizeZigzagReturn(fixture, 'RETURN');
  assert(mapped.pickupTrackingNumber === 'PICKUP-1', 'pickup uses claim invoice_number');
  assert(mapped.pickupTrackingNumber !== 'ORIGIN-SHIP', 'original shipping invoice is not pickup');
  assert(mapped.pickupShippingCompany === 'LOTTE', 'pickup courier comes from claim');
  assert(mapped.customerPhone === '01011112222', 'phone mapped');
  assert(mapped.customProductCode === '2209', 'product code mapped');
  assert(mapped.claimType === 'RETURN', 'return type');
  assert(typeof mapped.requestedAt === 'string' && mapped.requestedAt.includes('T'), 'request date stored as ISO');
  assert(mapped.marketplace === 'zigzag', 'seller is zigzag');

  const noPickup = mapper.normalizeZigzagReturn({
    ...fixture,
    order_item_number: 'OI-EMPTY',
    active_request_list: [{
      ...fixture.active_request_list[0],
      order_item_request_number: 'REQ-EMPTY',
      invoice_number: '',
      shipping_company: '',
    }],
  }, 'RETURN');
  assert(!noPickup.pickupTrackingNumber, 'missing pickup stays empty');
  const emptyRegister = apply.applyZigzagCollectedReturns([], [], [noPickup]);
  assert(emptyRegister.newCount === 1, 'register even without pickup invoice');

  const exchange = mapper.normalizeZigzagReturn({
    ...fixture,
    order_item_number: 'OI-2',
    active_request_list: [{
      ...fixture.active_request_list[0],
      order_item_request_number: 'REQ-EX',
      type: 'EXCHANGE',
      invoice_number: 'PICKUP-EX',
    }],
  }, 'EXCHANGE');
  assert(exchange.claimType === 'EXCHANGE', 'exchange type');
  assert(exchange.pickupTrackingNumber === 'PICKUP-EX', 'exchange pickup from claim');

  const aggregated = mapper.aggregateZigzagReturns([
    mapped,
    { ...mapped, claimId: 'REQ-1b', quantity: 2, pickupTrackingNumber: '' },
  ]);
  assert(aggregated.length === 1, 'same order and product collapse to one row');
  assert(aggregated[0].quantity === 3, 'quantities are summed');
  assert(aggregated[0].pickupTrackingNumber === 'PICKUP-1', 'pickup kept when summing');

  assert(connectors.zigzagConnector.id === 'zigzag', 'zigzag connector present');
  assert(connectors.smartstoreConnector === null, 'smartstore collect is not implemented');

  assert(
    collectMod.isExchangeNewOutbound('OI-NEW-OUT', new Set(['OI-NEW-OUT'])),
    'exchange new outbound is skipped'
  );
  assert(
    !collectMod.isExchangeNewOutbound('OI-2', new Set(['OI-NEW-OUT'])),
    'original exchange inbound is kept'
  );

  const first = apply.applyZigzagCollectedReturns([], [], [mapped, exchange]);
  assert(first.newCount === 2, 'return and exchange both register to pending');
  assert(first.pendingReturns.every((item) => item.zigzagProductCode === '2209'), 'product code ready for existing match logic');
  assert(first.pendingReturns.every((item) => item.marketplace === 'zigzag'), 'pending rows are zigzag');

  const second = apply.applyZigzagCollectedReturns(first.pendingReturns, [], [mapped, exchange]);
  assert(second.newCount === 0, 'second collect does not add rows');
  assert(second.duplicateCount >= 2, 'duplicates counted');

  const invoiceChange = apply.applyZigzagCollectedReturns(first.pendingReturns, [], [{
    ...mapped,
    pickupTrackingNumber: 'PICKUP-2',
  }]);
  const updated = invoiceChange.pendingReturns.find((item) => item.marketplaceClaimId === 'REQ-1');
  assert(invoiceChange.newCount === 0, 'invoice change does not insert a new row');
  assert(updated.pickupTrackingNumber === 'PICKUP-2', 'pickup overwritten with API value');
  assert(updated.customerName === '고객A', 'general fields stay');
  assert(updated.quantity === 1, 'quantity is not rewritten on duplicate');

  const excelRow = [{
    id: 'excel-z',
    customerName: '고객A',
    orderNumber: 'Z-100',
    productName: '2209',
    optionName: mapped.optionName,
    quantity: 1,
    returnTrackingNumber: '',
    pickupTrackingNumber: '',
    returnReason: '단순변심',
    barcode: 'KEEP-Z',
    zigzagProductCode: '',
    status: 'PENDING',
  }];
  const excelMerge = apply.applyZigzagCollectedReturns(excelRow, [], [mapped]);
  assert(excelMerge.pendingReturns.length === 1, 'excel duplicate is merged not inserted');
  assert(excelMerge.pendingReturns[0].barcode === 'KEEP-Z', 'excel barcode stays');
  assert(excelMerge.pendingReturns[0].pickupTrackingNumber === 'PICKUP-1', 'excel pickup filled from API');
  assert(excelMerge.pendingReturns[0].customerName === '고객A', 'excel general fields stay');

  const preview = apply.classifyZigzagPreview(first.pendingReturns, [], [
    mapped,
    { ...mapped, claimId: 'REQ-NEW', orderNumber: 'Z-NEW', productOrderNumber: 'OI-NEW', productName: '신상품' },
  ]);
  assert(preview.newItems.length === 1, 'preview shows only new rows');
  assert(preview.newItems[0].orderNumber === 'Z-NEW', 'preview new order');

  const now = new Date('2026-12-29T12:00:00+09:00');
  const win = windowing.collectWindow(null, now);
  assert(win.lookbackDays === 7, 'first collect is 7 days');
  assert(String(win.from).length === 8 && String(win.to).length === 8, 'ymd window');
  const later = windowing.collectWindow(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(), now);
  assert(later.lookbackDays === 4, 'later collect overlaps 3 days before last success');
  const capped = windowing.collectWindow(new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000).toISOString(), now);
  assert(capped.lookbackDays === 31, 'lookback is capped at 31 days');

  const header = auth.buildZigzagAuthorization('AK', 'SK', 'query { shop { shop_id } }', 1700000000000);
  assert(header.includes('algorithm=HmacSHA256'), 'header algorithm field');
  assert(header.includes('signed-date=1700000000000'), 'unix ms signed-date');
  assert(!header.includes('SK'), 'secret is not in the header value beyond HMAC');
  let blocked = false;
  try {
    client.assertZigzagQueryOnly('mutation { x }');
  } catch {
    blocked = true;
  }
  assert(blocked, 'mutations are blocked');

  const example = fs.readFileSync(path.resolve('.env.local.example'), 'utf8');
  assert(example.includes('ZIGZAG_ACCESS_KEY=your-zigzag-access-key'), 'example access key is a placeholder');
  assert(example.includes('ZIGZAG_SECRET_KEY=your-zigzag-secret-key'), 'example secret key is a placeholder');
  assert(example.includes('ZIGZAG_API_URL=https://openapi.zigzag.kr/1/graphql'), 'example uses production graphql url');
  const accessLine = (example.split(/\r?\n/).find((line) => line.startsWith('ZIGZAG_ACCESS_KEY=')) || '').trim();
  assert(accessLine === 'ZIGZAG_ACCESS_KEY=your-zigzag-access-key', 'example has no real access key');
  assert(example.includes('ZIGZAG_COLLECT_PASSWORD=replace-with-an-admin-password'), 'example admin password is a placeholder');
  assert(!example.includes('MARKETPLACE_OPERATOR_PASSWORD'), 'marketplace vault passwords are not ported');
  assert(!fs.existsSync(path.resolve('src/marketplace')), 'PR #9 marketplace module was not ported');

  const source = [
    fs.readFileSync(path.resolve('src/zigzag/map.ts'), 'utf8'),
    fs.readFileSync(path.resolve('src/zigzag/collect.ts'), 'utf8'),
  ].join('\n');
  assert(source.includes('request.invoice_number'), 'pickup maps from OrderItemRequest.invoice_number');
  assert(source.includes('원배송') || source.includes('OrderItem.invoice_number'), 'origin invoice is called out as unused');

  console.log('zigzag collect fixture checks passed');

  if (!process.env.ZIGZAG_ACCESS_KEY || !process.env.ZIGZAG_SECRET_KEY) {
    console.log('live zigzag collect skipped (no .env.local keys)');
    return;
  }

  const shop = await collectMod.testZigzagConnection();
  assert(shop.status === 'connected', `live shop auth: ${shop.status} ${shop.message}`);
  const live = await collectMod.collectZigzagReturns({ lastSuccessSyncAt: null });
  assert(live.errors.length === 0, `live collect error: ${live.errors[0] || ''}`);
  const pickupFromItem = live.items.some((item) => item.pickupTrackingNumber === 'ORIGIN-SHIP');
  assert(!pickupFromItem, 'live items did not use the fixture original-shipping sentinel');
  const returns = live.items.filter((item) => item.claimType !== 'EXCHANGE').length;
  const exchanges = live.items.filter((item) => item.claimType === 'EXCHANGE').length;
  const withPickup = live.items.filter((item) => item.pickupTrackingNumber).length;
  const withoutPickup = live.items.length - withPickup;
  const firstLive = apply.applyZigzagCollectedReturns([], [], live.items);
  const liveDuplicate = apply.applyZigzagCollectedReturns(firstLive.pendingReturns, [], live.items);
  assert(liveDuplicate.newCount === 0, 'second live apply inserts no new rows');
  const previewLive = apply.classifyZigzagPreview([], [], live.items);
  assert(previewLive.newItems.length === firstLive.newCount, 'preview new count matches register');
  console.log(`live zigzag collect ok: items=${live.items.length} returns=${returns} exchanges=${exchanges} pickup=${withPickup} emptyPickup=${withoutPickup} window=${live.from}-${live.to}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
