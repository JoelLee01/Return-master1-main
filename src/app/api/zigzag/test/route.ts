import { NextRequest, NextResponse } from 'next/server';
import { testZigzagConnection } from '@/zigzag/collect';
import { zigzagEnvConfigured } from '@/zigzag/env';
import { requireCollectSession } from '@/zigzag/session';

export async function POST(request: NextRequest) {
  const auth = requireCollectSession(request, { csrf: true });
  if ('response' in auth) return auth.response;

  if (!zigzagEnvConfigured()) {
    return NextResponse.json({
      status: 'api_error',
      message: '지그재그 인증정보가 .env.local에 없습니다.',
    }, { status: 400 });
  }

  const result = await testZigzagConnection();
  return NextResponse.json(result, { status: result.status === 'connected' ? 200 : 400 });
}
