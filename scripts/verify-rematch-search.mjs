/**
 * 수동 재매칭 검색이 결과를 20개로 자르지 않는지 확인한다.
 */
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(path.join(process.cwd(), 'src/components/ManualRematchModal.tsx'), 'utf8');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const searchBlockStart = source.indexOf('검색어에 따른 상품 필터링');
const searchBlockEnd = source.indexOf('const handleRematch', searchBlockStart);
assert(searchBlockStart >= 0 && searchBlockEnd > searchBlockStart, 'search effect missing');
const searchBlock = source.slice(searchBlockStart, searchBlockEnd);

assert(searchBlock.includes('products.slice(0, 20)'), 'empty search may still show the first 20 products');
assert(!/includes\(query\)[\s\S]*slice\(0,\s*20\)/.test(searchBlock), 'search results must not be cut to 20');
assert(source.includes('검색 결과 {filteredProducts.length}개'), 'search result count should be visible');

const products = Array.from({ length: 45 }, (_, index) => ({
  barcode: `B-${index}`,
  productName: index < 25 ? '코듀로이 팬츠' : '융기모 팬츠',
  purchaseName: index < 25 ? '코듀로이2209' : '2209',
  optionName: index === 43 ? '베이지,2,롱' : `옵션${index}`,
}));

const query = '2209';
const matched = products.filter((product) =>
  product.productName.toLowerCase().includes(query) ||
  product.purchaseName.toLowerCase().includes(query) ||
  product.optionName.toLowerCase().includes(query) ||
  product.barcode.toLowerCase().includes(query)
);

assert(matched.length === 45, `expected 45 matches, got ${matched.length}`);
assert(matched.some((product) => product.barcode === 'B-43'), 'later 2209 barcode must remain searchable');
assert(matched.slice(0, 20).every((product) => product.barcode !== 'B-43'), 'fixture should place the target past the old 20-item cutoff');

console.log('Rematch search scenarios passed.');
