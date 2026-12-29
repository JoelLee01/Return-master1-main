import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import crypto from 'node:crypto';
import {
  buildAuthorizationHeader,
  gmtSignedDatePathStyle,
  normalizeGraphqlQuery,
  signCeaPath,
  signKakaostyleQuery,
} from './lib/auth.mjs';
import { classifyFailure } from './lib/classify.mjs';
import { parseEnvFile } from './lib/env.mjs';
import { aggregateFieldReport, inspectItemFields } from './lib/fields.mjs';
import { assertQueryOnly, kstYmd, lastSevenDaysKst } from './lib/queries.mjs';
import { presenceOf, redactPii, sanitizeErrorText } from './lib/redact.mjs';

describe('auth signing', () => {
  it('normalizes GraphQL whitespace before HMAC-SHA1', () => {
    const query = '\n  query {\n    hello { message }\n  }\n';
    assert.equal(normalizeGraphqlQuery(query), 'query { hello { message } }');
    const signedDate = '1700000000000';
    const { signature } = signKakaostyleQuery({
      secretKey: 'test-secret',
      query,
      signedDate,
    });
    const expected = crypto
      .createHmac('sha1', 'test-secret')
      .update('1700000000000.query { hello { message } }', 'utf8')
      .digest('hex');
    assert.equal(signature, expected);
  });

  it('builds the official CEA header with algorithm=HmacSHA256', () => {
    const { authorization, signedDate, signingMode } = buildAuthorizationHeader({
      accessKey: 'AK',
      secretKey: 'SK',
      query: '{ hello { message } }',
      apiUrl: 'https://openapi.alpha.zigzag.kr/1/graphql',
      nowMs: 1700000000000,
    });
    assert.equal(signingMode, 'kakaostyle');
    assert.equal(signedDate, '1700000000000');
    assert.match(authorization, /^CEA algorithm=HmacSHA256, access-key=AK, signed-date=1700000000000, signature=[0-9a-f]+$/);
    assert.doesNotMatch(authorization, /SK/);
  });

  it('cea-path mode signs GMT datetime + POST + path', () => {
    const signedDate = gmtSignedDatePathStyle(new Date('2026-12-29T03:04:05.000Z'));
    assert.equal(signedDate, '261229T030405Z');
    const { signature } = signCeaPath({
      secretKey: 'SK',
      method: 'POST',
      path: '/1/graphql',
      queryString: '',
      signedDate,
    });
    const expected = crypto.createHmac('sha256', 'SK').update('261229T030405ZPOST/1/graphql', 'utf8').digest('hex');
    assert.equal(signature, expected);
  });
});

describe('safety', () => {
  it('blocks GraphQL mutations', () => {
    assert.throws(() => assertQueryOnly('mutation { x }'), /Mutation/);
    assert.doesNotThrow(() => assertQueryOnly('query { hello { message } }'));
  });

  it('does not print PII values in redacted objects', () => {
    const redacted = redactPii({
      orderer: { name: '홍길동', mobile_tel: '010-1234-5678' },
      invoice_number: '1234567',
    });
    assert.equal(redacted.orderer.name, 'has_value');
    assert.equal(redacted.orderer.mobile_tel, 'has_value');
    assert.equal(redacted.invoice_number, '1234567');
  });

  it('redacts credentials from error text', () => {
    const text = sanitizeErrorText('CEA access-key=abc signature=zzz 010-1234-5678 user@test.com');
    assert.doesNotMatch(text, /abc/);
    assert.doesNotMatch(text, /zzz/);
    assert.doesNotMatch(text, /010-1234-5678/);
    assert.doesNotMatch(text, /user@test.com/);
  });
});

describe('field presence', () => {
  it('distinguishes missing, null, empty string, and value', () => {
    assert.equal(presenceOf(undefined), 'missing');
    assert.equal(presenceOf(null), 'null');
    assert.equal(presenceOf(''), 'empty_string');
    assert.equal(presenceOf('CJ123'), 'has_value');
  });

  it('reports invoice_number as present-but-null vs actual value', () => {
    const withNull = inspectItemFields({
      order: { order_number: 'O1' },
      quantity: 1,
      invoice_number: null,
      order_item_product: { kr_name: '코트', kr_options: '블랙' },
      active_request_list: [{ date_requested: 1, status: 'RETURN_REQUESTED', invoice_number: null, shipping_company: null }],
    });
    assert.equal(withNull.item_invoice_number.presence, 'null');
    assert.equal(withNull.request_invoice_number.presence, 'null');
    const withValue = inspectItemFields({
      invoice_number: 'INV-1',
      active_request_list: [],
    });
    assert.equal(withValue.item_invoice_number.presence, 'has_value');
    const report = aggregateFieldReport([
      { invoice_number: null },
      { invoice_number: 'INV-1' },
      {},
    ]);
    assert.equal(report.item_invoice_number.confirmed, '확인');
    assert.equal(report.item_invoice_number.hasValueCount, 1);
    assert.equal(report.item_invoice_number.counts.null, 1);
    assert.equal(report.item_invoice_number.counts.missing, 1);
  });
});

describe('error classification', () => {
  it('classifies auth, signature, IP, enum, and empty-data cases', () => {
    assert.equal(classifyFailure({ httpStatus: 401, bodyText: 'invalid access key' }).category, '인증키 오류');
    assert.equal(classifyFailure({ httpStatus: 401, bodyText: 'invalid signature' }).category, '서명 생성 오류');
    assert.equal(classifyFailure({ httpStatus: 403, bodyText: 'IP not allowed' }).category, 'IP 접근 제한');
    assert.equal(classifyFailure({ graphqlErrors: [{ message: 'unknown enum value RETURNX' }] }).category, 'Enum 값 오류');
    assert.equal(classifyFailure({ graphqlErrors: [{ message: 'Cannot query field foo' }] }).category, 'GraphQL Query 오류');
    assert.equal(classifyFailure({ httpStatus: 500, bodyText: 'oops' }).category, 'API 서버 오류');
    assert.equal(classifyFailure({ networkCode: 'ENOTFOUND' }).category, 'API 주소 또는 환경 오류');
  });
});

describe('env parsing', () => {
  it('parses quoted values and ignores comments', () => {
    const parsed = parseEnvFile('# x\nZIGZAG_ACCESS_KEY="abc"\nZIGZAG_SECRET_KEY=def\n');
    assert.equal(parsed.ZIGZAG_ACCESS_KEY, 'abc');
    assert.equal(parsed.ZIGZAG_SECRET_KEY, 'def');
  });
});

describe('date window', () => {
  it('uses KST yyyymmdd for the last 7 days', () => {
    const ymd = kstYmd(new Date('2026-12-29T00:00:00+09:00'));
    assert.equal(ymd, 20261229);
    const range = lastSevenDaysKst(new Date('2026-12-29T12:00:00+09:00'));
    assert.equal(range.to, 20261229);
    assert.equal(range.from, 20261223);
  });
});
