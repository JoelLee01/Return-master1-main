import { NextRequest, NextResponse } from 'next/server';
import { decryptCredentials } from '@/marketplace/CredentialManager';
import { getConnector } from '@/marketplace/connectors';
import { EncryptedPayload, MarketplaceId } from '@/marketplace/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const marketplace = body?.marketplace as MarketplaceId;
    const encrypted = body?.encrypted as EncryptedPayload;
    if (!marketplace || !encrypted) {
      return NextResponse.json({ error: '판매처와 암호화된 인증정보가 필요합니다.' }, { status: 400 });
    }

    const credentials = decryptCredentials(encrypted);
    const result = await getConnector(marketplace).testConnection(credentials);
    return NextResponse.json({
      marketplace,
      status: result.status,
      message: result.message,
      permissionOk: result.permissionOk,
      testedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '연결 테스트에 실패했습니다.';
    return NextResponse.json({ error: message, status: 'api_error' }, { status: 500 });
  }
}
