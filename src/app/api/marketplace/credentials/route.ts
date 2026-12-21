import { NextRequest, NextResponse } from 'next/server';
import {
  encryptCredentials,
  maskCredentials,
  validateCredentials,
} from '@/marketplace/CredentialManager';
import {
  marketplaceOptions,
  rejectUnsafeMarketplaceRequest,
  withMarketplaceCors,
} from '@/marketplace/requestGuard';
import { MarketplaceCredentials, MarketplaceId } from '@/marketplace/types';

const MARKETPLACES: MarketplaceId[] = ['sellmate', 'smartstore', 'coupang', 'zigzag'];

export async function OPTIONS(request: NextRequest) {
  return marketplaceOptions(request);
}

export async function POST(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;

  try {
    const body = await request.json();
    const marketplace = body?.marketplace as MarketplaceId;
    const credentials = (body?.credentials || {}) as MarketplaceCredentials;

    if (!MARKETPLACES.includes(marketplace)) {
      return withMarketplaceCors(request, NextResponse.json({ error: '지원하지 않는 판매처입니다.' }, { status: 400 }));
    }

    const validationError = validateCredentials(marketplace, credentials);
    if (validationError) {
      return withMarketplaceCors(request, NextResponse.json({ error: validationError }, { status: 400 }));
    }

    const encrypted = encryptCredentials(credentials);
    const masked = maskCredentials(marketplace, credentials);

    return withMarketplaceCors(request, NextResponse.json({
      marketplace,
      encrypted,
      masked,
      updatedAt: new Date().toISOString(),
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : '인증정보 저장에 실패했습니다.';
    return withMarketplaceCors(request, NextResponse.json({ error: message }, { status: 500 }));
  }
}
