import { NextRequest, NextResponse } from 'next/server';
import { syncSellmateProducts } from '@/marketplace/SyncManager';
import { toHistoryRecords } from '@/marketplace/SyncHistoryManager';
import { EncryptedPayload } from '@/marketplace/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const encrypted = body?.encrypted as EncryptedPayload | undefined;
    const run = await syncSellmateProducts(encrypted);
    return NextResponse.json({
      ...run,
      history: toHistoryRecords(run),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '셀메이트 상품 동기화에 실패했습니다.';
    const status = message.includes('진행 중') ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
