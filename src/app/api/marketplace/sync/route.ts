import { NextRequest, NextResponse } from 'next/server';
import { collectMarketplaceReturns } from '@/marketplace/SyncManager';
import { toHistoryRecords } from '@/marketplace/SyncHistoryManager';
import { EncryptedPayload, MarketplaceId } from '@/marketplace/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const credentials = (body?.credentials || {}) as Partial<Record<MarketplaceId, EncryptedPayload>>;
    const marketplaces = Array.isArray(body?.marketplaces) ? (body.marketplaces as MarketplaceId[]) : undefined;
    const lookbackDays = Number(body?.lookbackDays) > 0 ? Number(body.lookbackDays) : 7;

    const run = await collectMarketplaceReturns({ marketplaces, credentials, lookbackDays });
    return NextResponse.json({
      ...run,
      history: toHistoryRecords(run),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '반품 수집에 실패했습니다.';
    const status = message.includes('진행 중') ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
