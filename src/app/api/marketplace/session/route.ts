import { NextRequest, NextResponse } from 'next/server';
import {
  applySessionCookie,
  clearAuthCookies,
  createSessionToken,
  passwordRole,
  readSessionToken,
  SESSION_COOKIE,
} from '@/marketplace/operatorSession';
import {
  marketplaceOptions,
  rejectUnsafeMarketplaceRead,
  rejectUnsafeMarketplaceRequest,
  withMarketplaceCors,
} from '@/marketplace/requestGuard';

export async function OPTIONS(request: NextRequest) {
  return marketplaceOptions(request);
}

export async function GET(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRead(request);
  if (blocked) return blocked;

  const session = readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    return withMarketplaceCors(request, NextResponse.json({ authenticated: false }, { status: 401 }));
  }
  return withMarketplaceCors(request, NextResponse.json({
    authenticated: true,
    role: session.role,
    csrf: session.csrf,
  }));
}

export async function POST(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;

  try {
    const body = await request.json();
    const password = typeof body?.password === 'string' ? body.password : '';
    const role = passwordRole(password);
    if (!role) {
      return withMarketplaceCors(request, NextResponse.json({ error: '로그인에 실패했습니다.' }, { status: 401 }));
    }
    const { token, session } = createSessionToken(role);
    const response = NextResponse.json({
      authenticated: true,
      role: session.role,
      csrf: session.csrf,
    });
    applySessionCookie(response, request, token);
    return withMarketplaceCors(request, response);
  } catch (error) {
    const message = error instanceof Error ? error.message : '로그인에 실패했습니다.';
    return withMarketplaceCors(request, NextResponse.json({ error: message }, { status: 500 }));
  }
}

export async function DELETE(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;

  const response = NextResponse.json({ authenticated: false });
  clearAuthCookies(response, request);
  return withMarketplaceCors(request, response);
}
