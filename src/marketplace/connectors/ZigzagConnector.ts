import { fetchJsonWithRetry, MarketplaceHttpError, classifyHttpStatus, redactSecrets } from '../http';
import { normalizeZigzagReturn } from '../DataNormalizer';
import {
  CollectResult,
  ConnectorTestResult,
  MarketplaceConnector,
  MarketplaceCredentials,
} from '../types';

const ENDPOINT = 'https://zigzag.kr/_openapi/openapi.graphql';

async function graphql(credentials: MarketplaceCredentials, query: string, variables?: Record<string, unknown>) {
  return fetchJsonWithRetry(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${credentials.accessKey!.trim()}:${credentials.secretKey!.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
}

function ymd(date: Date): number {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return Number(`${y}${m}${d}`);
}

const RETURN_QUERY = `
  query RequestedReturns($from: Int, $to: Int, $limit: Int, $skip: Int) {
    requested_order_item_list(
      date_requested_ymd_from: $from
      date_requested_ymd_to: $to
      request_type: RETURN
      limit_count: $limit
      skip_count: $skip
    ) {
      total_count
      item_list {
        order_item_number
        quantity
        order { order_number orderer { name } }
        order_item_product { kr_name kr_options custom_product_code }
        product_info { name options custom_product_code }
        active_request_list {
          order_item_request_number
          type
          status
          collecting_type
          requested_reason
          requested_quantity
          invoice_number
          date_requested
        }
      }
    }
  }
`;

export const ZigzagConnector: MarketplaceConnector = {
  id: 'zigzag',

  async testConnection(credentials) {
    try {
      const { status, body } = await graphql(credentials, 'query { shop { shop_id shop_name } }');
      if (status === 401) {
        return { status: 'auth_error', message: '지그재그 인증에 실패했습니다.', permissionOk: false };
      }
      if (status === 403) {
        return { status: 'permission_denied', message: '지그재그 조회 권한이 없습니다.', permissionOk: false };
      }
      if (body?.errors?.length) {
        const message = redactSecrets(body.errors[0]?.message || '지그재그 API 오류');
        const kind = /auth|unauthor|인증/i.test(message) ? 'auth_error' : /permission|권한/i.test(message) ? 'permission_denied' : 'api_error';
        return { status: kind, message, permissionOk: false };
      }
      if (status >= 400 || !body?.data?.shop) {
        return { status: 'api_error', message: '지그재그 스토어 정보를 확인하지 못했습니다.', permissionOk: false };
      }

      const to = ymd(new Date());
      const fromDate = new Date();
      fromDate.setDate(fromDate.getDate() - 1);
      const claim = await graphql(credentials, RETURN_QUERY, {
        from: ymd(fromDate),
        to,
        limit: 1,
        skip: 0,
      });
      if (claim.status === 403 || claim.body?.errors?.some((e: any) => /permission|권한|GET_ORDER/i.test(e?.message || ''))) {
        return { status: 'permission_denied', message: '지그재그 주문/클레임 조회 권한이 없습니다.', permissionOk: false };
      }
      if (claim.status >= 400 || claim.body?.errors?.length) {
        return { status: 'api_error', message: redactSecrets(claim.body?.errors?.[0]?.message || '지그재그 클레임 조회 실패'), permissionOk: false };
      }
      return { status: 'connected', message: '지그재그 연결 및 클레임 조회 권한을 확인했습니다.', permissionOk: true };
    } catch (error) {
      if (error instanceof MarketplaceHttpError) {
        return { status: error.kind, message: error.message, permissionOk: false };
      }
      return { status: 'api_error', message: error instanceof Error ? error.message : '연결 테스트 실패', permissionOk: false };
    }
  },

  async collectReturns(credentials, lookbackDays) {
    const result: CollectResult = { items: [], failedCount: 0, errors: [] };
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - Math.max(lookbackDays, 1));
    const limit = 50;
    let skip = 0;
    let total = Infinity;

    while (skip < total && skip < 2000) {
      const { status, body } = await graphql(credentials, RETURN_QUERY, {
        from: ymd(from),
        to: ymd(to),
        limit,
        skip,
      });
      if (status === 401 || status === 403) {
        throw new MarketplaceHttpError('지그재그 인증 또는 권한이 실패했습니다.', status, classifyHttpStatus(status));
      }
      if (status >= 400 || body?.errors?.length) {
        result.failedCount += 1;
        result.errors.push(redactSecrets(body?.errors?.[0]?.message || '지그재그 반품 목록 조회 실패'));
        break;
      }
      const list = body?.data?.requested_order_item_list;
      const items = list?.item_list || [];
      total = list?.total_count ?? items.length;
      for (const item of items) {
        const normalized = normalizeZigzagReturn(item);
        if (normalized) result.items.push(normalized);
      }
      if (items.length < limit) break;
      skip += limit;
    }
    return result;
  },
};
