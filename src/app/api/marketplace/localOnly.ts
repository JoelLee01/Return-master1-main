import { NextResponse } from 'next/server';

export function localAgentOnlyResponse() {
  return NextResponse.json(
    { error: '판매처 연동은 이 PC의 로컬 프로그램에서 실행합니다.' },
    { status: 410 }
  );
}
