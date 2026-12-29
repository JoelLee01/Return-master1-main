import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { decryptCredentials, decryptJson, encryptCredentials, encryptJson } from './CredentialManager';
import { EncryptedPayload, MarketplaceCredentials, MarketplaceId } from './types';

export const SESSION_COOKIE = 'marketplace_session';
export const CREDENTIAL_COOKIE = 'marketplace_credential_vault';
const SESSION_TTL_SEC = 12 * 60 * 60;

export type OperatorRole = 'marketplace' | 'viewer';

export interface OperatorSession {
  sub: 'operator';
  role: OperatorRole;
  csrf: string;
  exp: number;
}

function sessionSecret(): string {
  const secret = process.env.MARKETPLACE_SESSION_SECRET?.trim();
  if (!secret) throw new Error('MARKETPLACE_SESSION_SECRET 환경 변수가 설정되지 않았습니다.');
  return secret;
}

function sign(value: string): string {
  return createHmac('sha256', sessionSecret()).update(value).digest('base64url');
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createSessionToken(role: OperatorRole): { token: string; session: OperatorSession } {
  const session: OperatorSession = {
    sub: 'operator',
    role,
    csrf: randomBytes(24).toString('base64url'),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  return { token: `${payload}.${sign(payload)}`, session };
}

export function readSessionToken(token?: string | null): OperatorSession | null {
  if (!token || !token.includes('.')) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  try {
    if (!safeEqual(signature, sign(payload))) return null;
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as OperatorSession;
    if (session.sub !== 'operator' || !session.csrf || !session.exp) return null;
    if (session.exp * 1000 < Date.now()) return null;
    if (session.role !== 'marketplace' && session.role !== 'viewer') return null;
    return session;
  } catch {
    return null;
  }
}

export function passwordRole(password: string): OperatorRole | null {
  const operator = process.env.MARKETPLACE_OPERATOR_PASSWORD?.trim() || '';
  const viewer = process.env.MARKETPLACE_VIEWER_PASSWORD?.trim() || '';
  if (operator && safeEqual(password, operator)) return 'marketplace';
  if (viewer && safeEqual(password, viewer)) return 'viewer';
  return null;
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

export function clearAuthCookies(response: NextResponse, request: NextRequest) {
  const base = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: cookieSecure(request),
    path: '/',
    maxAge: 0,
  };
  response.cookies.set(SESSION_COOKIE, '', base);
  response.cookies.set(CREDENTIAL_COOKIE, '', base);
}

export function requireMarketplaceSession(
  request: NextRequest,
  options: { csrf?: boolean } = {}
): { session: OperatorSession } | { response: NextResponse } {
  const session = readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    return { response: NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 }) };
  }
  if (session.role !== 'marketplace') {
    return { response: NextResponse.json({ error: '이 작업을 수행할 권한이 없습니다.' }, { status: 403 }) };
  }
  if (options.csrf) {
    const csrf = request.headers.get('x-csrf-token') || '';
    if (!csrf || !safeEqual(csrf, session.csrf)) {
      return { response: NextResponse.json({ error: '요청 확인에 실패했습니다.' }, { status: 403 }) };
    }
  }
  return { session };
}

type CredentialVault = Partial<Record<MarketplaceId, EncryptedPayload>>;

export function readCredentialVault(request: NextRequest): CredentialVault {
  const raw = request.cookies.get(CREDENTIAL_COOKIE)?.value;
  if (!raw) return {};
  try {
    const wrapper = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as EncryptedPayload;
    return decryptJson<CredentialVault>(wrapper) || {};
  } catch {
    return {};
  }
}

export function writeCredentialVault(response: NextResponse, request: NextRequest, vault: CredentialVault) {
  const encrypted = encryptJson(vault);
  response.cookies.set(CREDENTIAL_COOKIE, Buffer.from(JSON.stringify(encrypted)).toString('base64url'), {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(request),
    path: '/',
    maxAge: SESSION_TTL_SEC,
  });
}

export function vaultCredentials(vault: CredentialVault, marketplace: MarketplaceId): MarketplaceCredentials | null {
  const encrypted = vault[marketplace];
  if (!encrypted) return null;
  return decryptCredentials(encrypted);
}
