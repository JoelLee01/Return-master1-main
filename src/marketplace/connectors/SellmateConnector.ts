import { fetchJsonWithRetry, MarketplaceHttpError, classifyHttpStatus, redactSecrets } from '../http';
import { normalizeSellmateProduct } from '../DataNormalizer';
import {
  ConnectorTestResult,
  MarketplaceConnector,
  MarketplaceCredentials,
  ProductSyncResult,
} from '../types';

/**
 * 셀메이트 공식 API는 신청 후 업체별로 문서와 엔드포인트가 제공됩니다.
 * 공개된 고정 상품조회 URL은 확인되지 않아, 발급 문서의 상품 조회 URL을 설정해야 실제 동기화가 됩니다.
 */
function resolveProductUrl(credentials: MarketplaceCredentials): string | null {
  const configured = credentials.productListUrl?.trim() || process.env.SELLMATE_PRODUCT_LIST_URL?.trim();
  return configured || null;
}

async function sellmateGet(credentials: MarketplaceCredentials, url: string) {
  return fetchJsonWithRetry(url, {
    headers: {
      Authorization: `Bearer ${credentials.apiKey!.trim()}`,
      'X-API-KEY': credentials.apiKey!.trim(),
      Accept: 'application/json',
    },
  });
}

function extractRows(body: any): any[] {
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.data)) return body.data;
  if (Array.isArray(body?.products)) return body.products;
  if (Array.isArray(body?.items)) return body.items;
  if (Array.isArray(body?.list)) return body.list;
  return [];
}

export const SellmateConnector: MarketplaceConnector = {
  id: 'sellmate',

  async testConnection(credentials) {
    const url = resolveProductUrl(credentials);
    if (!url) {
      return {
        status: 'api_error',
        message: '셀메이트 공식 상품조회 URL이 공개되어 있지 않습니다. API 신청 후 발급 문서의 상품 조회 URL을 입력하거나, 기존 상품 엑셀 업로드를 사용하세요.',
        permissionOk: false,
      };
    }
    try {
      const { status, body } = await sellmateGet(credentials, url);
      if (status === 401) {
        return { status: 'auth_error', message: '셀메이트 인증에 실패했습니다.', permissionOk: false };
      }
      if (status === 403) {
        return { status: 'permission_denied', message: '셀메이트 상품 조회 권한이 없습니다.', permissionOk: false };
      }
      if (status >= 400) {
        return { status: 'api_error', message: redactSecrets(body?.message || '셀메이트 API 응답 오류'), permissionOk: false };
      }
      return { status: 'connected', message: '셀메이트 연결 및 상품 조회 권한을 확인했습니다.', permissionOk: true };
    } catch (error) {
      if (error instanceof MarketplaceHttpError) {
        return { status: error.kind, message: error.message, permissionOk: false };
      }
      return { status: 'api_error', message: error instanceof Error ? error.message : '연결 테스트 실패', permissionOk: false };
    }
  },

  async syncProducts(credentials) {
    const result: ProductSyncResult = { items: [], failedCount: 0, errors: [] };
    const url = resolveProductUrl(credentials);
    if (!url) {
      result.failedCount = 1;
      result.errors.push('셀메이트 상품 조회 URL이 없어 엑셀 업로드를 유지합니다.');
      return result;
    }
    const { status, body } = await sellmateGet(credentials, url);
    if (status === 401 || status === 403) {
      throw new MarketplaceHttpError('셀메이트 인증 또는 권한이 실패했습니다.', status, classifyHttpStatus(status));
    }
    if (status >= 400) {
      result.failedCount = 1;
      result.errors.push(redactSecrets(body?.message || '셀메이트 상품 조회 실패'));
      return result;
    }
    for (const row of extractRows(body)) {
      const normalized = normalizeSellmateProduct(row);
      if (normalized) result.items.push(normalized);
      else result.failedCount += 1;
    }
    return result;
  },
};
