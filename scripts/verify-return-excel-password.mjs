import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as XLSX from 'xlsx';
import officeCrypto from 'officecrypto-tool';
import { encryptWorkbook } from 'ooxml-encryption';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const source = fs.readFileSync(path.join(root, 'src/utils/excel.ts'), 'utf8');
const helper = fs.readFileSync(path.join(root, 'src/utils/returnExcelPassword.ts'), 'utf8');

assert.match(source, /unlockReturnExcelBytes/);
assert.match(source, /isReturnExcelPasswordError/);
assert.match(helper, /RETURN_EXCEL_PASSWORD = '1234'/);
assert.doesNotMatch(helper, /officecrypto-tool/);

const { unlockReturnExcelBytes, RETURN_EXCEL_PASSWORD_ERROR } = await import(
  pathToFileURL(path.join(root, 'src/utils/returnExcelPassword.ts')).href
);

function buildPlainWorkbook() {
  const rows = [
    ['주문번호', '상품명', '옵션', '수량', '고객명', '반품사유'],
    ['2026122300000001', '테스트상품', '블랙', '1', '홍길동', '단순변심'],
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '반품');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function readFirstDataRow(bytes) {
  const workbook = XLSX.read(bytes, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { header: 1 })[1];
}

const plain = new Uint8Array(buildPlainWorkbook());
const unlockedPlain = await unlockReturnExcelBytes(plain);
assert.deepEqual(readFirstDataRow(unlockedPlain), ['2026122300000001', '테스트상품', '블랙', '1', '홍길동', '단순변심']);

const agile = new Uint8Array(await encryptWorkbook(plain, '1234'));
assert.throws(() => XLSX.read(agile, { type: 'array' }), /password-protected/);
const unlockedAgile = await unlockReturnExcelBytes(agile);
assert.deepEqual(readFirstDataRow(unlockedAgile), ['2026122300000001', '테스트상품', '블랙', '1', '홍길동', '단순변심']);

const standard = new Uint8Array(officeCrypto.encrypt(Buffer.from(plain), { password: '1234', type: 'standard' }));
const unlockedStandard = await unlockReturnExcelBytes(standard);
assert.deepEqual(readFirstDataRow(unlockedStandard), ['2026122300000001', '테스트상품', '블랙', '1', '홍길동', '단순변심']);

const wrong = new Uint8Array(await encryptWorkbook(plain, '9999'));
await assert.rejects(() => unlockReturnExcelBytes(wrong), (error) => error.message === RETURN_EXCEL_PASSWORD_ERROR);

const plainXls = new Uint8Array(XLSX.write(
  (() => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['주문번호', '상품명'], ['1', '테스트']]), '반품');
    return workbook;
  })(),
  { type: 'buffer', bookType: 'xls' },
));
const unlockedXls = await unlockReturnExcelBytes(plainXls);
assert.equal(readFirstDataRow(unlockedXls)[1], '테스트');

console.log('return excel password checks passed');
