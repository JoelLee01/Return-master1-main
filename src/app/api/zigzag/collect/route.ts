import { NextRequest, NextResponse } from 'next/server';
import { collectZigzagReturns } from '@/zigzag/collect';
import { zigzagEnvConfigured } from '@/zigzag/env';
import { requireCollectSession } from '@/zigzag/session';

export async function POST(request: NextRequest) {
  const auth = requireCollectSession(request, { csrf: true });
  if ('response' in auth) return auth.response;

  if (!zigzagEnvConfigured()) {
    return NextResponse.json({
      success: false,
      empty: false,
      error: '지그재그 인증정보가 .env.local에 없습니다.',
      items: [],
    }, { status: 400 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const lastSuccessSyncAt = typeof body?.lastSuccessSyncAt === 'string' ? body.lastSuccessSyncAt : null;
    const collected = await collectZigzagReturns({
      lastSuccessSyncAt,
      signal: request.signal,
    });
    const failed = collected.failedCount > 0 || collected.errors.length > 0;
    return NextResponse.json({
      success: !failed,
      empty: !failed && collected.items.length === 0,
      error: collected.errors[0] || undefined,
      items: collected.items,
      fetchedCount: collected.items.length,
      from: collected.from,
      to: collected.to,
      lookbackDays: collected.lookbackDays,
      finishedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '지그재그 수집에 실패했습니다.';
    return NextResponse.json({
      success: false,
      empty: false,
      error: message,
      items: [],
    }, { status: 500 });
  }
}
