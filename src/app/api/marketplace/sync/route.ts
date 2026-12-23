import { NextRequest, NextResponse } from 'next/server';
import { readCredentialVault, requireMarketplaceSession } from '@/marketplace/operatorSession';
import {
  marketplaceOptions,
  rejectUnsafeMarketplaceRequest,
  withMarketplaceCors,
} from '@/marketplace/requestGuard';
import { collectMarketplaceReturns } from '@/marketplace/SyncManager';
import { toHistoryRecords } from '@/marketplace/SyncHistoryManager';
import { MarketplaceId } from '@/marketplace/types';

export async function OPTIONS(request: NextRequest) {
  return marketplaceOptions(request);
}

export async function POST(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;
  const auth = requireMarketplaceSession(request, { csrf: true });
  if ('response' in auth) return withMarketplaceCors(request, auth.response);

  try {
    const body = await request.json();
    const marketplaces = Array.isArray(body?.marketplaces) ? (body.marketplaces as MarketplaceId[]) : undefined;
    const lookbackDays = Number(body?.lookbackDays) > 0 ? Number(body.lookbackDays) : 7;
    const credentials = readCredentialVault(request);

    const run = await collectMarketplaceReturns({ marketplaces, credentials, lookbackDays });
    return withMarketplaceCors(request, NextResponse.json({
      ...run,
      history: toHistoryRecords(run),
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : '반품 수집에 실패했습니다.';
    const status = message.includes('진행 중') ? 409 : 500;
    return withMarketplaceCors(request, NextResponse.json({ error: message }, { status }));
  }
}
