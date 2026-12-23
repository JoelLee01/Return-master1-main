export class MarketplaceHttpError extends Error {
  statusCode: number;
  kind: 'auth_error' | 'permission_denied' | 'api_error';

  constructor(message: string, statusCode: number, kind: MarketplaceHttpError['kind']) {
    super(message);
    this.statusCode = statusCode;
    this.kind = kind;
  }
}

export function classifyHttpStatus(status: number): MarketplaceHttpError['kind'] {
  if (status === 401) return 'auth_error';
  if (status === 403) return 'permission_denied';
  return 'api_error';
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 20000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new MarketplaceHttpError('API 요청 시간이 초과되었습니다.', 408, 'api_error');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonWithRetry(
  url: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; retries?: number } = {}
): Promise<{ status: number; body: any; headers: Headers }> {
  const retries = options.retries ?? 2;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetchWithTimeout(url, init, options.timeoutMs ?? 20000);
      const text = await response.text();
      let body: any = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = { raw: text.slice(0, 300) };
      }

      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const waitMs = response.status === 429
          ? Math.max(1100, Number.isFinite(retryAfter) ? retryAfter * 1000 : 0)
          : 400 * (attempt + 1);
        await sleep(waitMs);
        continue;
      }

      return { status: response.status, body, headers: response.headers };
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(400 * (attempt + 1));
        continue;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('API 요청에 실패했습니다.');
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const lastCallAt = new Map<string, number>();

export async function paceApiCall(bucket: string, minIntervalMs: number) {
  const now = Date.now();
  const previous = lastCallAt.get(bucket) || 0;
  const waitMs = previous + minIntervalMs - now;
  if (waitMs > 0) await sleep(waitMs);
  lastCallAt.set(bucket, Date.now());
}

export function redactSecrets(value: string): string {
  return value
    .replace(/(secret|password|token|authorization|api[_-]?key)[=:]\s*[^&\s"]+/gi, '$1=***')
    .slice(0, 500);
}
