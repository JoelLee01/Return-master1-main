import { buildZigzagAuthorization } from './auth';
import { readZigzagEnv } from './env';
import { ZigzagApiError } from './types';

const MUTATION_RE = /\bmutation\b/i;

export function assertZigzagQueryOnly(query: string) {
  if (MUTATION_RE.test(query)) {
    throw new Error('지그재그 Mutation은 호출하지 않습니다.');
  }
}

function redact(value: string): string {
  return value
    .replace(/(secret|password|token|authorization|api[_-]?key)[=:]\s*[^&\s"]+/gi, '$1=***')
    .slice(0, 200);
}

export async function zigzagGraphql<T = unknown>(options: {
  query: string;
  variables?: Record<string, unknown>;
  signal?: AbortSignal;
}): Promise<T> {
  assertZigzagQueryOnly(options.query);
  const { accessKey, secretKey, apiUrl } = readZigzagEnv();
  const authorization = buildZigzagAuthorization(accessKey, secretKey, options.query);
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: authorization,
    },
    body: JSON.stringify({ query: options.query, variables: options.variables || {} }),
    signal: options.signal,
  });

  const text = await response.text();
  let json: { data?: T; errors?: Array<{ message?: string; extensions?: { code?: string } }> } | null = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (response.status === 401 || response.status === 403) {
    throw new ZigzagApiError('지그재그 인증 또는 권한이 실패했습니다.', response.status, 'auth_error');
  }
  if (response.status >= 400) {
    throw new ZigzagApiError(redact(text || '지그재그 API 오류'), response.status, 'api_error');
  }

  const errors = Array.isArray(json?.errors) ? json.errors : [];
  if (errors.length) {
    const message = redact(String(errors[0]?.message || errors[0]?.extensions?.code || 'authenticated_failed'));
    const kind = /authenticated_failed|auth/i.test(message) ? 'auth_error' : 'api_error';
    throw new ZigzagApiError(`지그재그 조회 실패: ${message}`, 200, kind);
  }
  if (!json?.data) {
    throw new ZigzagApiError('지그재그 응답이 비어 있습니다.', 200, 'api_error');
  }
  return json.data;
}
