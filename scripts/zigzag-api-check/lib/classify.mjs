import { sanitizeErrorText } from './redact.mjs';

const CATEGORIES = [
  '인증키 오류',
  '서명 생성 오류',
  'IP 접근 제한',
  '권한 부족',
  'API 주소 또는 환경 오류',
  'GraphQL Query 오류',
  'Enum 값 오류',
  '데이터 없음',
  'API 서버 오류',
  '네트워크 오류',
  '기타',
];

export { CATEGORIES };

export function classifyFailure({ httpStatus, graphqlErrors, networkCode, bodyText }) {
  const joined = [
    ...(Array.isArray(graphqlErrors) ? graphqlErrors.map((e) => e?.message || '') : []),
    bodyText || '',
    networkCode || '',
  ].join(' ').toLowerCase();
  const safe = sanitizeErrorText(joined);

  if (networkCode === 'ENOTFOUND' || networkCode === 'EAI_AGAIN') {
    return { category: 'API 주소 또는 환경 오류', detail: sanitizeErrorText(networkCode) };
  }
  if (networkCode === 'ECONNREFUSED' || networkCode === 'ETIMEDOUT' || networkCode === 'UND_ERR_CONNECT_TIMEOUT') {
    return { category: '네트워크 오류', detail: sanitizeErrorText(networkCode) };
  }

  if (/whitelist|allowlist|허용된?\s*ip|ip\s*(not\s*)?(allowed|denied|restrict)|forbidden ip|access denied.*ip/.test(joined)) {
    return { category: 'IP 접근 제한', detail: safe };
  }

  if (httpStatus === 404 || httpStatus === 502 || /unknown host|no such host|not found/.test(joined)) {
    return { category: 'API 주소 또는 환경 오류', detail: `HTTP ${httpStatus || '-'} ${safe}`.trim() };
  }

  if (/invalid enum|unknown enum|enum value/.test(joined)) {
    return { category: 'Enum 값 오류', detail: safe };
  }

  if (/cannot query field|unknown field|syntax error|graphql error|validation error/.test(joined)) {
    return { category: 'GraphQL Query 오류', detail: safe };
  }

  if (/permission|scope|unauthorized.*order|get[_-]?order|권한/.test(joined) && /auth|forbidden|401|403/.test(String(httpStatus) + joined)) {
    return { category: '권한 부족', detail: safe };
  }
  if (/permission denied|insufficient (scope|permission)|not allowed to|권한 없/.test(joined)) {
    return { category: '권한 부족', detail: safe };
  }

  if (/signature|hmac|signed-date|signing/.test(joined)) {
    return { category: '서명 생성 오류', detail: safe };
  }

  if (httpStatus === 401 || /invalid (access )?key|access key|인증/.test(joined)) {
    return { category: '인증키 오류', detail: safe };
  }
  if (httpStatus === 403) {
    return { category: '권한 부족', detail: safe };
  }

  if (httpStatus >= 500) {
    return { category: 'API 서버 오류', detail: `HTTP ${httpStatus}` };
  }

  return { category: '기타', detail: `HTTP ${httpStatus || '-'} ${safe}`.trim() };
}
