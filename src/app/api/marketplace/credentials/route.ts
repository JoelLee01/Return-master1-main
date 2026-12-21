import { NextRequest, NextResponse } from 'next/server';
import {
  encryptCredentials,
  maskCredentials,
  validateCredentials,
} from '@/marketplace/CredentialManager';
import { MarketplaceCredentials, MarketplaceId } from '@/marketplace/types';

const MARKETPLACES: MarketplaceId[] = ['sellmate', 'smartstore', 'coupang', 'zigzag'];

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const marketplace = body?.marketplace as MarketplaceId;
    const credentials = (body?.credentials || {}) as MarketplaceCredentials;

    if (!MARKETPLACES.includes(marketplace)) {
      return NextResponse.json({ error: '지원하지 않는 판매처입니다.' }, { status: 400 });
    }

    const validationError = validateCredentials(marketplace, credentials);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const encrypted = encryptCredentials(credentials);
    const masked = maskCredentials(marketplace, credentials);

    return NextResponse.json({
      marketplace,
      encrypted,
      masked,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '인증정보 저장에 실패했습니다.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
