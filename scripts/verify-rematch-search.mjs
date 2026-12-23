/**
 * 수동 재매칭 검색이 상품명·사입상품명만 보고, 결과를 20개로 자르지 않는지 확인한다.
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
assert(searchBlock.includes('product.productName'), 'search must include product name');
assert(searchBlock.includes('product.purchaseName'), 'search must include purchase name');
assert(!searchBlock.includes('product.optionName'), 'search must not include option name');
assert(!searchBlock.includes('product.barcode'), 'search must not include barcode');
assert(!/includes\(query\)[\s\S]*slice\(0,\s*20\)/.test(searchBlock), 'search results must not be cut to 20');
assert(source.includes('검색 결과 {filteredProducts.length}개'), 'search result count should be visible');
assert(source.includes('상품명, 사입상품명으로 검색...'), 'placeholder should name the searched fields');

const products = [
  ...Array.from({ length: 25 }, (_, index) => ({
    barcode: `B-2209-${index}`,
    productName: '코듀로이 팬츠',
    purchaseName: '2209',
    optionName: `옵션${index}`,
  })),
  {
    barcode: 'B-10266020003',
    productName: '가을 밴딩 스커트',
    purchaseName: '99001',
    optionName: '블랙',
  },
  {
    barcode: 'B-10268420004',
    productName: '여성 터틀넥 니트',
    purchaseName: '602',
    optionName: '모카',
  },
];

function matches(product, query) {
  const needle = query.toLowerCase();
  return (
    product.productName.toLowerCase().includes(needle) ||
    product.purchaseName.toLowerCase().includes(needle)
  );
}

const matched2209 = products.filter((product) => matches(product, '2209'));
assert(matched2209.length === 25, `expected 25 matches for 2209, got ${matched2209.length}`);
assert(matched2209.some((product) => product.barcode === 'B-2209-24'), 'later 2209 row must remain searchable');
assert(matched2209.slice(0, 20).every((product) => product.barcode !== 'B-2209-24'), 'fixture should place the target past the old 20-item cutoff');

const matched602 = products.filter((product) => matches(product, '602'));
assert(matched602.length === 1, `602 should match only the purchase name, got ${matched602.length}`);
assert(matched602[0].purchaseName === '602', '602 should match purchase name 602');
assert(!matched602.some((product) => product.barcode.includes('602')), 'barcode digits must not create a match');

console.log('Rematch search scenarios passed.');
