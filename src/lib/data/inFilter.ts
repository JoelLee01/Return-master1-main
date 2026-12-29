/** PostgREST `.in()` 값은 URL 쿼리에 들어가 Warp/프록시 헤더 한도를 넘기기 쉽다. */
export const IN_FILTER_MAX_IDS = 12;
export const IN_FILTER_MAX_ENCODED_BYTES = 2500;

export function estimateInFilterUrlBytes(ids: string[]): number {
  const encoded = ids.map((id) => `"${encodeURIComponent(id)}"`).join(',');
  return `/rest/v1/returns?id=in.(${encoded})`.length;
}

export function chunkIdsForInFilter(ids: string[]): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];
  let bytes = 0;

  for (const id of ids) {
    const encoded = encodeURIComponent(id).length + 4;
    const wouldExceed =
      current.length >= IN_FILTER_MAX_IDS ||
      (current.length > 0 && bytes + encoded > IN_FILTER_MAX_ENCODED_BYTES);
    if (wouldExceed) {
      groups.push(current);
      current = [];
      bytes = 0;
    }
    current.push(id);
    bytes += encoded;
  }

  if (current.length > 0) groups.push(current);
  return groups;
}
