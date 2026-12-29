import { MarketplaceHttpError } from '../http';
import { CollectResult, ConnectorTestResult, NormalizedReturn } from '../types';
import { aggregateZigzagReturns, normalizeZigzagReturn } from '../DataNormalizer';
import { zigzagGraphql } from './client';
import { readZigzagEnv } from './env';
import { ZIGZAG_EXCHANGE_NEW_QUERY, ZIGZAG_REQUESTED_QUERY, ZIGZAG_SHOP_QUERY } from './queries';
import { collectWindow } from './window';

const PAGE_SIZE = 50;
const PAGE_CAP = 2000;

async function paginateRequested(
  requestType: 'RETURN' | 'EXCHANGE',
  from: number,
  to: number,
  signal?: AbortSignal
): Promise<{ items: any[]; totalCount: number }> {
  const first = await zigzagGraphql<{
    requested_order_item_list?: { item_list?: any[]; total_count?: number };
  }>({
    query: ZIGZAG_REQUESTED_QUERY,
    variables: { from, to, requestType, limit: PAGE_SIZE, skip: 0 },
    signal,
  });
  const page = first.requested_order_item_list || {};
  const totalCount = Number(page.total_count || 0);
  const items = [...(page.item_list || [])];
  let skip = PAGE_SIZE;
  while (items.length < totalCount && skip < PAGE_CAP) {
    const more = await zigzagGraphql<{
      requested_order_item_list?: { item_list?: any[]; total_count?: number };
    }>({
      query: ZIGZAG_REQUESTED_QUERY,
      variables: { from, to, requestType, limit: PAGE_SIZE, skip },
      signal,
    });
    const next = more.requested_order_item_list?.item_list || [];
    if (!next.length) break;
    items.push(...next);
    skip += PAGE_SIZE;
  }
  return { items, totalCount };
}

async function loadExchangeNewOutboundIds(from: number, to: number, signal?: AbortSignal): Promise<Set<string>> {
  const ids = new Set<string>();
  const first = await zigzagGraphql<{
    exchange_new_order_item_list?: { item_list?: any[]; total_count?: number };
  }>({
    query: ZIGZAG_EXCHANGE_NEW_QUERY,
    variables: { from, to, limit: PAGE_SIZE, skip: 0 },
    signal,
  });
  const totalCount = Number(first.exchange_new_order_item_list?.total_count || 0);
  const pages = [...(first.exchange_new_order_item_list?.item_list || [])];
  let skip = PAGE_SIZE;
  while (pages.length < totalCount && skip < PAGE_CAP) {
    const more = await zigzagGraphql<{
      exchange_new_order_item_list?: { item_list?: any[] };
    }>({
      query: ZIGZAG_EXCHANGE_NEW_QUERY,
      variables: { from, to, limit: PAGE_SIZE, skip },
      signal,
    });
    const next = more.exchange_new_order_item_list?.item_list || [];
    if (!next.length) break;
    pages.push(...next);
    skip += PAGE_SIZE;
  }
  for (const row of pages) {
    const neu = row?.exchange_new_order_item?.order_item_number;
    if (neu) ids.add(String(neu).trim());
  }
  return ids;
}

export function isExchangeNewOutbound(productOrderNumber: string | undefined, outboundIds: Set<string>): boolean {
  const id = String(productOrderNumber || '').trim();
  return Boolean(id && outboundIds.has(id));
}

export async function testZigzagConnection(): Promise<ConnectorTestResult> {
  try {
    readZigzagEnv();
    const data = await zigzagGraphql<{ shop?: { shop_id?: string } }>({ query: ZIGZAG_SHOP_QUERY });
    if (!data?.shop?.shop_id) {
      return { status: 'auth_error', message: '지그재그 스토어 인증에 실패했습니다.', permissionOk: false };
    }
    return { status: 'connected', message: '지그재그 연결을 확인했습니다.', permissionOk: true };
  } catch (error) {
    if (error instanceof MarketplaceHttpError) {
      return { status: error.kind, message: error.message, permissionOk: false };
    }
    return { status: 'api_error', message: error instanceof Error ? error.message : '연결 테스트 실패', permissionOk: false };
  }
}

export async function collectZigzagReturns(options: {
  lastSuccessSyncAt?: string | null;
  signal?: AbortSignal;
} = {}): Promise<CollectResult & { from: number; to: number; lookbackDays: number }> {
  const { from, to, lookbackDays } = collectWindow(options.lastSuccessSyncAt);
  const result: CollectResult & { from: number; to: number; lookbackDays: number } = {
    items: [],
    failedCount: 0,
    errors: [],
    from,
    to,
    lookbackDays,
  };

  try {
    const [returns, exchanges, exchangeNewOutboundIds] = await Promise.all([
      paginateRequested('RETURN', from, to, options.signal),
      paginateRequested('EXCHANGE', from, to, options.signal),
      loadExchangeNewOutboundIds(from, to, options.signal),
    ]);

    const mapped: NormalizedReturn[] = [];
    for (const item of returns.items) {
      const normalized = normalizeZigzagReturn(item, 'RETURN');
      if (normalized) mapped.push(normalized);
    }
    for (const item of exchanges.items) {
      const normalized = normalizeZigzagReturn(item, 'EXCHANGE');
      if (!normalized) continue;
      if (isExchangeNewOutbound(normalized.productOrderNumber, exchangeNewOutboundIds)) continue;
      mapped.push(normalized);
    }

    result.items = aggregateZigzagReturns(mapped);
    return result;
  } catch (error) {
    result.failedCount += 1;
    result.errors.push(error instanceof Error ? error.message : '지그재그 수집 실패');
    return result;
  }
}
