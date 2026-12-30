#!/usr/bin/env node
import { ANON_KEY } from './test-supabase-server.mjs';

const base = process.env.TEST_SUPABASE_URL || 'http://127.0.0.1:54321';
const adminEmail = process.env.NEXT_PUBLIC_SUPABASE_ADMIN_EMAIL || 'admin@test.local';
const adminPassword = process.env.TEST_ADMIN_PASSWORD || '123456';

async function req(path, options = {}) {
  const headers = {
    apikey: ANON_KEY,
    authorization: `Bearer ${options.token || ANON_KEY}`,
    'content-type': 'application/json',
    ...(options.headers || {}),
  };
  const response = await fetch(`${base}${path}`, { ...options, headers });
  const text = await response.text();
  let body = text;
  try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, body };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

try {
  const health = await req('/test/health');
  record('테스트 서버 연결', health.status === 200 && health.body?.production === false, JSON.stringify(health.body));

  const anonReturns = await req('/rest/v1/returns?select=*&deleted_at=is.null');
  record('anon 반품 조회', anonReturns.status === 200 && Array.isArray(anonReturns.body) && anonReturns.body.length >= 1, `status=${anonReturns.status} count=${anonReturns.body?.length}`);

  const anonProducts = await req('/rest/v1/products?select=*&deleted_at=is.null');
  record('anon 상품 조회', anonProducts.status === 200 && Array.isArray(anonProducts.body), `status=${anonProducts.status}`);

  const anonSmart = await req('/rest/v1/smartstore_products?select=*&deleted_at=is.null');
  record('anon 스마트스토어 조회', anonSmart.status === 200 && Array.isArray(anonSmart.body), `status=${anonSmart.status}`);

  const anonStaff = await req('/rest/v1/staff_profiles?select=*');
  record('anon 권한 테이블 차단', anonStaff.status >= 400 || (Array.isArray(anonStaff.body) && anonStaff.body.length === 0), `status=${anonStaff.status} body=${JSON.stringify(anonStaff.body).slice(0, 120)}`);

  const anonInsert = await req('/rest/v1/returns', {
    method: 'POST',
    body: JSON.stringify({
      id: 'anon-should-fail',
      customer_name: '차단',
      order_number: 'X',
      product_name: 'X',
      option_name: 'X',
      return_tracking_number: 'X',
      return_reason: 'X',
      barcode: '',
      zigzag_product_code: '',
      status: 'PENDING',
    }),
  });
  record('anon INSERT 차단', anonInsert.status >= 400, `status=${anonInsert.status} ${anonInsert.body?.message || ''}`);

  const badLogin = await req('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email: adminEmail, password: 'wrong-password' }),
  });
  record('잘못된 비밀번호 로그인 실패', badLogin.status >= 400, `status=${badLogin.status}`);

  const login = await req('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  const token = login.body?.access_token;
  record('ADMIN 비밀번호 로그인', login.status === 200 && Boolean(token), `status=${login.status}`);

  const adminInsert = await req('/rest/v1/returns', {
    method: 'POST',
    token,
    headers: { prefer: 'return=representation' },
    body: JSON.stringify({
      id: 'r-admin-write',
      customer_name: '관리자',
      order_number: 'ADM-1',
      product_name: '관리자상품',
      option_name: 'FREE',
      return_tracking_number: 'RADM1',
      pickup_tracking_number: 'PADM1',
      return_reason: '테스트',
      barcode: '880000000001',
      zigzag_product_code: '',
      status: 'PENDING',
    }),
  });
  record('관리자 INSERT', adminInsert.status < 300, `status=${adminInsert.status} ${adminInsert.body?.message || ''}`);

  const receive = await req('/rest/v1/rpc/receive_returns', {
    method: 'POST',
    token,
    body: JSON.stringify({
      p_ids: ['r-admin-write'],
      p_completed_at: new Date().toISOString(),
      p_tracking_number: 'PADM1',
      p_items: [{ id: 'r-admin-write', pickup_tracking_number: 'PADM1' }],
    }),
  });
  record('관리자 입고 RPC', receive.status < 300, `status=${receive.status} ${receive.body?.message || ''}`);

  const anonReceive = await req('/rest/v1/rpc/receive_returns', {
    method: 'POST',
    body: JSON.stringify({
      p_ids: ['r-test-pending'],
      p_completed_at: new Date().toISOString(),
      p_tracking_number: 'PTEST1',
      p_items: [{ id: 'r-test-pending' }],
    }),
  });
  record('anon 입고 RPC 차단', anonReceive.status >= 400, `status=${anonReceive.status} ${anonReceive.body?.message || ''}`);

  const failed = results.filter((item) => !item.ok);
  if (failed.length) {
    console.error(`failed ${failed.length}/${results.length}`);
    process.exit(1);
  }
  console.log(`passed ${results.length}/${results.length}`);
} catch (error) {
  console.error(error);
  process.exit(1);
}
