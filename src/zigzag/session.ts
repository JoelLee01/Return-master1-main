import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

export const SESSION_COOKIE = 'zigzag_collect_session';
const SESSION_TTL_SEC = 12 * 60 * 60;

export interface CollectSession {
  sub: 'operator';
  role: 'admin';
  csrf: string;
  exp: number;
}

function sessionSecret(): string {
  const secret = process.env.ZIGZAG_SESSION_SECRET?.trim();
  if (!secret) throw new Error('ZIGZAG_SESSION_SECRET 환경 변수가 설정되지 않았습니다.');
  return secret;
}

function sign(value: string): string {
  return createHmac('sha256', sessionSecret()).update(value).digest('base64url');
}

function safeEqual(left: string, right: string): boolean {
  const a = createHmac('sha256', 'zigzag-collect-compare').update(left).digest();
  const b = createHmac('sha256', 'zigzag-collect-compare').update(right).digest();
  return timingSafeEqual(a, b);
}

export function createSessionToken(): { token: string; session: CollectSession } {
  const session: CollectSession = {
    sub: 'operator',
    role: 'admin',
    csrf: randomBytes(24).toString('base64url'),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  return { token: `${payload}.${sign(payload)}`, session };
}

export function readSessionToken(token?: string | null): CollectSession | null {
  if (!token || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  try {
    if (!safeEqual(signature, sign(payload))) return null;
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as CollectSession;
    if (session.sub !== 'operator' || session.role !== 'admin' || !session.csrf || !session.exp) return null;
    if (session.exp * 1000 < Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

export function passwordMatches(password: string): boolean {
  const expected = process.env.ZIGZAG_COLLECT_PASSWORD?.trim() || '';
  if (!expected || !password) return false;
  return safeEqual(password, expected);
}

function cookieSecure(request: NextRequest): boolean {
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  return forwarded === 'https' || request.nextUrl.protocol === 'https:';
}

export function applySessionCookie(response: NextResponse, request: NextRequest, token: string) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(request),
    path: '/',
    maxAge: SESSION_TTL_SEC,
  });
}

export function clearSessionCookie(response: NextResponse, request: NextRequest) {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(request),
    path: '/',
    maxAge: 0,
  });
}

export function requireCollectSession(
  request: NextRequest,
  options: { csrf?: boolean } = {}
): { session: CollectSession } | { response: NextResponse } {
  const session = readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    return { response: NextResponse.json({ error: '관리자 로그인이 필요합니다.' }, { status: 401 }) };
  }
  if (options.csrf) {
    const csrf = request.headers.get('x-csrf-token') || '';
    if (!csrf || !safeEqual(csrf, session.csrf)) {
      return { response: NextResponse.json({ error: '요청 확인에 실패했습니다.' }, { status: 403 }) };
    }
  }
  return { session };
}
