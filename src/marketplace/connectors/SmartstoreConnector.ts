import bcrypt from 'bcryptjs';
import { fetchJsonWithRetry, MarketplaceHttpError, classifyHttpStatus, paceApiCall, redactSecrets } from '../http';
import { normalizeSmartstoreReturn } from '../DataNormalizer';
import {
  CollectResult,
  ConnectorTestResult,
  MarketplaceConnector,
  MarketplaceCredentials,
} from '../types';

const TOKEN_URL = 'https://api.commerce.naver.com/external/v1/oauth2/token';
const API_BASE = 'https://api.commerce.naver.com/external';

function createSignature(clientId: string, clientSecret: string, timestamp: number): string {
  const password = `${clientId}_${timestamp}`;
  try {
    const hashed = bcrypt.hashSync(password, clientSecret);
    return Buffer.from(hashed, 'utf-8').toString('base64');
  } catch {
    throw new MarketplaceHttpError(
      '스마트스토어 Application Secret 형식이 올바르지 않습니다. 커머스API센터에서 발급된 값을 입력하세요.',
      401,
      'auth_error'
    );
  }
}

async function issueToken(credentials: MarketplaceCredentials): Promise<string> {
  const clientId = credentials.clientId!.trim();
  const clientSecret = credentials.clientSecret!.trim();
  const timestamp = Date.now();
  const signature = createSignature(clientId, clientSecret, timestamp);
  const body = new URLSearchParams({
    client_id: clientId,
    timestamp: String(timestamp),
    grant_type: 'client_credentials',
    client_secret_sign: signature,
    type: 'SELF',
  });

  await paceApiCall('smartstore-token', 550);
  const { status, body: json } = await fetchJsonWithRetry(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (status === 401 || status === 403 || !json?.access_token) {
    throw new MarketplaceHttpError(
      redactSecrets(json?.message || '스마트스토어 인증에 실패했습니다.'),
      status,
      classifyHttpStatus(status === 200 ? 401 : status)
    );
  }
  return json.access_token as string;
}

async function authorizedGet(token: string, path: string) {
  await paceApiCall('smartstore-list', 550);
  return fetchJsonWithRetry(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function authorizedPost(token: string, path: string, payload: unknown) {
  await paceApiCall('smartstore-query', 550);
  return fetchJsonWithRetry(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

async function collectChangedIds(token: string, lookbackDays: number): Promise<string[]> {
  const ids = new Set<string>();
  const windows = Math.max(1, lookbackDays);
  // COLLECT_DONE은 반품에 적용되지 않는다. 철회·완료 상태를 다시 조회한다.
  const types = ['CLAIM_REQUESTED', 'CLAIM_REJECTED', 'CLAIM_COMPLETED'];

  for (let day = 0; day < windows; day++) {
    const from = isoHoursAgo((day + 1) * 24);
    const to = isoHoursAgo(day * 24);
    for (const lastChangedType of types) {
      let lastChangedFrom = from;
      let moreSequence: string | undefined;
      for (let page = 0; page < 20; page++) {
        const params = new URLSearchParams({
          lastChangedFrom,
          lastChangedTo: to,
          lastChangedType,
          limitCount: '300',
        });
        if (moreSequence) params.set('moreSequence', moreSequence);
        const { status, body } = await authorizedGet(
          token,
          `/v1/pay-order/seller/product-orders/last-changed-statuses?${params.toString()}`
        );
        if (status === 401 || status === 403) {
          throw new MarketplaceHttpError('스마트스토어 주문/클레임 조회 권한이 없습니다.', status, classifyHttpStatus(status));
        }
        if (status >= 400) {
          throw new MarketplaceHttpError(redactSecrets(body?.message || '스마트스토어 변경내역 조회 실패'), status, 'api_error');
        }
        const rows = body?.data?.lastChangeStatuses || body?.data || [];
        for (const row of rows) {
          if (row?.productOrderId) ids.add(String(row.productOrderId));
        }
        if (body?.data?.more?.moreFrom) {
          lastChangedFrom = body.data.more.moreFrom;
          moreSequence = body.data.more.moreSequence;
        } else {
          break;
        }
      }
    }
  }
  return [...ids];
}

export const SmartstoreConnector: MarketplaceConnector = {
  id: 'smartstore',

  async testConnection(credentials) {
    try {
      const token = await issueToken(credentials);
      const from = isoHoursAgo(2);
      const params = new URLSearchParams({
        lastChangedFrom: from,
        lastChangedType: 'CLAIM_REQUESTED',
        limitCount: '1',
      });
      const { status, body } = await authorizedGet(
        token,
        `/v1/pay-order/seller/product-orders/last-changed-statuses?${params.toString()}`
      );
      if (status === 401) {
        return { status: 'auth_error', message: '스마트스토어 인증에 실패했습니다.', permissionOk: false };
      }
      if (status === 403) {
        return { status: 'permission_denied', message: '주문/클레임 조회 권한이 없습니다.', permissionOk: false };
      }
      if (status >= 400) {
        return { status: 'api_error', message: redactSecrets(body?.message || '스마트스토어 API 응답 오류'), permissionOk: false };
      }
      return { status: 'connected', message: '스마트스토어 연결 및 클레임 조회 권한을 확인했습니다.', permissionOk: true };
    } catch (error) {
      if (error instanceof MarketplaceHttpError) {
        return { status: error.kind, message: error.message, permissionOk: false };
      }
      return { status: 'api_error', message: error instanceof Error ? error.message : '연결 테스트 실패', permissionOk: false };
    }
  },

  async collectReturns(credentials, lookbackDays) {
    const result: CollectResult = { items: [], failedCount: 0, errors: [] };
    const token = await issueToken(credentials);
    const ids = await collectChangedIds(token, lookbackDays);
    for (let i = 0; i < ids.length; i += 300) {
      const chunk = ids.slice(i, i + 300);
      const { status, body } = await authorizedPost(token, '/v1/pay-order/seller/product-orders/query', {
        productOrderIds: chunk,
      });
      if (status >= 400) {
        result.failedCount += chunk.length;
        result.errors.push(redactSecrets(body?.message || '스마트스토어 상세 조회 실패'));
        continue;
      }
      const details = body?.data || [];
      for (const detail of details) {
        const normalized = normalizeSmartstoreReturn(detail);
        if (normalized) result.items.push(normalized);
      }
    }
    return result;
  },
};
