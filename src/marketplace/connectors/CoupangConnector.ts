import { createHmac } from 'crypto';
import { fetchJsonWithRetry, MarketplaceHttpError, classifyHttpStatus, paceApiCall, redactSecrets } from '../http';
import { normalizeCoupangReturn } from '../DataNormalizer';
import {
  CollectResult,
  ConnectorTestResult,
  MarketplaceConnector,
  MarketplaceCredentials,
} from '../types';

const HOST = 'https://api-gateway.coupang.com';
const RETURN_STATUSES = ['RU', 'UC', 'CC', 'PR'] as const;

export function buildCoupangReturnQuery(options: {
  createdAtFrom: string;
  createdAtTo: string;
  status: string;
  nextToken?: string;
}): string {
  const params = new URLSearchParams({
    createdAtFrom: options.createdAtFrom,
    createdAtTo: options.createdAtTo,
    status: options.status,
    maxPerPage: '50',
  });
  if (options.nextToken) params.set('nextToken', options.nextToken);
  return params.toString();
}

function signedDate(date = new Date()): string {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${yy}${mm}${dd}T${hh}${mi}${ss}Z`;
}

function authorization(method: string, path: string, query: string, accessKey: string, secretKey: string): string {
  const datetime = signedDate();
  const message = `${datetime}${method}${path}${query}`;
  const signature = createHmac('sha256', secretKey).update(message).digest('hex');
  return `CEA algorithm=HmacSHA256, access-key=${accessKey}, signed-date=${datetime}, signature=${signature}`;
}

function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function coupangGet(credentials: MarketplaceCredentials, path: string, query: string) {
  const url = `${HOST}${path}${query ? `?${query}` : ''}`;
  await paceApiCall('coupang', 250);
  return fetchJsonWithRetry(url, {
    headers: {
      Authorization: authorization('GET', path, query, credentials.accessKey!.trim(), credentials.secretKey!.trim()),
      'X-Requested-By': credentials.vendorId!.trim(),
      'X-MARKET': 'KR',
      'Content-Type': 'application/json;charset=UTF-8',
    },
  });
}

export const CoupangConnector: MarketplaceConnector = {
  id: 'coupang',

  async testConnection(credentials) {
    try {
      const vendorId = credentials.vendorId!.trim();
      const path = `/v2/providers/openapi/apis/api/v6/vendors/${vendorId}/returnRequests`;
      const today = formatDay(new Date());
      const query = buildCoupangReturnQuery({ createdAtFrom: today, createdAtTo: today, status: 'UC' });
      const { status, body } = await coupangGet(credentials, path, query);
      if (status === 401) {
        return { status: 'auth_error', message: '쿠팡 인증에 실패했습니다.', permissionOk: false };
      }
      if (status === 403) {
        return { status: 'permission_denied', message: '쿠팡 반품 조회 권한이 없습니다.', permissionOk: false };
      }
      if (status >= 400) {
        return { status: 'api_error', message: redactSecrets(body?.message || '쿠팡 API 응답 오류'), permissionOk: false };
      }
      return { status: 'connected', message: '쿠팡 연결 및 반품 조회 권한을 확인했습니다.', permissionOk: true };
    } catch (error) {
      if (error instanceof MarketplaceHttpError) {
        return { status: error.kind, message: error.message, permissionOk: false };
      }
      return { status: 'api_error', message: error instanceof Error ? error.message : '연결 테스트 실패', permissionOk: false };
    }
  },

  async collectReturns(credentials, lookbackDays) {
    const result: CollectResult = { items: [], failedCount: 0, errors: [] };
    const vendorId = credentials.vendorId!.trim();
    const path = `/v2/providers/openapi/apis/api/v6/vendors/${vendorId}/returnRequests`;
    const days = Math.min(Math.max(lookbackDays, 1), 31);

    for (let offset = 0; offset < days; offset += 7) {
      const to = new Date();
      to.setUTCDate(to.getUTCDate() - offset);
      const from = new Date(to);
      from.setUTCDate(from.getUTCDate() - Math.min(6, days - offset - 1));
      for (const returnStatus of RETURN_STATUSES) {
        let nextToken = '';
        for (let page = 0; page < 30; page++) {
          const query = buildCoupangReturnQuery({
            createdAtFrom: formatDay(from),
            createdAtTo: formatDay(to),
            status: returnStatus,
            nextToken,
          });
          const { status, body } = await coupangGet(credentials, path, query);
          if (status === 401 || status === 403) {
            throw new MarketplaceHttpError('쿠팡 반품 조회 권한 또는 인증이 실패했습니다.', status, classifyHttpStatus(status));
          }
          if (status >= 400) {
            result.failedCount += 1;
            result.errors.push(redactSecrets(body?.message || '쿠팡 반품 목록 조회 실패'));
            break;
          }
          const rows = Array.isArray(body?.data) ? body.data : [];
          for (const receipt of rows) {
            const items = Array.isArray(receipt.returnItems) ? receipt.returnItems : [{}];
            for (const item of items) {
              const normalized = normalizeCoupangReturn(receipt, item);
              if (normalized) result.items.push(normalized);
            }
          }
          nextToken = body?.nextToken || '';
          if (!nextToken) break;
        }
      }
    }
    return result;
  },
};
