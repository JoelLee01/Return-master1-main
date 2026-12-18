/**
 * 옵션 매칭 유틸
 * - (~55), (~66), (~77) 제거
 * - 버전/색상/사이즈/기장 그룹별 파싱 후 그룹 기준 매칭
 * - 문자 사이즈(S/M/L/XL/2XL) 하드 게이트
 * - 2209/6808 기본 버전 룰
 */

/** 매칭 시 무시할 괄호 패턴: (~55), (~66), (~77) */
const IGNORE_SIZE_BRACKETS = /\(\s*~?\s*55\s*\)|\(\s*~?\s*66\s*\)|\(\s*~?\s*77\s*\)/gi;

export function normalizeOptionForMatching(option: string): string {
  if (!option || typeof option !== 'string') return '';
  return option.replace(IGNORE_SIZE_BRACKETS, '').replace(/\s+/g, ' ').trim();
}

export interface OptionGroups {
  versions: string[];
  colors: string[];
  sizes: string[];
  lengths: string[];
  letterSizes: string[];
}

const VERSION_KEYWORDS = [
  '코듀ver', '코듀로이ver', '벨벳코듀로이ver', '니트지ver', '[없음]',
  '헤라니트', '요요융기모프릴스커트', '돌돌이원피스', '120셔츠ops', '유니벌ops',
  '양기모', '융기모', '노기모', '양기모ver', '융기모ver', '노기모ver'
];

/** 긴 색상명을 앞에 두어 '블루네이비'가 '네이비'로 잘못 잘리지 않게 함 */
const COLOR_KEYWORDS = [
  '크림아이보리', '차콜그레이', '네이비그린', '블루네이비', '아쿠아블루', '라이트민트', '다크그레이', '연그레이', '연핑크',
  '아이보리', '브라운', '블랙', '베이지', '그레이', '핑크', '밤색', '오트밀', '차콜',
  '네이비', '화이트', '레드', '블루', '그린', '옐로우', '퍼플', '오렌지', '카멜', '민트', '소라', '곤색',
  '연두', '회색', '검정', '메란지', '멜란지', '연겨자', '샌드', '타우프', '로즈', '라벤더', '코랄', '터콰이즈', '버건디', '마린', '올리브', '인디고', '골드', '실버'
];

const LENGTH_KEYWORDS = ['기본', '숏', '롱', '미니', '맥시', '기장'];

/**
 * 상품코드별 기본 버전 (반품 옵션에 노기모/코듀가 없을 때 적용)
 * - 2209: 니트지ver (= 셀메이트에서 버전 표기 없는 옵션: "블랙,3,기본")
 * - 6808: 양기모
 */
export const DEFAULT_VERSION_BY_PRODUCT_CODE: Record<string, string> = {
  '2209': '니트지',
  '6808': '양기모'
};

/** 2209에서 기본(니트지)로 취급하는 버전 — 노기모/코듀만 특수 버전 */
export function is2209DefaultVersionToken(version: string): boolean {
  const n = normalizeVersionToken(version).replace(/[\[\]]/g, '');
  if (!n || n === '없음' || n === 'none') return true;
  if (n === '니트지' || n.includes('니트지')) return true;
  // 상품명 마케팅용 융기모 표기는 기본 라인과 동일 취급(옵션에 노기모/코듀 없을 때)
  if (n === '융기모' || n.includes('융기모')) return true;
  return false;
}

/** 문자 사이즈 정규화: xxl → 2xl */
export function normalizeLetterSize(size: string | null | undefined): string | null {
  if (!size) return null;
  const s = size.toLowerCase().replace(/\s/g, '');
  if (s === 'xxl' || s === '2xl') return '2xl';
  if (s === 'xl' || s === 'l' || s === 'm' || s === 's') return s;
  return null;
}

/**
 * 옵션에서 문자 사이즈 추출 (2XL을 XL보다 먼저 인식)
 * "양기모,블랙,2XL" / "블랙,XL" / "차콜,M"
 */
export function extractLetterSize(optionText: string): string | null {
  if (!optionText) return null;
  const parts = optionText
    .toLowerCase()
    .replace(/\s/g, '')
    .split(/[,\/\-]+/)
    .map((p) => p.replace(/\.+$/, ''))
    .filter(Boolean);

  for (const part of parts) {
    // 토큰 전체가 사이즈인 경우만 (2xl이 xl에 부분일치하지 않도록)
    if (part === '2xl' || part === 'xxl') return '2xl';
    if (part === 'xl') return 'xl';
    if (part === 'l') return 'l';
    if (part === 'm') return 'm';
    if (part === 's') return 's';
  }

  // 끝에 붙은 형태: "...블랙2xl" 등은 드묾 — 콤마 구분 옵션 위주
  const trailing = optionText.toLowerCase().replace(/\s/g, '').match(/(?:^|[,\/\-])(2xl|xxl|xl|l|m|s)(?:$|[,\/\-\.])/);
  return trailing ? normalizeLetterSize(trailing[1]) : null;
}

export function letterSizesConflict(a: string | null, b: string | null): boolean {
  const na = normalizeLetterSize(a);
  const nb = normalizeLetterSize(b);
  if (!na || !nb) return false;
  return na !== nb;
}

/** 버전 문자열 정규화: "양기모ver." → "양기모" */
export function normalizeVersionToken(version: string): string {
  return (version || '')
    .toLowerCase()
    .replace(/\.+$/g, '')
    .replace(/\s+/g, '')
    .replace(/ver$/i, '')
    .trim();
}

export function versionsCompatible(returnVersions: string[], productVersions: string[]): boolean {
  if (returnVersions.length === 0) return true;
  if (productVersions.length === 0) return false;
  const pSet = new Set(productVersions.map(normalizeVersionToken));
  return returnVersions.some((rv) => {
    const n = normalizeVersionToken(rv);
    if (!n) return false;
    for (const pv of pSet) {
      if (!pv) continue;
      if (pv === n || pv.includes(n) || n.includes(pv)) return true;
    }
    return false;
  });
}

/**
 * 상품코드/상품명/사입명/옵션에서 2209·6808 계열 코드 추출
 * - 숫자 코드 2209/6808
 * - 지그재그 상품명만 오는 경우: "융기모 팬츠…", "[노기모ver추가]…" → 2209
 */
export function detectSpecialProductCode(...hints: Array<string | undefined | null>): string | null {
  const joined = hints.filter(Boolean).join(' ').toLowerCase();
  if (!joined) return null;
  if (joined.includes('2209')) return '2209';
  if (joined.includes('6808')) return '6808';
  // 코드 없이 상품명만 있는 2209 계열 (겨울 융기모 / 여름 노기모 리스팅)
  if (/노기모/.test(joined)) return '2209';
  if (/융기모/.test(joined) && /팬츠|와이드|조거|밴딩|키작녀/.test(joined)) return '2209';
  return null;
}

type FamilyProductFields = {
  optionName?: string;
  productName?: string;
  purchaseName?: string;
  customProductCode?: string;
  zigzagProductCode?: string;
  barcode?: string;
};

/** 2209/6808 셀메이트 후보 전체 (마켓 리스팅 코드로 잘린 풀 복구용) */
export function collectSpecialFamilyProducts<T extends FamilyProductFields>(
  products: T[],
  code: '2209' | '6808'
): T[] {
  return products.filter((p) => {
    if (!(p.optionName || '').trim()) return false;
    const blob = [
      p.purchaseName,
      p.productName,
      p.optionName,
      p.customProductCode,
      p.zigzagProductCode
    ]
      .filter(Boolean)
      .join(' ');
    if (code === '6808') return blob.includes('6808');
    // 2209: 사입명/코드/옵션 버전 키워드
    if (blob.includes('2209')) return true;
    if (/융기모|노기모|코듀/.test(p.optionName || '')) return true;
    if (/융기모|노기모/.test(blob) && /팬츠|와이드|조거|밴딩|키작녀/.test(blob)) return true;
    return false;
  });
}

/** 반품 옵션과 색·사이즈·기장이 맞는 셀메이트 후보 (사입명 누락 대비) */
export function collectProductsMatchingOptionShape<T extends FamilyProductFields>(
  products: T[],
  returnOption: string
): T[] {
  const r = parseOptionGroups(returnOption);
  if (r.colors.length === 0 && r.sizes.length === 0) return [];

  return products.filter((p) => {
    const opt = (p.optionName || '').trim();
    if (!opt) return false;
    const pg = parseOptionGroups(opt);
    if (r.colors.length > 0) {
      if (!pg.colors.length) return false;
      if (!r.colors.some((c) => pg.colors.some((pc) => pc.toLowerCase() === c.toLowerCase()))) return false;
    }
    if (r.sizes.length > 0) {
      if (!pg.sizes.length) return false;
      if (!r.sizes.some((s) => pg.sizes.includes(s))) return false;
    }
    if (r.lengths.length > 0 && pg.lengths.length > 0) {
      if (!r.lengths.some((l) => pg.lengths.some((pl) => pl.toLowerCase() === l.toLowerCase()))) return false;
    }
    return true;
  });
}

/**
 * 좁은 후보에서 실패하면 2209/6808 패밀리 풀 → 옵션형상 풀로 재시도.
 * (노기모 리스팅 코드만 있을 때 융기모/롱 사입 바코드를 찾기 위함)
 */
export function pickBestWithFamilyFallback<T extends FamilyProductFields & { barcode?: string }>(
  returnOption: string,
  narrowCandidates: T[],
  allProducts: T[],
  options?: {
    minScore?: number;
    productCodeHint?: string;
    returnProductName?: string;
    returnPurchaseName?: string;
  }
): { candidate: T; score: number } | null {
  const familyCode =
    detectSpecialProductCode(
      options?.productCodeHint,
      options?.returnProductName,
      options?.returnPurchaseName,
      returnOption,
      ...narrowCandidates.flatMap((c) => [c.purchaseName, c.productName, c.optionName, c.customProductCode])
    ) || null;

  const hintOpts = {
    minScore: options?.minScore ?? 50,
    productCodeHint: familyCode || options?.productCodeHint,
    returnProductName: options?.returnProductName,
    returnPurchaseName: options?.returnPurchaseName
  };

  const tryPick = (pool: T[]) =>
    returnOption && pool.length
      ? pickBestOptionCandidate(returnOption, pool, hintOpts)
      : null;

  const first = tryPick(narrowCandidates);
  if (first) return first;

  if (familyCode === '2209' || familyCode === '6808') {
    const family = collectSpecialFamilyProducts(allProducts, familyCode);
    const familyHit = tryPick(family);
    if (familyHit) return familyHit;

    // 사입명 누락 시 색·사이즈·기장(롱/숏/기본)이 같은 후보 (노기모/코듀 옵션 제외)
    const shapePool = collectProductsMatchingOptionShape(allProducts, returnOption);
    const shapeDefault = filterCandidatesForDefaultVersion(returnOption, shapePool, {
      productCodeHint: familyCode,
      returnProductName: options?.returnProductName,
      returnPurchaseName: options?.returnPurchaseName
    });
    const shapeHit = tryPick(shapeDefault);
    if (shapeHit) return shapeHit;
  }

  return null;
}

/**
 * 반품 옵션에 버전이 없을 때 상품코드별 기본 버전을 주입한 유효 버전 목록
 */
export function resolveEffectiveVersions(
  option: string,
  context?: { productCode?: string; productName?: string; purchaseName?: string }
): string[] {
  const groups = parseOptionGroups(option);
  if (groups.versions.length > 0) {
    return groups.versions;
  }

  const code =
    detectSpecialProductCode(
      context?.productCode,
      context?.productName,
      context?.purchaseName,
      option
    ) || null;

  if (code && DEFAULT_VERSION_BY_PRODUCT_CODE[code]) {
    return [DEFAULT_VERSION_BY_PRODUCT_CODE[code]];
  }
  return [];
}

/**
 * 상품 옵션이 기본 버전 룰과 맞는지
 * - 2209: 옵션에 노기모/코듀가 없으면 기본(니트지). 셀메이트 표기 "블랙,3,기본" = 니트지ver
 *   ※ 상품명 마케팅 문구의 노기모/융기모는 무시 — 옵션명만 본다
 * - 6808: 양기모
 */
function isPlaceholderVersion(version: string): boolean {
  const n = normalizeVersionToken(version).replace(/[\[\]]/g, '');
  return !n || n === '없음' || n === 'none';
}

export function productSatisfiesDefaultVersion(
  productOption: string,
  productCode: string | null,
  _productName?: string | null
): boolean {
  if (!productCode || !DEFAULT_VERSION_BY_PRODUCT_CODE[productCode]) return true;

  // 2209: 옵션 문자열에 노기모/코듀만 없으면 기본(니트지) 라인
  if (productCode === '2209') {
    const opt = (productOption || '').toLowerCase();
    if (/노기모/.test(opt)) return false;
    if (/코듀/.test(opt)) return false;
    return true;
  }

  const defaultVer = DEFAULT_VERSION_BY_PRODUCT_CODE[productCode];
  const pVersions = parseOptionGroups(productOption).versions.map(normalizeVersionToken);
  const def = normalizeVersionToken(defaultVer);

  if (pVersions.length > 0) {
    if (pVersions.every(isPlaceholderVersion)) return true;
    const meaningful = pVersions.filter((pv) => !isPlaceholderVersion(pv));
    if (meaningful.length === 0) return true;
    return meaningful.some((pv) => pv === def || pv.includes(def) || def.includes(pv));
  }

  const lower = (productOption || '').toLowerCase().replace(/\s/g, '');
  return lower.includes(def);
}

/**
 * 옵션 문자열을 버전/색상/사이즈/기장 그룹으로 파싱
 */
export function parseOptionGroups(option: string): OptionGroups {
  const result: OptionGroups = { versions: [], colors: [], sizes: [], lengths: [], letterSizes: [] };
  if (!option || typeof option !== 'string') return result;

  const normalized = normalizeOptionForMatching(option);
  const lower = normalized.toLowerCase();
  const parts = normalized.split(/[,/\-\s]+/).map(p => p.trim().replace(/\.+$/, '')).filter(Boolean);

  for (const part of parts) {
    const p = part.toLowerCase();
    if (!p) continue;

    // 문자 사이즈 (2xl을 xl보다 먼저)
    if (p === '2xl' || p === 'xxl' || p === 'xl' || p === 'l' || p === 'm' || p === 's') {
      const letter = normalizeLetterSize(p);
      if (letter && !result.letterSizes.includes(letter)) result.letterSizes.push(letter);
      continue;
    }

    // 버전 (코듀ver, [없음], *ver, *ops, 양기모/융기모/노기모 등)
    if (
      /ver\s*$|ops\s*$|^\[없음\]$/i.test(p) ||
      VERSION_KEYWORDS.some(v => p.includes(v.toLowerCase()))
    ) {
      const ver = part.trim();
      if (ver && !result.versions.includes(ver)) result.versions.push(ver);
      continue;
    }

    // 기장 (숏, 기본, 롱 등) - "2숏", "3기본" 형태에서도 추출
    const lengthMatch = p.match(new RegExp(`(${LENGTH_KEYWORDS.join('|')})`, 'i'));
    if (lengthMatch) {
      const len = lengthMatch[1];
      if (!result.lengths.includes(len)) result.lengths.push(len);
    }
    if (LENGTH_KEYWORDS.some(l => p === l.toLowerCase())) {
      if (!result.lengths.includes(part.trim())) result.lengths.push(part.trim());
      continue;
    }

    // 사이즈 숫자 (1, 2, 3 또는 1숏->1, 2기본->2)
    const numMatch = p.match(/^(\d+)(숏|기본|롱)?$/);
    if (numMatch) {
      const num = numMatch[1];
      if (!result.sizes.includes(num)) result.sizes.push(num);
      if (numMatch[2] && !result.lengths.includes(numMatch[2])) result.lengths.push(numMatch[2]);
      continue;
    }
    if (/^\d+$/.test(p)) {
      if (!result.sizes.includes(p)) result.sizes.push(p);
      continue;
    }

    // 색상 (긴 키워드 우선 — COLOR_KEYWORDS 앞쪽)
    const colorFound = COLOR_KEYWORDS.find(c => p === c.toLowerCase() || p.includes(c.toLowerCase()));
    if (colorFound) {
      if (!result.colors.some(c => c.toLowerCase() === colorFound.toLowerCase())) result.colors.push(colorFound);
      continue;
    }

    // 버전 패턴 (앞에서 안 걸린 *ver 등)
    if (/ver|ops/i.test(p) && !result.versions.some(v => v.toLowerCase() === p)) {
      result.versions.push(part.trim());
    }
  }

  // 전체 문자열에서 색상/버전 추가 검사 (연결된 경우 예: 코듀ver블랙)
  for (const color of COLOR_KEYWORDS) {
    const cl = color.toLowerCase();
    if (!lower.includes(cl)) continue;
    // 이미 더 긴 색상이 포함하면 짧은 색상(네이비 ⊂ 네이비그린) 추가 안 함
    if (result.colors.some(c => {
      const existing = c.toLowerCase();
      return existing === cl || existing.includes(cl);
    })) continue;
    result.colors.push(color);
  }
  for (const ver of VERSION_KEYWORDS) {
    if (lower.includes(ver.toLowerCase()) && !result.versions.some(v => v.toLowerCase() === ver.toLowerCase())) {
      result.versions.push(ver);
    }
  }

  // 문자 사이즈 보강
  const letter = extractLetterSize(normalized);
  if (letter && !result.letterSizes.includes(letter)) result.letterSizes.push(letter);

  return result;
}

/** 버전 키워드 중 '코듀'(코듀로이) 계열 여부 */
function hasCoduyVersion(versions: string[]): boolean {
  return versions.some(v => /코듀|코듀로이/i.test(v));
}

export interface OptionMatchContext {
  productCode?: string;
  productName?: string;
  purchaseName?: string;
}

/**
 * 그룹 기준 옵션 매칭 점수 (0~100)
 * - 문자 사이즈 불일치 시 0
 * - 2209/6808: 버전 없으면 기본 버전 적용 후 상품 버전과 비교
 */
export function optionMatchScoreByGroups(
  returnOption: string,
  productOption: string,
  context?: OptionMatchContext
): number {
  const r = parseOptionGroups(returnOption);
  const p = parseOptionGroups(productOption);

  // 문자 사이즈 하드 게이트 (XL vs 2XL 등)
  const returnLetter = r.letterSizes[0] || extractLetterSize(returnOption);
  const productLetter = p.letterSizes[0] || extractLetterSize(productOption);
  if (letterSizesConflict(returnLetter, productLetter)) {
    return 0;
  }

  const code =
    detectSpecialProductCode(
      context?.productCode,
      context?.productName,
      context?.purchaseName,
      returnOption,
      productOption
    );

  // 2209: 니트지ver만 있거나 버전 없음 → 기본 라인(플레인 옵션). 노기모/코듀만 특수.
  const returnAsksSpecial2209 =
    code === '2209' && r.versions.some((v) => /노기모|코듀/i.test(v));
  const returnUsesDefaultVersion =
    !!code &&
    !!DEFAULT_VERSION_BY_PRODUCT_CODE[code] &&
    (r.versions.length === 0 ||
      (code === '2209' && !returnAsksSpecial2209 && r.versions.every((v) => is2209DefaultVersionToken(v))));

  // 반품 버전 유효값 (기본 버전이면 니트지/양기모 주입)
  const effectiveReturnVersions = returnUsesDefaultVersion
    ? resolveEffectiveVersions(
        // 니트지ver 등은 기본으로 취급해 버전 비운 뒤 주입
        returnAsksSpecial2209 ? returnOption : returnOption.replace(/니트지\s*ver\.?/gi, ''),
        {
          productCode: code || context?.productCode,
          productName: context?.productName,
          purchaseName: context?.purchaseName
        }
      )
    : r.versions.length > 0
      ? r.versions
      : resolveEffectiveVersions(returnOption, {
          productCode: code || context?.productCode,
          productName: context?.productName,
          purchaseName: context?.purchaseName
        });

  // 기본 버전 룰: 노기모/코듀 상품 제외
  const returnHadNoVersion = returnUsesDefaultVersion;
  if (returnHadNoVersion && code && DEFAULT_VERSION_BY_PRODUCT_CODE[code]) {
    if (!productSatisfiesDefaultVersion(productOption, code, context?.productName)) {
      return 0;
    }
  } else if (effectiveReturnVersions.length > 0) {
    // 반품에 버전이 있거나 주입된 경우, 상품 버전과 호환 필수
    const productVersions =
      p.versions.length > 0
        ? p.versions
        : resolveEffectiveVersions(productOption, {
            productCode: code || context?.productCode,
            productName: context?.productName,
            purchaseName: context?.purchaseName
          });
    if (!versionsCompatible(effectiveReturnVersions, productVersions)) {
      // 코듀 계열 명시적 불일치는 기존과 같이 0
      if (hasCoduyVersion(effectiveReturnVersions) || hasCoduyVersion(productVersions) || productVersions.length > 0) {
        return 0;
      }
    }
  }

  // 베이지2기본 ↔ 베이지2기본, 코듀ver베이지2기본 ↔ 코듀ver베이지2기본 만 매칭. 버전 불일치 시 0점.
  const returnHasCoduy = hasCoduyVersion(effectiveReturnVersions.length ? effectiveReturnVersions : r.versions);
  const productHasCoduy = hasCoduyVersion(p.versions);
  if (returnHasCoduy !== productHasCoduy) {
    return 0;
  }

  let matchedGroups = 0;
  let totalGroups = 0;

  const rVersionsForScore = effectiveReturnVersions;
  if (rVersionsForScore.length > 0 || p.versions.length > 0) {
    totalGroups++;
    if (versionsCompatible(rVersionsForScore, p.versions.length > 0 ? p.versions : rVersionsForScore)) {
      // 상품에 버전 파싱이 없어도 기본 버전 만족 시 통과
      if (p.versions.length > 0 || (code && productSatisfiesDefaultVersion(productOption, code, context?.productName))) {
        matchedGroups++;
      } else if (rVersionsForScore.length === 0) {
        matchedGroups++;
      }
    } else if (
      returnHadNoVersion &&
      code &&
      DEFAULT_VERSION_BY_PRODUCT_CODE[code] &&
      productSatisfiesDefaultVersion(productOption, code, context?.productName)
    ) {
      matchedGroups++;
    }
  }

  // 색상/숫자사이즈/기장: 둘 다 있는데 불일치면 즉시 0 (그레이→블랙 오매칭 방지)
  if (r.colors.length > 0 && p.colors.length > 0) {
    const pColorSet = new Set(p.colors.map(c => c.toLowerCase()));
    if (!r.colors.some(rc => pColorSet.has(rc.toLowerCase()))) return 0;
  }
  if (r.sizes.length > 0 && p.sizes.length > 0) {
    const pSizeSet = new Set(p.sizes.map(s => s.toLowerCase()));
    if (!r.sizes.some(rs => pSizeSet.has(rs.toLowerCase()))) return 0;
  }
  if (r.lengths.length > 0 && p.lengths.length > 0) {
    const pLenSet = new Set(p.lengths.map(l => l.toLowerCase()));
    if (!r.lengths.some(rl => pLenSet.has(rl.toLowerCase()))) return 0;
  }

  if (r.colors.length > 0 || p.colors.length > 0) {
    totalGroups++;
    const pColorSet = new Set(p.colors.map(c => c.toLowerCase()));
    const colorMatch =
      r.colors.length === 0 ||
      r.colors.some(rc => pColorSet.has(rc.toLowerCase()));
    if (colorMatch) matchedGroups++;
  }

  if (r.sizes.length > 0 || p.sizes.length > 0) {
    totalGroups++;
    const pSizeSet = new Set(p.sizes.map(s => s.toLowerCase()));
    const sizeMatch = r.sizes.length === 0 || r.sizes.some(rs => pSizeSet.has(rs.toLowerCase()));
    if (sizeMatch) matchedGroups++;
  }

  if (r.lengths.length > 0 || p.lengths.length > 0) {
    totalGroups++;
    const pLenSet = new Set(p.lengths.map(l => l.toLowerCase()));
    const lenMatch = r.lengths.length === 0 || r.lengths.some(rl => pLenSet.has(rl.toLowerCase()));
    if (lenMatch) matchedGroups++;
  }

  // 문자 사이즈도 그룹으로 가산 (둘 다 있을 때만)
  if (returnLetter && productLetter) {
    totalGroups++;
    if (!letterSizesConflict(returnLetter, productLetter)) matchedGroups++;
  }

  if (totalGroups === 0) return 0;
  return Math.round((matchedGroups / totalGroups) * 100);
}

function isLetterSizePart(part: string): boolean {
  return /^(2xl|xxl|xl|l|m|s)$/i.test((part || '').trim());
}

/**
 * 콤마(,) 기준으로 옵션을 파트(ver, 컬러, 사이즈)로 나누어 동일 인덱스 텍스트 매칭 점수 (0~100)
 * 6808 등 최종 바코드 선택 시 "가장 동일한 옵션" 고르기용
 * - 사이즈 파트는 includes 금지 (xl ⊂ 2xl 오매칭 방지)
 */
export function optionScoreByCommaParts(returnOption: string, productOption: string): number {
  const r = (returnOption || '').split(',').map(p => p.trim().toLowerCase().replace(/\.+$/, '')).filter(Boolean);
  const p = (productOption || '').split(',').map(p => p.trim().toLowerCase().replace(/\.+$/, '')).filter(Boolean);
  if (r.length === 0 && p.length === 0) return 100;
  if (r.length === 0 || p.length === 0) return 0;

  // 사이즈 하드 게이트
  if (letterSizesConflict(extractLetterSize(returnOption), extractLetterSize(productOption))) {
    return 0;
  }

  let matched = 0;
  const maxLen = Math.max(r.length, p.length);
  for (let i = 0; i < maxLen; i++) {
    const rPart = r[i] ?? '';
    const pPart = p[i] ?? '';
    if (!rPart && !pPart) {
      matched++;
      continue;
    }
    if (isLetterSizePart(rPart) || isLetterSizePart(pPart)) {
      const rs = normalizeLetterSize(rPart);
      const ps = normalizeLetterSize(pPart);
      if (rs && ps && rs === ps) matched++;
      continue;
    }
    if (rPart === pPart) {
      matched++;
      continue;
    }
    // 비사이즈만 부분일치 허용 (버전/색상 약칭)
    if (rPart && pPart && (rPart.includes(pPart) || pPart.includes(rPart))) {
      matched++;
    }
  }
  return Math.round((matched / maxLen) * 100);
}

/** 기본 버전 적합도 (동점 시 플레인/니트지 옵션 우선, 노기모 제외) */
function defaultVersionExplicitness(
  productOption: string,
  _productName: string | undefined,
  code: string | null
): number {
  if (!code || !DEFAULT_VERSION_BY_PRODUCT_CODE[code]) return 0;
  if (code === '2209') {
    const opt = productOption || '';
    if (/노기모|코듀/i.test(opt)) return -1;
    if (/니트지/i.test(opt)) return 2;
    // 셀메이트 기본: 버전 없는 "블랙,3,기본"
    if (parseOptionGroups(opt).versions.length === 0) return 2;
    return 1;
  }
  const def = normalizeVersionToken(DEFAULT_VERSION_BY_PRODUCT_CODE[code]);
  const versions = parseOptionGroups(productOption).versions.map(normalizeVersionToken);
  if (versions.some((v) => v === def || v.includes(def) || def.includes(v))) return 2;
  if ((productOption || '').toLowerCase().includes(def)) return 1;
  return 0;
}

/**
 * 반품 옵션에 버전이 없을 때 2209/6808 기본 버전을 만족하는 후보만 남김.
 * (노기모/코듀 등을 includes 경로로 다시 고르지 못하게 사전 필터)
 */
function returnAsksSpecialVersion(returnOption: string, code: string | null): boolean {
  if (!code) return false;
  const versions = parseOptionGroups(returnOption).versions;
  if (code === '2209') return versions.some((v) => /노기모|코듀/i.test(v));
  return false;
}

export function filterCandidatesForDefaultVersion<T extends {
  optionName?: string;
  productName?: string;
  purchaseName?: string;
  customProductCode?: string;
}>(
  returnOption: string,
  candidates: T[],
  options?: {
    productCodeHint?: string;
    returnProductName?: string;
    returnPurchaseName?: string;
  }
): T[] {
  if (!candidates.length) return candidates;

  const code =
    detectSpecialProductCode(
      options?.productCodeHint,
      options?.returnProductName,
      options?.returnPurchaseName,
      returnOption,
      ...candidates.flatMap((c) => [c.customProductCode, c.productName, c.purchaseName, c.optionName])
    ) || null;

  if (!code || !DEFAULT_VERSION_BY_PRODUCT_CODE[code]) return candidates;
  // 노기모/코듀를 명시한 반품은 필터하지 않음
  if (returnAsksSpecialVersion(returnOption, code)) return candidates;

  return candidates.filter((c) =>
    productSatisfiesDefaultVersion(c.optionName || '', code, c.productName)
  );
}

/** 현재 매칭 상품이 반품 기본 버전 룰(니트지/플레인)을 깨는지 */
export function isWrongDefaultVersionMatch(
  returnOption: string,
  productOption: string,
  context?: OptionMatchContext
): boolean {
  const code = detectSpecialProductCode(
    context?.productCode,
    context?.productName,
    context?.purchaseName,
    returnOption,
    productOption
  );
  if (!code || !DEFAULT_VERSION_BY_PRODUCT_CODE[code]) return false;
  if (returnAsksSpecialVersion(returnOption, code)) return false;
  return !productSatisfiesDefaultVersion(productOption, code, context?.productName);
}

export function pickBestOptionCandidate<T extends {
  optionName?: string;
  customProductCode?: string;
  productName?: string;
  purchaseName?: string;
  barcode?: string;
}>(
  returnOption: string,
  candidates: T[],
  options?: {
    minScore?: number;
    productCodeHint?: string;
    /** 반품 상품명/사입명 — 2209 등 코드 감지용 */
    returnProductName?: string;
    returnPurchaseName?: string;
  }
): { candidate: T; score: number } | null {
  if (!candidates.length) return null;
  const minScore = options?.minScore ?? 50;

  // 버전 없는 2209/6808: 노기모·코듀 등 기본 버전 불일치 후보를 아예 제외
  const pool = filterCandidatesForDefaultVersion(returnOption, candidates, options);
  if (!pool.length) return null;

  const scored = pool.map((candidate) => {
    const opt = (candidate.optionName || '').trim();
    const codeHint =
      detectSpecialProductCode(
        options?.productCodeHint,
        options?.returnProductName,
        options?.returnPurchaseName,
        candidate.customProductCode,
        candidate.productName,
        candidate.purchaseName,
        returnOption,
        opt
      ) || options?.productCodeHint || candidate.customProductCode;
    const score = returnOption
      ? optionMatchScoreByGroups(returnOption, opt, {
          productCode: codeHint,
          productName: candidate.productName,
          purchaseName: candidate.purchaseName
        })
      : 0;
    const explicit = defaultVersionExplicitness(
      opt,
      candidate.productName,
      detectSpecialProductCode(codeHint, opt, candidate.productName, candidate.purchaseName)
    );
    return { candidate, score, explicit };
  });
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.explicit - a.explicit;
  });
  const best = scored[0];
  if (!best || best.score < minScore) return null;
  return { candidate: best.candidate, score: best.score };
}
