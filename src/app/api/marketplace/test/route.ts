import { NextRequest, NextResponse } from 'next/server';
import { getConnector } from '@/marketplace/connectors';
import { readCredentialVault, requireMarketplaceSession, vaultCredentials } from '@/marketplace/operatorSession';
import {
  marketplaceOptions,
  rejectUnsafeMarketplaceRequest,
  withMarketplaceCors,
} from '@/marketplace/requestGuard';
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
    const marketplace = body?.marketplace as MarketplaceId;
    if (!marketplace) {
      return withMarketplaceCors(request, NextResponse.json({ error: '판매처가 필요합니다.' }, { status: 400 }));
    }

    const credentials = vaultCredentials(readCredentialVault(request), marketplace);
    if (!credentials && marketplace !== 'zigzag') {
      return withMarketplaceCors(
        request,
        NextResponse.json({ error: '저장된 인증정보가 없습니다.' }, { status: 400 })
      );
    }

    const result = await getConnector(marketplace).testConnection(credentials || {});
    return withMarketplaceCors(request, NextResponse.json({
      marketplace,
      status: result.status,
      message: result.message,
      permissionOk: result.permissionOk,
      testedAt: new Date().toISOString(),
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : '연결 테스트에 실패했습니다.';
    return withMarketplaceCors(
      request,
      NextResponse.json({ error: message, status: 'api_error' }, { status: 500 })
    );
  }
}
