/**
 * 옵션 매칭 회귀: 사이즈 게이트 + 2209/6808 기본 버전 룰
 * (optionMatching.ts 핵심 로직을 테스트용으로 재구현)
 */

const DEFAULT_VERSION_BY_PRODUCT_CODE = { '2209': '융기모', '6808': '양기모' };

const COLOR_KEYWORDS = [
  '크림아이보리', '차콜그레이', '네이비그린', '블루네이비', '아쿠아블루', '라이트민트', '다크그레이', '연그레이', '연핑크',
  '아이보리', '브라운', '블랙', '베이지', '그레이', '핑크', '밤색', '오트밀', '차콜',
  '네이비', '화이트', '레드', '블루', '그린', '옐로우', '퍼플', '오렌지', '카멜', '민트', '소라', '곤색'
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
  const parts = optionText
    .toLowerCase()
    .replace(/\s/g, '')
    .split(/[,\/\-]+/)
    .map((p) => p.replace(/\.+$/, ''))
    .filter(Boolean);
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
  return null;
}

function parseVersions(option) {
  const parts = (option || '').split(/[,/\-\s]+/).map((p) => p.trim().replace(/\.+$/, '')).filter(Boolean);
  const versions = [];
  for (const part of parts) {
    const p = part.toLowerCase();
    if (/ver$|양기모|융기모|노기모|코듀/.test(p)) versions.push(part);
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

function productSatisfiesDefaultVersion(productOption, productCode, productName) {
  if (!productCode || !DEFAULT_VERSION_BY_PRODUCT_CODE[productCode]) return true;
  const def = normalizeVersionToken(DEFAULT_VERSION_BY_PRODUCT_CODE[productCode]);
  const pVersions = parseVersions(productOption).map(normalizeVersionToken);
  if (pVersions.length > 0) {
    return pVersions.some((pv) => pv === def || pv.includes(def) || def.includes(pv));
  }
  const blob = `${productOption || ''} ${productName || ''}`.toLowerCase().replace(/\s/g, '');
  if (blob.includes(def)) return true;
  // 버전 미표기 = 기본(겨울 메인)
  return true;
}

function defaultExplicitness(productOption, productName, code) {
  if (!code || !DEFAULT_VERSION_BY_PRODUCT_CODE[code]) return 0;
  const def = normalizeVersionToken(DEFAULT_VERSION_BY_PRODUCT_CODE[code]);
  const versions = parseVersions(productOption).map(normalizeVersionToken);
  if (versions.some((v) => v === def || v.includes(def) || def.includes(v))) return 2;
  const blob = `${productOption || ''} ${productName || ''}`.toLowerCase().replace(/\s/g, '');
  if (blob.includes(def)) return 1;
  return 0;
}

function scoreOption(returnOption, productOption, productCodeHint, productName) {
  if (letterSizesConflict(extractLetterSize(returnOption), extractLetterSize(productOption))) {
    return 0;
  }
  const code = detectCode(productCodeHint, productName, returnOption, productOption);
  const returnVersions = parseVersions(returnOption);
  const productVersions = parseVersions(productOption);

  if (returnVersions.length === 0 && code && DEFAULT_VERSION_BY_PRODUCT_CODE[code]) {
    if (!productSatisfiesDefaultVersion(productOption, code, productName)) return 0;
  }

  if (returnVersions.length > 0 && productVersions.length > 0) {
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
  if (rColors.length && pColors.length) {
    const pSet = new Set(pColors);
    if (!rColors.some((c) => pSet.has(c))) return 0;
  }

  return 80;
}

function pickBest(returnOption, candidates, codeHint, minScore = 50) {
  const scored = candidates.map((c) => ({
    c,
    score: scoreOption(returnOption, c.optionName, codeHint || c.code, c.productName),
    explicit: defaultExplicitness(c.optionName, c.productName, detectCode(codeHint, c.code, c.optionName, c.productName))
  }));
  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.explicit - a.explicit));
  if (!scored[0] || scored[0].score < minScore) return null;
  return scored[0].c;
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// --- A. XL vs 2XL ---
{
  assert(letterSizesConflict('xl', '2xl') === true, 'A1: xl≠2xl');
  assert(extractLetterSize('양기모,블랙,2XL') === '2xl', 'A2: extract 2xl');
  assert(extractLetterSize('양기모,블랙,XL') === 'xl', 'A3: extract xl');
  const candidates = [
    { barcode: 'B-XL', optionName: '양기모,블랙,XL', code: '6808' },
    { barcode: 'B-2XL', optionName: '양기모,블랙,2XL', code: '6808' }
  ];
  const picked = pickBest('양기모,블랙,XL', candidates, '6808');
  assert(picked?.barcode === 'B-XL', 'A4: XL must not pick 2XL');
  const picked2 = pickBest('양기모,블랙,2XL', candidates, '6808');
  assert(picked2?.barcode === 'B-2XL', 'A5: 2XL picks 2XL');
}

// --- B. 같은 사이즈 다른 바코드 금지(폴백 없음) ---
{
  const picked = pickBest('양기모ver.,블랙,XL', [{ barcode: 'M-ONLY', optionName: '블랙,M', code: '911' }], '911');
  assert(picked === null, 'B1: no fallback to wrong size');
}

// --- C. 2209 기본 버전 = 융기모 (명시) ---
{
  const candidates = [
    { barcode: 'CORD', optionName: '2209 코듀ver,블랙,1,숏', code: '2209' },
    { barcode: 'YUNG', optionName: '2209 융기모,베이지,2,숏', code: '2209' },
    { barcode: 'NOGI', optionName: '2209 노기모ver,베이지,2,숏', code: '2209' }
  ];
  const picked = pickBest('베이지,2숏', candidates, '2209');
  assert(picked?.barcode === 'YUNG', 'C1: no-version 2209 → 융기모');
  assert(pickBest('코듀ver,블랙,1숏', candidates, '2209')?.barcode === 'CORD', 'C2: explicit 코듀');
}

// --- C2. 2209 겨울 메인: 옵션에 버전 표기 없음(상품명에만 융기모) vs 노기모ver ---
{
  const candidates = [
    {
      barcode: 'B-10207420067',
      optionName: '2209 노기모ver,아이보리,1,기본',
      code: '2209',
      productName: '여름 노기모 팬츠'
    },
    {
      barcode: 'B-YUNG-IVORY',
      optionName: '아이보리,1,기본',
      code: '2209',
      productName: '빅사이즈 겨울 팬츠 융기모 팬츠'
    },
    {
      barcode: 'B-YUNG-PLAIN',
      optionName: '2209,아이보리,1,기본',
      code: '2209',
      productName: '후끈 융기모 밴딩'
    }
  ];
  const picked = pickBest('아이보리,1기본', candidates, '2209');
  assert(picked?.barcode !== 'B-10207420067', 'C2a: must not pick 노기모ver');
  assert(
    picked?.barcode === 'B-YUNG-IVORY' || picked?.barcode === 'B-YUNG-PLAIN',
    'C2b: unlabeled/융기모 productName wins'
  );

  const gray = pickBest('그레이,2숏', [
    { barcode: 'NOGI-G', optionName: '2209 노기모ver,그레이,2,숏', code: '2209', productName: '노기모' },
    { barcode: 'YUNG-G', optionName: '그레이,2,숏', code: '2209', productName: '겨울 융기모 팬츠' }
  ], '2209');
  assert(gray?.barcode === 'YUNG-G', 'C2c: 그레이,2숏 → 융기모(미표기) not 노기모');
}

// --- D. 6808 기본 버전 = 양기모 ---
{
  const candidates = [
    { barcode: 'YANG-M', optionName: '양기모,블랙,M', code: '6808' },
    { barcode: 'YANG-XL', optionName: '양기모,블랙,XL', code: '6808' },
    { barcode: 'YANG-2XL', optionName: '양기모,블랙,2XL', code: '6808' }
  ];
  const picked = pickBest('블랙,XL', candidates, '6808');
  assert(picked?.barcode === 'YANG-XL', 'D1: no-version 6808 → 양기모 + XL');
  assert(pickBest('양기모,블랙,2XL', candidates, '6808')?.barcode === 'YANG-2XL', 'D2: explicit 2XL');
}

// --- E. 김영경 케이스: XL이 2XL로 가면 안 됨 ---
{
  const candidates = [
    { barcode: 'B-10246820051', optionName: '6808/911PT/1007 양기모,블랙,2XL', code: '6808' },
    { barcode: 'B-10246820050', optionName: '6808/911PT/1007 양기모,블랙,XL', code: '6808' }
  ];
  const picked = pickBest('양기모,블랙,XL', candidates, '6808');
  assert(picked?.barcode === 'B-10246820050', 'E1: 김영경 XL → XL barcode');
}

// --- F. 블루네이비 ≠ 네이비그린 ---
{
  assert(parseColors('블루네이비').includes('블루네이비'), 'F1: parse 블루네이비');
  assert(!parseColors('블루네이비').includes('네이비'), 'F2: 블루네이비 must not also be 네이비 alone');
  assert(parseColors('네이비그린').includes('네이비그린'), 'F3: parse 네이비그린');
  const picked = pickBest('블루네이비', [
    { barcode: 'WRONG', optionName: '8116 네이비그린', code: '8116', productName: '8116' },
    { barcode: 'RIGHT', optionName: '8116 블루네이비', code: '8116', productName: '8116' }
  ], '8116');
  assert(picked?.barcode === 'RIGHT', 'F4: 블루네이비 → 블루네이비 barcode');
}

// --- G. 실제 표시 형식: optionName = '노기모ver,아이보리,1,기본' (purchaseName 따로 2209) ---
{
  const candidates = [
    {
      barcode: 'B-10207420067',
      optionName: '노기모ver,아이보리,1,기본',
      code: '2209',
      productName: '여름',
      purchaseName: '2209'
    },
    {
      barcode: 'B-YUNG',
      optionName: '융기모ver,아이보리,1,기본',
      code: '2209',
      productName: '겨울 융기모',
      purchaseName: '2209'
    },
    {
      barcode: 'B-PLAIN',
      optionName: '아이보리,1,기본',
      code: '2209',
      productName: '겨울 융기모 팬츠',
      purchaseName: '2209'
    }
  ];
  const picked = pickBest('아이보리,1기본', candidates, '2209');
  assert(picked?.barcode !== 'B-10207420067', 'G1: must not pick 노기모ver display format');
  assert(picked?.barcode === 'B-YUNG' || picked?.barcode === 'B-PLAIN', 'G2: 융기모/미표기');

  // 노기모만 있으면 매칭 실패 (오매칭 유지 금지)
  const onlyNogi = pickBest('아이보리,1기본', [candidates[0]], '2209');
  assert(onlyNogi === null, 'G3: only 노기모 → null (clear barcode)');

  // 반품에 노기모 명시 시에는 허용
  const explicit = pickBest('노기모ver,아이보리,3기본', [candidates[0]], '2209');
  assert(explicit?.barcode === 'B-10207420067', 'G4: explicit 노기모ver still matches');
}

// --- H. 좁은 노기모 리스팅만 있을 때 → 패밀리(사입 2209 융기모)로 복구 ---
{
  const narrowNogi = [
    {
      barcode: 'B-NOGI',
      optionName: '노기모ver,아이보리,1,기본',
      code: 'zz-nogi',
      productName: '[노기모ver추가] 팬츠',
      purchaseName: '2209'
    }
  ];
  const allProducts = [
    ...narrowNogi,
    {
      barcode: 'B-YUNG-REAL',
      optionName: '아이보리,1,기본',
      code: '2209',
      productName: '융기모 팬츠 빅사이즈 겨울',
      purchaseName: '2209'
    },
    {
      barcode: 'B-YUNG-VER',
      optionName: '융기모ver,아이보리,1,기본',
      code: '2209',
      productName: '융기모 팬츠',
      purchaseName: '2209'
    }
  ];
  // 좁은 풀만이면 null
  assert(pickBest('아이보리,1기본', narrowNogi, '2209') === null, 'H1: narrow 노기모 only → null');
  // 패밀리 풀이면 융기모
  const familyPick = pickBest('아이보리,1기본', allProducts, '2209');
  assert(familyPick?.barcode !== 'B-NOGI', 'H2: family must not be 노기모');
  assert(
    familyPick?.barcode === 'B-YUNG-VER' || familyPick?.barcode === 'B-YUNG-REAL',
    'H3: family picks 융기모'
  );
}

// --- I. 롱 기장 + 색상 하드 게이트 ---
{
  assert(scoreOption('블랙,1롱', '블랙,1,롱', '2209') >= 50, 'I1: 1롱 matches 1,롱');
  assert(scoreOption('블랙,2롱', '블랙,2,롱', '2209') >= 50, 'I2: 2롱 matches 2,롱');
  // 색 다른데 사이즈만 같다고 고르면 안 됨
  const bad = pickBest('그레이,2숏', [
    { barcode: 'BLACK', optionName: '블랙,2,롱', code: '2209', productName: '융기모 팬츠', purchaseName: '2209' }
  ], '2209');
  assert(bad === null || bad.barcode !== 'BLACK', 'I3: gray must not pick black');

  const longPick = pickBest('블랙,1롱', [
    { barcode: 'NOGI-L', optionName: '노기모ver,블랙,1,롱', code: '2209', purchaseName: '2209' },
    { barcode: 'YUNG-L', optionName: '블랙,1,롱', code: '2209', productName: '융기모 팬츠 겨울', purchaseName: '2209' }
  ], '2209');
  assert(longPick?.barcode === 'YUNG-L', 'I4: 롱 → 융기모 unlabeled not 노기모');
}

console.log('All option-matching rule scenarios passed (size gate + 2209/6808 defaults + colors).');
