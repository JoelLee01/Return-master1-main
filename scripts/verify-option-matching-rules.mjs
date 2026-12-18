/**
 * 옵션 매칭 회귀: 사이즈 게이트 + 2209 니트지 기본 + 6808 양기모
 */

const DEFAULT_VERSION_BY_PRODUCT_CODE = { '2209': '니트지', '6808': '양기모' };

const COLOR_KEYWORDS = [
  '크림아이보리', '차콜그레이', '네이비그린', '블루네이비',
  '아이보리', '브라운', '블랙', '베이지', '그레이', '핑크', '네이비', '화이트'
];

function normalizeLetterSize(size) {
  if (!size) return null;
  const s = size.toLowerCase().replace(/\s/g, '');
  if (s === 'xxl' || s === '2xl') return '2xl';
  if (['xl', 'l', 'm', 's'].includes(s)) return s;
  return null;
}

function extractLetterSize(optionText) {
  if (!optionText) return null;
  const parts = optionText.toLowerCase().replace(/\s/g, '').split(/[,\/\-]+/).map((p) => p.replace(/\.+$/, '')).filter(Boolean);
  for (const part of parts) {
    if (part === '2xl' || part === 'xxl') return '2xl';
    if (part === 'xl') return 'xl';
    if (part === 'l') return 'l';
    if (part === 'm') return 'm';
    if (part === 's') return 's';
  }
  return null;
}

function letterSizesConflict(a, b) {
  const na = normalizeLetterSize(a);
  const nb = normalizeLetterSize(b);
  if (!na || !nb) return false;
  return na !== nb;
}

function normalizeVersionToken(version) {
  return (version || '').toLowerCase().replace(/\.+$/g, '').replace(/\s+/g, '').replace(/ver$/i, '').trim();
}

function detectCode(...hints) {
  const joined = hints.filter(Boolean).join(' ').toLowerCase();
  if (joined.includes('2209')) return '2209';
  if (joined.includes('6808')) return '6808';
  if (/노기모/.test(joined) || (/융기모/.test(joined) && /팬츠|와이드|밴딩|키작녀/.test(joined))) return '2209';
  return null;
}

function parseVersions(option) {
  const parts = (option || '').split(/[,/\-\s]+/).map((p) => p.trim().replace(/\.+$/, '')).filter(Boolean);
  const versions = [];
  for (const part of parts) {
    const p = part.toLowerCase();
    if (/ver$|양기모|융기모|노기모|코듀|니트지/.test(p)) versions.push(part);
  }
  return versions;
}

function parseColors(option) {
  const lower = (option || '').toLowerCase().replace(/\s/g, '');
  const colors = [];
  for (const color of COLOR_KEYWORDS) {
    const cl = color.toLowerCase();
    if (!lower.includes(cl)) continue;
    if (colors.some((c) => c === cl || c.includes(cl))) continue;
    colors.push(cl);
  }
  return colors;
}

function parseSizesLengths(option) {
  const parts = (option || '').split(/[,/\-\s]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
  const sizes = [];
  const lengths = [];
  for (const p of parts) {
    const m = p.match(/^(\d+)(숏|기본|롱)?$/);
    if (m) {
      sizes.push(m[1]);
      if (m[2]) lengths.push(m[2]);
    } else if (['숏', '기본', '롱'].includes(p)) {
      lengths.push(p);
    }
  }
  return { sizes, lengths };
}

function productSatisfiesDefaultVersion(productOption, productCode) {
  if (!productCode || !DEFAULT_VERSION_BY_PRODUCT_CODE[productCode]) return true;
  if (productCode === '2209') {
    const opt = (productOption || '').toLowerCase();
    if (/노기모/.test(opt)) return false;
    if (/코듀/.test(opt)) return false;
    return true;
  }
  const def = normalizeVersionToken(DEFAULT_VERSION_BY_PRODUCT_CODE[productCode]);
  return (productOption || '').toLowerCase().includes(def);
}

function scoreOption(returnOption, productOption, productCodeHint) {
  if (letterSizesConflict(extractLetterSize(returnOption), extractLetterSize(productOption))) return 0;
  const code = detectCode(productCodeHint, returnOption, productOption);
  const returnVersions = parseVersions(returnOption);
  const asksSpecial = code === '2209' && returnVersions.some((v) => /노기모|코듀/i.test(v));
  const usesDefault =
    code &&
    DEFAULT_VERSION_BY_PRODUCT_CODE[code] &&
    (returnVersions.length === 0 || (code === '2209' && !asksSpecial));

  if (usesDefault && !productSatisfiesDefaultVersion(productOption, code)) return 0;

  if (asksSpecial) {
    const productVersions = parseVersions(productOption);
    const ok = returnVersions.some((rv) =>
      productVersions.some((pv) => {
        const a = normalizeVersionToken(rv);
        const b = normalizeVersionToken(pv);
        return a === b || a.includes(b) || b.includes(a);
      })
    );
    if (!ok) return 0;
  }

  const rColors = parseColors(returnOption);
  const pColors = parseColors(productOption);
  if (rColors.length && pColors.length && !rColors.some((c) => pColors.includes(c))) return 0;

  const rSL = parseSizesLengths(returnOption);
  const pSL = parseSizesLengths(productOption);
  if (rSL.sizes.length && pSL.sizes.length && !rSL.sizes.some((s) => pSL.sizes.includes(s))) return 0;
  if (rSL.lengths.length && pSL.lengths.length && !rSL.lengths.some((l) => pSL.lengths.includes(l))) return 0;

  return 80;
}

function pickBest(returnOption, candidates, codeHint, minScore = 50) {
  const scored = candidates
    .map((c) => ({
      c,
      score: scoreOption(returnOption, c.optionName, codeHint || c.code)
    }))
    .filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  if (!scored[0] || scored[0].score < minScore) return null;
  return scored[0].c;
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// --- A. XL vs 2XL ---
{
  assert(letterSizesConflict('xl', '2xl') === true, 'A1');
  const candidates = [
    { barcode: 'B-XL', optionName: '양기모,블랙,XL', code: '6808' },
    { barcode: 'B-2XL', optionName: '양기모,블랙,2XL', code: '6808' }
  ];
  assert(pickBest('양기모,블랙,XL', candidates, '6808')?.barcode === 'B-XL', 'A4');
}

// --- C. 2209 기본 = 니트지(플레인), 노기모/코듀만 특수 ---
{
  const candidates = [
    { barcode: 'CORD', optionName: '코듀ver,블랙,1,숏', code: '2209' },
    { barcode: 'PLAIN', optionName: '베이지,2,숏', code: '2209' },
    { barcode: 'NOGI', optionName: '노기모ver,베이지,2,숏', code: '2209' },
    { barcode: 'IVORY1', optionName: '아이보리,1,기본', code: '2209' },
    { barcode: 'BLACK3', optionName: '블랙,3,기본', code: '2209' }
  ];
  assert(pickBest('베이지,2숏', candidates, '2209')?.barcode === 'PLAIN', 'C1: no-version → plain 니트지');
  assert(pickBest('니트지ver,블랙,3기본', candidates, '2209')?.barcode === 'BLACK3', 'C2: 니트지ver → plain');
  assert(pickBest('노기모ver,베이지,2숏', candidates, '2209')?.barcode === 'NOGI', 'C3: explicit 노기모');
  assert(pickBest('코듀ver,블랙,1숏', candidates, '2209')?.barcode === 'CORD', 'C4: explicit 코듀');
  assert(pickBest('아이보리,1기본', candidates, '2209')?.barcode === 'IVORY1', 'C5: 아이보리1기본 → plain');
}

// --- C2. 서로 다른 옵션이 같은 노기모 바코드로 뭉치면 안 됨 ---
{
  const catalog = [
    { barcode: 'B-NOGI-IV3S', optionName: '노기모ver,아이보리,3,숏', code: '2209', purchaseName: '2209' },
    { barcode: 'B-G2S', optionName: '그레이,2,숏', code: '2209', purchaseName: '2209' },
    { barcode: 'B-G2B', optionName: '그레이,2,기본', code: '2209', purchaseName: '2209' },
    { barcode: 'B-BK1S', optionName: '블랙,1,숏', code: '2209', purchaseName: '2209' },
    { barcode: 'B-BK1B', optionName: '블랙,1,기본', code: '2209', purchaseName: '2209' },
    { barcode: 'B-IV1B', optionName: '아이보리,1,기본', code: '2209', purchaseName: '2209' },
    { barcode: 'B-BE2B', optionName: '베이지,2,기본', code: '2209', purchaseName: '2209' },
    { barcode: 'B-BE3S', optionName: '베이지,3,숏', code: '2209', purchaseName: '2209' }
  ];
  assert(pickBest('아이보리,1기본', catalog, '2209')?.barcode === 'B-IV1B', 'C2a');
  assert(pickBest('그레이,2숏', catalog, '2209')?.barcode === 'B-G2S', 'C2b');
  assert(pickBest('그레이,2기본', catalog, '2209')?.barcode === 'B-G2B', 'C2c');
  assert(pickBest('블랙,1숏', catalog, '2209')?.barcode === 'B-BK1S', 'C2d');
  assert(pickBest('블랙,1기본', catalog, '2209')?.barcode === 'B-BK1B', 'C2e');
  assert(pickBest('베이지,2기본', catalog, '2209')?.barcode === 'B-BE2B', 'C2f');
  assert(pickBest('베이지,3숏', catalog, '2209')?.barcode === 'B-BE3S', 'C2g');
  // 모두 같은 노기모로 가면 실패
  const ids = ['아이보리,1기본', '그레이,2숏', '블랙,1기본'].map(
    (o) => pickBest(o, catalog, '2209')?.barcode
  );
  assert(new Set(ids).size === 3, 'C2h: distinct barcodes');
}

// --- D. 6808 ---
{
  const candidates = [
    { barcode: 'YANG-XL', optionName: '양기모,블랙,XL', code: '6808' },
    { barcode: 'YANG-2XL', optionName: '양기모,블랙,2XL', code: '6808' }
  ];
  assert(pickBest('블랙,XL', candidates, '6808')?.barcode === 'YANG-XL', 'D1');
}

console.log('All option-matching rule scenarios passed (2209 니트지 default + size/color gates).');
