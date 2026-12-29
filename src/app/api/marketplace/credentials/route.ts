import { NextRequest, NextResponse } from 'next/server';
import { encryptCredentials, maskCredentials, validateCredentials } from '@/marketplace/CredentialManager';
import {
  readCredentialVault,
  requireMarketplaceSession,
  vaultCredentials,
  writeCredentialVault,
} from '@/marketplace/operatorSession';
import {
  marketplaceOptions,
  rejectUnsafeMarketplaceRead,
  rejectUnsafeMarketplaceRequest,
  withMarketplaceCors,
} from '@/marketplace/requestGuard';
import { MarketplaceCredentials, MarketplaceId } from '@/marketplace/types';

const MARKETPLACES: MarketplaceId[] = ['sellmate', 'smartstore', 'coupang', 'zigzag'];

export async function OPTIONS(request: NextRequest) {
  return marketplaceOptions(request);
}

export async function GET(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRead(request);
  if (blocked) return blocked;
  const auth = requireMarketplaceSession(request);
  if ('response' in auth) return withMarketplaceCors(request, auth.response);

  const vault = readCredentialVault(request);
  const stored: Record<string, { marketplace: MarketplaceId; masked: Record<string, string> }> = {};
  for (const marketplace of MARKETPLACES) {
    if (marketplace === 'zigzag') continue;
    const credentials = vaultCredentials(vault, marketplace);
    if (!credentials) continue;
    stored[marketplace] = {
      marketplace,
      masked: maskCredentials(marketplace, credentials),
    };
  }
  return withMarketplaceCors(request, NextResponse.json({ stored }));
}

export async function POST(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;
  const auth = requireMarketplaceSession(request, { csrf: true });
  if ('response' in auth) return withMarketplaceCors(request, auth.response);

  try {
    const body = await request.json();
    const marketplace = body?.marketplace as MarketplaceId;
    const credentials = (body?.credentials || {}) as MarketplaceCredentials;

    if (!MARKETPLACES.includes(marketplace)) {
      return withMarketplaceCors(request, NextResponse.json({ error: '지원하지 않는 판매처입니다.' }, { status: 400 }));
    }
    if (marketplace === 'zigzag') {
      return withMarketplaceCors(request, NextResponse.json({
        error: '지그재그 키는 .env.local에만 둡니다. 쿠키·브라우저에는 저장하지 않습니다.',
      }, { status: 400 }));
    }

    const validationError = validateCredentials(marketplace, credentials);
    if (validationError) {
      return withMarketplaceCors(request, NextResponse.json({ error: validationError }, { status: 400 }));
    }

    const vault = readCredentialVault(request);
    vault[marketplace] = encryptCredentials(credentials);
    const response = NextResponse.json({
      marketplace,
      masked: maskCredentials(marketplace, credentials),
      updatedAt: new Date().toISOString(),
    });
    writeCredentialVault(response, request, vault);
    return withMarketplaceCors(request, response);
  } catch (error) {
    const message = error instanceof Error ? error.message : '인증정보 저장에 실패했습니다.';
    return withMarketplaceCors(request, NextResponse.json({ error: message }, { status: 500 }));
  }
}

export async function DELETE(request: NextRequest) {
  const blocked = rejectUnsafeMarketplaceRequest(request);
  if (blocked) return blocked;
  const auth = requireMarketplaceSession(request, { csrf: true });
  if ('response' in auth) return withMarketplaceCors(request, auth.response);

  try {
    const body = await request.json();
    const marketplace = body?.marketplace as MarketplaceId;
    if (!MARKETPLACES.includes(marketplace)) {
      return withMarketplaceCors(request, NextResponse.json({ error: '지원하지 않는 판매처입니다.' }, { status: 400 }));
    }
    const vault = readCredentialVault(request);
    delete vault[marketplace];
    const response = NextResponse.json({ marketplace, removed: true });
    writeCredentialVault(response, request, vault);
    return withMarketplaceCors(request, response);
  } catch (error) {
    const message = error instanceof Error ? error.message : '인증정보 삭제에 실패했습니다.';
    return withMarketplaceCors(request, NextResponse.json({ error: message }, { status: 500 }));
  }
}
