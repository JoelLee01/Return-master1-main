import { NextRequest, NextResponse } from 'next/server';
import { requireMarketplaceSession } from '@/marketplace/operatorSession';
import {
  marketplaceOptions,
  rejectUnsafeMarketplaceRequest,
  withMarketplaceCors,
} from '@/marketplace/requestGuard';
import { collectZigzagReturns } from '@/marketplace/zigzag/collect';
import { zigzagEnvConfigured } from '@/marketplace/zigzag/env';

export async function OPTIONS(request: NextRequest) {
  return marketplaceOptions(request);
}

export async function POST(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;
  const auth = requireMarketplaceSession(request, { csrf: true });
  if ('response' in auth) return withMarketplaceCors(request, auth.response);

  if (!zigzagEnvConfigured()) {
    return withMarketplaceCors(request, NextResponse.json({
      success: false,
      error: '지그재그 인증정보가 .env.local에 없습니다.',
      empty: false,
      items: [],
    }, { status: 400 }));
  }

  try {
    const body = await request.json().catch(() => ({}));
    const lastSuccessSyncAt = typeof body?.lastSuccessSyncAt === 'string' ? body.lastSuccessSyncAt : null;
    const collected = await collectZigzagReturns({
      lastSuccessSyncAt,
      signal: request.signal,
    });
    const failed = collected.failedCount > 0 || collected.errors.length > 0;
    return withMarketplaceCors(request, NextResponse.json({
      success: !failed,
      empty: !failed && collected.items.length === 0,
      error: collected.errors[0] || undefined,
      items: collected.items,
      fetchedCount: collected.items.length,
      from: collected.from,
      to: collected.to,
      lookbackDays: collected.lookbackDays,
      finishedAt: new Date().toISOString(),
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : '지그재그 수집에 실패했습니다.';
    return withMarketplaceCors(request, NextResponse.json({
      success: false,
      empty: false,
      error: message,
      items: [],
    }, { status: 500 }));
  }
}
