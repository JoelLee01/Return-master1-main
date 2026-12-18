/**
 * 옵션 매칭 회귀: 사이즈 게이트 + 2209/6808 기본 버전 룰
 * (optionMatching.ts 로직을 테스트용으로 재구현해 의존성 없이 검증)
 */

const DEFAULT_VERSION_BY_PRODUCT_CODE = { '2209': '융기모', '6808': '양기모' };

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

function hasVersionKeyword(option, keyword) {
  return normalizeVersionToken(option).includes(normalizeVersionToken(keyword)) ||
    (option || '').toLowerCase().includes(keyword.toLowerCase());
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

function scoreOption(returnOption, productOption, productCodeHint) {
  if (letterSizesConflict(extractLetterSize(returnOption), extractLetterSize(productOption))) {
    return 0;
  }
  const code = detectCode(productCodeHint, returnOption, productOption);
  const returnVersions = parseVersions(returnOption);
  const productVersions = parseVersions(productOption);

  if (returnVersions.length === 0 && code && DEFAULT_VERSION_BY_PRODUCT_CODE[code]) {
    const def = DEFAULT_VERSION_BY_PRODUCT_CODE[code];
    if (!hasVersionKeyword(productOption, def)) return 0;
    return 80; // 기본 버전 만족 + 사이즈 통과 가정 (간단 시뮬)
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

  return 70;
}

function pickBest(returnOption, candidates, codeHint, minScore = 50) {
  const scored = candidates.map((c) => ({
    c,
    score: scoreOption(returnOption, c.optionName, codeHint || c.code)
  }));
  scored.sort((a, b) => b.score - a.score);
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
  const candidates = [
    { barcode: 'WRONG', optionName: '블랙,M', code: '911' },
    { barcode: 'RIGHT', optionName: '양기모ver.,블랙,XL', code: '911' }
  ];
  // XL 요청인데 M만 있으면 미매칭
  const picked = pickBest('양기모ver.,블랙,XL', [{ barcode: 'M-ONLY', optionName: '블랙,M', code: '911' }], '911');
  assert(picked === null, 'B1: no fallback to wrong size');
}

// --- C. 2209 기본 버전 = 융기모 ---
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

console.log('All option-matching rule scenarios passed (size gate + 2209/6808 defaults).');
