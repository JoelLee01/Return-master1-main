import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const page = fs.readFileSync(path.join(root, 'src/app/page.tsx'), 'utf8');
const password = fs.readFileSync(path.join(root, 'src/utils/returnExcelPassword.ts'), 'utf8');

const handlerStart = page.indexOf('const handleReturnFileUpload');
assert.notEqual(handlerStart, -1, 'handleReturnFileUpload is missing');
const handler = page.slice(handlerStart, page.indexOf('const handleProductMatch', handlerStart));

assert.match(page, /id="returnFile"[\s\S]*multiple/);
assert.match(handler, /Array\.from\(e\.target\.files\)/);
assert.match(handler, /for \(const file of files\)/);
assert.match(handler, /await parseReturnExcel\(file\)/);
assert.doesNotMatch(handler, /files\[0\]/);
assert.match(handler, /failedFiles/);
assert.match(password, /if \(!isOleCompoundFile\(data\)\) \{\s*return data;/);

console.log('multi return upload checks passed');
