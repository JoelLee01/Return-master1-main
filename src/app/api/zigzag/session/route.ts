import { NextRequest, NextResponse } from 'next/server';
import {
  applySessionCookie,
  clearSessionCookie,
  createSessionToken,
  passwordMatches,
  readSessionToken,
  SESSION_COOKIE,
} from '@/zigzag/session';

export async function GET(request: NextRequest) {
  const session = readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    return NextResponse.json({ authenticated: false });
  }
  return NextResponse.json({
    authenticated: true,
    role: session.role,
    csrf: session.csrf,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!process.env.ZIGZAG_COLLECT_PASSWORD?.trim()) {
      return NextResponse.json({
        error: '서버에 관리자 비밀번호가 없습니다. Preview 또는 .env.local에 ZIGZAG_COLLECT_PASSWORD를 설정하세요.',
      }, { status: 503 });
    }
    if (!passwordMatches(password)) {
      return NextResponse.json({ error: '비밀번호가 올바르지 않습니다.' }, { status: 401 });
    }
    const { token, session } = createSessionToken();
    const response = NextResponse.json({
      authenticated: true,
      role: session.role,
      csrf: session.csrf,
    });
    applySessionCookie(response, request, token);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : '로그인에 실패했습니다.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const response = NextResponse.json({ authenticated: false });
  clearSessionCookie(response, request);
  return response;
}
