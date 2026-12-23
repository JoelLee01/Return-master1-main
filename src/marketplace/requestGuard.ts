import { NextRequest, NextResponse } from 'next/server';

const REQUEST_HEADER = 'x-returnmaster-request';
const PRODUCTION_ORIGIN = 'https://return-master1-main.vercel.app';

function addOrigin(target: Set<string>, value?: string | null) {
  const origin = value?.trim().replace(/\/$/, '');
  if (origin) target.add(origin);
}

export function allowedMarketplaceOrigins(): string[] {
  const origins = new Set<string>();
  addOrigin(origins, PRODUCTION_ORIGIN);

  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === 'preview') {
    if (process.env.VERCEL_URL) addOrigin(origins, `https://${process.env.VERCEL_URL}`);
    if (process.env.VERCEL_BRANCH_URL) addOrigin(origins, `https://${process.env.VERCEL_BRANCH_URL}`);
  }

  // Vercel 밖에서는 production 빌드여도 로컬 확인용 출처를 허용한다.
  if (!vercelEnv || vercelEnv === 'development') {
    addOrigin(origins, 'http://localhost:3002');
    addOrigin(origins, 'http://127.0.0.1:3002');
  }

  for (const extra of (process.env.MARKETPLACE_ALLOWED_ORIGINS || '').split(',')) {
    addOrigin(origins, extra);
  }

  return [...origins];
}

export function resolveAllowedOrigin(request: NextRequest): string | null {
  const origin = request.headers.get('origin')?.trim().replace(/\/$/, '') || '';
  if (!origin) return null;
  return allowedMarketplaceOrigins().includes(origin) ? origin : null;
}

function corsHeaders(origin: string): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Returnmaster-Request, X-CSRF-Token',
    Vary: 'Origin',
  };
}

export function marketplaceOptions(request: NextRequest): NextResponse {
  const origin = resolveAllowedOrigin(request);
  if (!origin) {
    return NextResponse.json({ error: '허용되지 않은 요청 출처입니다.' }, { status: 403 });
  }
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

export function rejectUnsafeMarketplaceRead(request: NextRequest): NextResponse | null {
  const origin = resolveAllowedOrigin(request);
  if (!origin) {
    return NextResponse.json({ error: '허용되지 않은 요청 출처입니다.' }, { status: 403 });
  }
  if (request.headers.get(REQUEST_HEADER) !== '1') {
    return NextResponse.json({ error: '요청 확인 값이 없습니다.' }, { status: 403 });
  }
  return null;
}

export function rejectUnsafeMarketplaceRequest(request: NextRequest): NextResponse | null {
  const origin = resolveAllowedOrigin(request);
  if (!origin) {
    return NextResponse.json({ error: '허용되지 않은 요청 출처입니다.' }, { status: 403 });
  }
  if (request.headers.get(REQUEST_HEADER) !== '1') {
    return NextResponse.json({ error: '요청 확인 값이 없습니다.' }, { status: 403 });
  }
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return NextResponse.json({ error: 'JSON 요청만 허용됩니다.' }, { status: 415 });
  }
  return null;
}

export function withMarketplaceCors(request: NextRequest, response: NextResponse): NextResponse {
  const origin = resolveAllowedOrigin(request);
  if (!origin) return response;
  const headers = corsHeaders(origin);
  Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
  return response;
}
