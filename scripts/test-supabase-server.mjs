#!/usr/bin/env node
/**
 * 로컬 테스트용 Supabase 호환 서버.
 * 운영 프로젝트 https://melbyqpnsczxmtkrkixd.supabase.co 에는 연결하지 않는다.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

const PORT = Number(process.env.TEST_SUPABASE_PORT || 54321);
const JWT_SECRET = process.env.TEST_JWT_SECRET || 'return-test-jwt-secret-not-production';
const ADMIN_EMAIL = process.env.NEXT_PUBLIC_SUPABASE_ADMIN_EMAIL || 'admin@test.local';
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || '123456';
const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const AUTHENTICATOR_PASSWORD = 'return-test-authenticator';

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}

function signJwt(payload) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  if (expected !== parts[2]) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export const ANON_KEY = signJwt({
  iss: 'return-test',
  role: 'anon',
  iat: 1700000000,
  exp: 2500000000,
});

function timingEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

let currentReq = { headers: {} };

function corsHeaders(extraHeaders = {}) {
  const requested = currentReq.headers['access-control-request-headers'];
  const { ...rest } = extraHeaders;
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': requested || 'authorization, apikey, content-type, x-client-info, prefer, range, accept-profile, content-profile, x-supabase-api-version',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'access-control-max-age': '86400',
    ...rest,
  };
}

function json(res, status, body, extraHeaders = {}) {
  const payload = status === 204 ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    ...corsHeaders(extraHeaders),
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function bearer(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : (req.headers.apikey || ANON_KEY);
  return verifyJwt(token) || { role: 'anon' };
}

function parseFilters(searchParams) {
  const filters = [];
  const values = [];
  for (const [key, raw] of searchParams.entries()) {
    if (['select', 'on_conflict', 'limit', 'offset', 'order'].includes(key)) continue;
    if (raw === 'is.null') {
      filters.push(`${key} is null`);
    } else if (raw.startsWith('eq.')) {
      values.push(raw.slice(3));
      filters.push(`${key} = $${values.length}`);
    } else if (raw.startsWith('in.(') && raw.endsWith(')')) {
      const items = raw.slice(3, -1).split(',').map((item) => item.replace(/^"|"$/g, ''));
      values.push(items);
      filters.push(`${key} = any($${values.length})`);
    }
  }
  return { filters, values };
}

function qualifyTable(name) {
  const allowed = new Set(['returns', 'products', 'smartstore_products', 'staff_profiles', 'deletion_logs', 'migration_runs']);
  if (!allowed.has(name)) throw new Error('unknown_table');
  return name;
}

async function withRls(claims, fn) {
  const client = new pg.Client({
    host: '127.0.0.1',
    database: 'return_rls',
    user: 'authenticator',
    password: AUTHENTICATOR_PASSWORD,
  });
  await client.connect();
  try {
    await client.query('begin');
    const role = claims.role === 'authenticated' ? 'authenticated' : 'anon';
    await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [claims.sub || '']);
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    try { await client.query('rollback'); } catch {}
    throw error;
  } finally {
    await client.end();
  }
}

function userPayload() {
  return {
    id: ADMIN_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: ADMIN_EMAIL,
    email_confirmed_at: '2026-01-01T00:00:00.000Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { display_name: 'ADMIN' },
    created_at: '2026-01-01T00:00:00.000Z',
  };
}

function tokenResponse() {
  const access = signJwt({
    iss: 'return-test',
    role: 'authenticated',
    sub: ADMIN_ID,
    email: ADMIN_EMAIL,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
  });
  return {
    access_token: access,
    token_type: 'bearer',
    expires_in: 60 * 60 * 12,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
    refresh_token: `refresh-${ADMIN_ID}`,
    user: userPayload(),
  };
}

async function handleAuth(req, res, url) {
  if (req.method === 'POST' && url.pathname === '/auth/v1/token') {
    const grant = url.searchParams.get('grant_type');
    const raw = await readBody(req);
    const body = raw ? JSON.parse(raw) : {};
    if (grant === 'refresh_token' && body.refresh_token) {
      json(res, 200, tokenResponse());
      return;
    }
    if (grant === 'password') {
      const emailOk = String(body.email || '').trim().toLowerCase() === ADMIN_EMAIL;
      const passwordOk = timingEqual(body.password || '', ADMIN_PASSWORD);
      if (!emailOk || !passwordOk) {
        json(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        return;
      }
      json(res, 200, tokenResponse());
      return;
    }
  }
  if (req.method === 'GET' && url.pathname === '/auth/v1/user') {
    const claims = bearer(req);
    if (claims.role !== 'authenticated' || claims.sub !== ADMIN_ID) {
      json(res, 401, { message: 'invalid claim' });
      return;
    }
    json(res, 200, userPayload());
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/v1/logout') {
    json(res, 204, {});
    return;
  }
  if (req.method === 'POST' && url.pathname === '/auth/v1/signup') {
    json(res, 403, { message: 'Signups not allowed for this instance' });
    return;
  }
  json(res, 404, { message: 'not found' });
}

async function handleRest(req, res, url) {
  const claims = bearer(req);
  const parts = url.pathname.split('/').filter(Boolean);
  const tableOrRpc = parts[2];
  const rpcName = parts[1] === 'rpc' ? parts[2] : (parts[3] ? null : null);
  const isRpc = parts[2] === 'rpc' || url.pathname.includes('/rpc/');

  if (isRpc) {
    const name = parts.at(-1);
    const raw = await readBody(req);
    const args = raw ? JSON.parse(raw) : {};
    try {
      if (name === 'receive_returns') {
        await withRls(claims, (client) => client.query(
          'select public.receive_returns($1::text[], $2::timestamptz, $3::text, $4::jsonb)',
          [args.p_ids, args.p_completed_at, args.p_tracking_number, JSON.stringify(args.p_items || [])]
        ));
      } else if (name === 'revert_returns') {
        await withRls(claims, (client) => client.query(
          'select public.revert_returns($1::text[])',
          [args.p_ids]
        ));
      } else {
        json(res, 404, { message: 'rpc not found' });
        return;
      }
      json(res, 204, {});
    } catch (error) {
      json(res, 403, { message: error.message, code: '42501' });
    }
    return;
  }

  let table;
  try {
    table = qualifyTable(tableOrRpc);
  } catch {
    json(res, 404, { message: 'table not found' });
    return;
  }

  const prefer = String(req.headers.prefer || '');
  const upsert = prefer.includes('resolution=merge-duplicates') || url.searchParams.has('on_conflict');

  try {
    if (req.method === 'GET') {
      const { filters, values } = parseFilters(url.searchParams);
      const where = filters.length ? `where ${filters.join(' and ')}` : '';
      const range = String(req.headers.range || '');
      const match = range.match(/^(\d+)-(\d+)$/);
      const from = match ? Number(match[1]) : 0;
      const to = match ? Number(match[2]) : from + 999;
      const limit = to - from + 1;
      const sql = `select * from public.${table} ${where} offset $${values.length + 1} limit $${values.length + 2}`;
      const result = await withRls(claims, (client) => client.query(sql, [...values, from, limit]));
      json(res, 200, result.rows, { 'content-range': `${from}-${from + result.rows.length - 1}/*` });
      return;
    }

    const raw = await readBody(req);
    const payload = raw ? JSON.parse(raw) : {};

    if (req.method === 'POST') {
      const rows = Array.isArray(payload) ? payload : [payload];
      if (rows.length === 0) {
        json(res, 201, []);
        return;
      }
      const keys = Object.keys(rows[0]);
      const inserted = [];
      await withRls(claims, async (client) => {
        for (const row of rows) {
          const values = keys.map((key) => row[key]);
          const placeholders = keys.map((_, index) => `$${index + 1}`);
          const updates = keys.filter((key) => key !== 'id').map((key) => `${key} = excluded.${key}`);
          const sql = upsert
            ? `insert into public.${table} (${keys.join(',')}) values (${placeholders.join(',')}) on conflict (id) do update set ${updates.join(',')} returning *`
            : `insert into public.${table} (${keys.join(',')}) values (${placeholders.join(',')}) returning *`;
          const result = await client.query(sql, values);
          inserted.push(result.rows[0]);
        }
      });
      json(res, 201, inserted);
      return;
    }

    if (req.method === 'PATCH') {
      const { filters, values } = parseFilters(url.searchParams);
      if (!filters.length) throw new Error('patch requires filter');
      const assignments = Object.keys(payload);
      const setSql = assignments.map((key, index) => `${key} = $${index + 1}`).join(', ');
      const setValues = assignments.map((key) => payload[key]);
      const where = filters.map((clause, index) => clause.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + setValues.length}`)).join(' and ');
      const sql = `update public.${table} set ${setSql} where ${where} returning *`;
      const result = await withRls(claims, (client) => client.query(sql, [...setValues, ...values]));
      json(res, 200, result.rows);
      return;
    }

    json(res, 405, { message: 'method not allowed' });
  } catch (error) {
    const restricted = /permission denied|42501|forbidden|new row violates|rls/i.test(error.message);
    json(res, restricted ? 401 : 400, { message: error.message, code: restricted ? '42501' : 'PGRST' });
  }
}

function handleRequest(req, res) {
  currentReq = req;
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  if (req.method === 'OPTIONS') {
    json(res, 204, {});
    return;
  }
  if (url.pathname === '/test/health') {
    json(res, 200, { ok: true, project: 'local-return_rls', production: false });
    return;
  }
  const run = url.pathname.startsWith('/auth/') ? handleAuth(req, res, url) : handleRest(req, res, url);
  run.catch((error) => json(res, 500, { message: error.message }));
}

function applyBootstrap() {
  const sqlPath = new URL('../supabase/test/bootstrap.sql', import.meta.url);
  const schemaPath = new URL('../supabase/migrations/202612290001_return_master_schema.sql', import.meta.url);
  for (const file of [sqlPath, schemaPath]) {
    const result = spawnSync('sudo', ['-u', 'postgres', 'psql', '-d', 'return_rls', '-v', 'ON_ERROR_STOP=1', '-f', file.pathname], { encoding: 'utf8' });
    if (result.status !== 0) {
      throw new Error(result.stderr || result.stdout || 'bootstrap failed');
    }
  }
  const seed = `
    insert into auth.users (id) values ('${ADMIN_ID}')
      on conflict (id) do nothing;
    update auth.users set email = '${ADMIN_EMAIL}' where id = '${ADMIN_ID}';
    insert into public.staff_profiles (user_id, email, display_name, role)
      values ('${ADMIN_ID}', '${ADMIN_EMAIL}', 'ADMIN', 'admin')
      on conflict (user_id) do update set email = excluded.email, role = 'admin';
    insert into public.products (id, barcode, product_name, purchase_name, option_name, zigzag_product_code)
      values ('p-test-1', '880000000001', '테스트코트', '코트사입', '블랙', 'Z-TEST')
      on conflict (id) do nothing;
    insert into public.smartstore_products (id, product_code, product_name, option_name, barcode)
      values ('s-test-1', 'SS-1', '스마트코트', '블랙', '880000000001')
      on conflict (id) do nothing;
    insert into public.returns (
      id, customer_name, order_number, product_name, purchase_name, option_name, quantity,
      return_tracking_number, pickup_tracking_number, return_reason, barcode, status
    ) values
      ('r-test-pending', '홍길동', 'ORD-1', '테스트코트', '코트사입', '블랙', 1, 'RTEST1', 'PTEST1', '단순변심', '880000000001', 'PENDING'),
      ('r-test-done', '김철수', 'ORD-2', '테스트코트', '코트사입', '블랙', 1, 'RTEST2', 'PTEST2', '단순변심', '880000000001', 'COMPLETED')
    on conflict (id) do nothing;
    update public.returns set completed_at = date_trunc('day', now()) where id = 'r-test-done' and completed_at is null;
  `;
  const seeded = spawnSync('sudo', ['-u', 'postgres', 'psql', '-d', 'return_rls', '-v', 'ON_ERROR_STOP=1', '-c', seed], { encoding: 'utf8' });
  if (seeded.status !== 0) {
    throw new Error(seeded.stderr || seeded.stdout || 'seed failed');
  }
}

if (process.argv[1] && process.argv[1].endsWith('test-supabase-server.mjs')) {
  applyBootstrap();
  const server = http.createServer(handleRequest);
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`TEST supabase listening on http://127.0.0.1:${PORT}`);
    console.log('NOT connected to production project melbyqpnsczxmtkrkixd');
    console.log(`TEST_ANON_KEY=${ANON_KEY}`);
  });
}

export { handleRequest, applyBootstrap, signJwt, ANON_KEY as TEST_ANON_KEY };
