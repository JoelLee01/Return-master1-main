#!/usr/bin/env node
/**
 * Independent Zigzag Open API query checker.
 * Query-only. Does not touch the return-management app, Supabase, Vercel, or backups.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from './lib/env.mjs';
import { postGraphql } from './lib/client.mjs';
import {
  HELLO_QUERY,
  REQUESTED_ORDER_ITEM_LIST_QUERY,
  EXCHANGE_NEW_ORDER_ITEM_LIST_QUERY,
  lastSevenDaysKst,
} from './lib/queries.mjs';
import { aggregateFieldReport, flattenExchangeNewItems, flattenRequestedItems } from './lib/fields.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PAGE_SIZE = 20;

function line(label, value) {
  console.log(`${label}: ${value}`);
}

function failLine(result) {
  const c = result.classification || {};
  return `${c.category || '실패'} (HTTP ${result.httpStatus || '-'}) ${c.detail || ''}`.trim();
}

async function paginateRequested({ config, requestType, from, to }) {
  const first = await postGraphql({
    ...authArgs(config),
    query: REQUESTED_ORDER_ITEM_LIST_QUERY,
    variables: { from, to, requestType, limit: PAGE_SIZE, skip: 0 },
  });
  if (!first.ok) {
    return { ok: false, result: first, items: [], totalCount: 0, pagination: '실패' };
  }
  const page1 = flattenRequestedItems(first.data);
  const totalCount = Number(page1.totalCount || 0);
  const items = [...page1.items];

  if (totalCount > PAGE_SIZE) {
    const second = await postGraphql({
      ...authArgs(config),
      query: REQUESTED_ORDER_ITEM_LIST_QUERY,
      variables: { from, to, requestType, limit: PAGE_SIZE, skip: PAGE_SIZE },
    });
    if (!second.ok) {
      return { ok: true, result: first, items, totalCount, pagination: '실패' };
    }
    const page2 = flattenRequestedItems(second.data);
    if (Number(page2.totalCount) !== totalCount) {
      return { ok: true, result: first, items, totalCount, pagination: '실패' };
    }
    items.push(...page2.items);
  }

  let skip = PAGE_SIZE * 2;
  while (items.length < totalCount && skip < totalCount) {
    const more = await postGraphql({
      ...authArgs(config),
      query: REQUESTED_ORDER_ITEM_LIST_QUERY,
      variables: { from, to, requestType, limit: PAGE_SIZE, skip },
    });
    if (!more.ok) break;
    const page = flattenRequestedItems(more.data);
    if (!page.items.length) break;
    items.push(...page.items);
    skip += PAGE_SIZE;
  }

  const pagination = totalCount <= PAGE_SIZE || items.length >= Math.min(totalCount, PAGE_SIZE * 2)
    ? '성공'
    : '실패';
  return { ok: true, result: first, items, totalCount, pagination };
}

function authArgs(config) {
  return {
    apiUrl: config.apiUrl,
    accessKey: config.accessKey,
    secretKey: config.secretKey,
    signingMode: config.signingMode,
    authorize: true,
  };
}

async function main() {
  const config = resolveConfig(repoRoot);
  const { from, to } = lastSevenDaysKst();

  console.log('지그재그 Open API 조회 검증 (Query only)');
  line('API URL', config.apiUrl);
  line('서명 모드', config.signingMode);
  line('환경파일', config.loadedFrom.join(', ') || '(없음)');
  line('Access Key', config.hasAccessKey ? '입력됨' : '없음');
  line('Secret Key', config.hasSecretKey ? '입력됨' : '없음');
  line('조회 기간(KST)', `${from} ~ ${to}`);
  console.log('');

  const probe = await postGraphql({
    apiUrl: config.apiUrl,
    query: HELLO_QUERY,
    authorize: false,
  });
  line(
    '엔드포인트(무인증 연결)',
    probe.ok
      ? `HTTP ${probe.httpStatus} / GraphQL hello 수신`
      : probe.httpStatus
        ? `HTTP ${probe.httpStatus} / ${probe.classification?.category || '응답'}`
        : `연결 실패 / ${probe.classification?.category || '네트워크 오류'}`,
  );
  console.log('');

  const summary = {
    auth: '미실행',
    returns: '미실행',
    returnCount: 0,
    exchanges: '미실행',
    exchangeCount: 0,
    exchangeNew: '미실행',
    exchangeNewCount: 0,
    productName: '미확인',
    productOption: '미확인',
    invoiceField: '미확인',
    invoiceHasValue: 0,
    shippingCompany: '미확인',
    pagination: '미실행',
  };

  if (!config.hasAccessKey || !config.hasSecretKey) {
    line('인증', '미실행 — ZIGZAG_ACCESS_KEY / ZIGZAG_SECRET_KEY 가 없습니다');
    line('반품 조회', '미실행');
    line('교환 조회', '미실행');
    printHowTo();
    printSummary(summary);
    process.exitCode = 2;
    return;
  }

  const hello = await postGraphql({ ...authArgs(config), query: HELLO_QUERY });
  if (!hello.ok) {
    summary.auth = '실패';
    line('인증', `실패 — ${failLine(hello)}`);
    printSummary(summary);
    process.exitCode = 1;
    return;
  }
  const helloMessage = hello.data?.hello?.message;
  summary.auth = typeof helloMessage === 'string' && helloMessage.length > 0 ? '성공' : '실패';
  line('인증', summary.auth);
  if (summary.auth !== '성공') {
    printSummary(summary);
    process.exitCode = 1;
    return;
  }

  const returns = await paginateRequested({ config, requestType: 'RETURN', from, to });
  if (!returns.ok) {
    summary.returns = '실패';
    line('반품 조회', `실패 — ${failLine(returns.result)}`);
  } else {
    summary.returns = '성공';
    summary.returnCount = returns.totalCount;
    summary.pagination = returns.pagination;
    line('반품 조회', '성공');
    line('반품 조회 건수', `${returns.totalCount}건`);
    line('반품 페이지네이션', returns.pagination);
    if (returns.totalCount === 0) line('반품 데이터', '없음 (최근 7일)');
  }

  const exchanges = await paginateRequested({ config, requestType: 'EXCHANGE', from, to });
  if (!exchanges.ok) {
    summary.exchanges = '실패';
    line('교환 요청 조회', `실패 — ${failLine(exchanges.result)}`);
  } else {
    summary.exchanges = '성공';
    summary.exchangeCount = exchanges.totalCount;
    if (summary.pagination === '미실행') summary.pagination = exchanges.pagination;
    else if (exchanges.pagination === '실패') summary.pagination = '실패';
    line('교환 요청 조회', '성공 (requested_order_item_list + EXCHANGE)');
    line('교환 요청 조회 건수', `${exchanges.totalCount}건`);
    if (exchanges.totalCount === 0) line('교환 요청 데이터', '없음 (최근 7일)');
  }

  const exchangeNew = await postGraphql({
    ...authArgs(config),
    query: EXCHANGE_NEW_ORDER_ITEM_LIST_QUERY,
    variables: { from, to, limit: PAGE_SIZE, skip: 0 },
  });
  if (!exchangeNew.ok) {
    summary.exchangeNew = '실패';
    line('교환 신규주문 조회', `실패 — ${failLine(exchangeNew)} (별도 Query exchange_new_order_item_list)`);
  } else {
    const flat = flattenExchangeNewItems(exchangeNew.data);
    summary.exchangeNew = '성공';
    summary.exchangeNewCount = Number(flat.totalCount || 0);
    line('교환 신규주문 조회', '성공 (exchange_new_order_item_list)');
    line('교환 신규주문 건수', `${summary.exchangeNewCount}건`);
  }

  const fieldItems = [...(returns.items || []), ...(exchanges.items || [])];
  if (fieldItems.length > 0) {
    const report = aggregateFieldReport(fieldItems);
    summary.productName = report.product_name.confirmed;
    summary.productOption = report.product_option.confirmed;
    summary.invoiceField = report.request_invoice_number.confirmed === '확인' || report.item_invoice_number.confirmed === '확인'
      ? '확인'
      : '미확인';
    summary.invoiceHasValue = (report.request_invoice_number.hasValueCount || 0)
      + (report.item_invoice_number.hasValueCount || 0);
    summary.shippingCompany = report.request_shipping_company.confirmed === '확인' || report.item_shipping_company.confirmed === '확인'
      ? '확인'
      : '미확인';

    console.log('');
    console.log('필드 검증 (문서 존재 ≠ 실제 값)');
    for (const row of Object.values(report)) {
      const empty = row.counts.empty_string || 0;
      const nulled = row.counts.null || 0;
      const missing = row.counts.missing || 0;
      line(
        row.label,
        `${row.confirmed} / 값있음 ${row.hasValueCount}건 / null ${nulled} / 빈문자열 ${empty} / 필드없음 ${missing}`,
      );
    }
  } else if (summary.returns === '성공' && summary.exchanges === '성공') {
    line('필드 검증', '최근 7일 데이터가 없어 실제 값 존재 여부는 확인하지 못함 (스키마 필드만 요청됨)');
  }

  printSummary(summary);
  const failed = [summary.auth, summary.returns, summary.exchanges].includes('실패');
  process.exitCode = failed ? 1 : 0;
}

function printHowTo() {
  console.log('');
  console.log('실행 방법');
  console.log('1. 카카오스타일 파트너센터 → API 인증키에서 Access Key / Secret Key 발급 (GET-ORDER)');
  console.log('2. 프로젝트 루트 .env.local 또는 scripts/zigzag-api-check/.env.local 에 입력:');
  console.log('   ZIGZAG_ACCESS_KEY=...');
  console.log('   ZIGZAG_SECRET_KEY=...');
  console.log('   ZIGZAG_API_URL=https://openapi.alpha.zigzag.kr/1/graphql');
  console.log('3. 키가 운영 환경용이면 URL을 파트너 문서의 운영 주소로만 바꿉니다. 추측하지 않습니다.');
  console.log('4. node scripts/zigzag-api-check/run.mjs');
  console.log('Git에 키를 커밋하지 마십시오. Vercel/Supabase/LocalStorage에 넣지 마십시오.');
}

function printSummary(summary) {
  console.log('');
  console.log('요약');
  line('인증', summary.auth);
  line('반품 조회', summary.returns);
  line('반품 조회 건수', `${summary.returnCount}건`);
  line('교환 조회', summary.exchanges);
  line('교환 조회 건수', `${summary.exchangeCount}건`);
  line('상품명 필드', summary.productName);
  line('상품 옵션 필드', summary.productOption);
  line('수거송장번호 필드', summary.invoiceField);
  line('실제 송장번호 값 존재', `${summary.invoiceHasValue}건`);
  line('택배사 필드', summary.shippingCompany);
  line('페이지네이션', summary.pagination);
}

main().catch((error) => {
  console.error('실행 오류:', error instanceof Error ? error.message : 'unknown');
  process.exit(1);
});
