/** Slice by Unicode code points so emoji surrogate pairs are not split. */
export function sliceByCodePoint(value: string, max: number): string {
  return Array.from(value || '').slice(0, Math.max(0, max)).join('');
}

export function hasUnpairedSurrogates(value: string): boolean {
  if (!value) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

export function stripUnpairedSurrogates(value: string): string {
  let output = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        output += value[index] + value[index + 1];
        index += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) continue;
    output += value[index];
  }
  return output;
}

export function encodeLegacyId(originalId: string): string {
  return JSON.stringify(originalId).slice(1, -1);
}

export function containsUnpairedSurrogatesDeep(value: unknown): boolean {
  if (typeof value === 'string') return hasUnpairedSurrogates(value);
  if (Array.isArray(value)) return value.some(containsUnpairedSurrogatesDeep);
  if (value && typeof value === 'object') {
    return Object.values(value).some(containsUnpairedSurrogatesDeep);
  }
  return false;
}
