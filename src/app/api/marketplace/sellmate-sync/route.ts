import { NextRequest, NextResponse } from 'next/server';
import { readCredentialVault, requireMarketplaceSession } from '@/marketplace/operatorSession';
import {
  marketplaceOptions,
  rejectUnsafeMarketplaceRequest,
  withMarketplaceCors,
} from '@/marketplace/requestGuard';
import { syncSellmateProducts } from '@/marketplace/SyncManager';
import { toHistoryRecords } from '@/marketplace/SyncHistoryManager';

export async function OPTIONS(request: NextRequest) {
  return marketplaceOptions(request);
}

export async function POST(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;
  const auth = requireMarketplaceSession(request, { csrf: true });
  if ('response' in auth) return withMarketplaceCors(request, auth.response);

  try {
    const vault = readCredentialVault(request);
    const run = await syncSellmateProducts(vault.sellmate);
    return withMarketplaceCors(request, NextResponse.json({
      ...run,
      history: toHistoryRecords(run),
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : '셀메이트 상품 동기화에 실패했습니다.';
    const status = message.includes('진행 중') ? 409 : 500;
    return withMarketplaceCors(request, NextResponse.json({ error: message }, { status }));
  }
}
