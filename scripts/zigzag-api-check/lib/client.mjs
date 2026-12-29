import { buildAuthorizationHeader } from './auth.mjs';
import { classifyFailure } from './classify.mjs';
import { sanitizeErrorText } from './redact.mjs';
import { assertQueryOnly } from './queries.mjs';

const TIMEOUT_MS = 25000;

export async function postGraphql({
  apiUrl,
  accessKey,
  secretKey,
  signingMode,
  query,
  variables = {},
  authorize = true,
}) {
  assertQueryOnly(query);
  const body = JSON.stringify({ query, variables });
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (authorize) {
    if (!accessKey || !secretKey) {
      throw new Error('Missing Zigzag credentials.');
    }
    const { authorization } = buildAuthorizationHeader({
      accessKey,
      secretKey,
      query,
      apiUrl,
      signingMode,
    });
    headers.Authorization = authorization;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
  } catch (error) {
    const networkCode = error?.cause?.code || error?.code || (error?.name === 'AbortError' ? 'ETIMEDOUT' : 'NETWORK');
    return {
      ok: false,
      httpStatus: 0,
      data: null,
      graphqlErrors: [],
      classification: classifyFailure({ networkCode, bodyText: error?.message }),
    };
  } finally {
    clearTimeout(timer);
  }

  const httpStatus = response.status;
  const rawText = await response.text();
  let json = null;
  try {
    json = rawText ? JSON.parse(rawText) : null;
  } catch {
    json = null;
  }

  const graphqlErrors = Array.isArray(json?.errors) ? json.errors : [];
  const data = json?.data ?? null;
  const ok = httpStatus >= 200 && httpStatus < 300 && graphqlErrors.length === 0 && data != null;

  if (ok) {
    return { ok: true, httpStatus, data, graphqlErrors: [], classification: null };
  }

  const bodyText = graphqlErrors.length
    ? graphqlErrors.map((e) => e.message).join('; ')
    : rawText.slice(0, 400);

  return {
    ok: false,
    httpStatus,
    data,
    graphqlErrors,
    classification: classifyFailure({
      httpStatus,
      graphqlErrors,
      bodyText: sanitizeErrorText(bodyText),
    }),
  };
}
