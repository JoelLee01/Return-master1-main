const FIRST_LOOKBACK_DAYS = 7;
const OVERLAP_DAYS = 3;
const MAX_LOOKBACK_DAYS = 31;

export function kstYmd(date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return Number(`${map.year}${map.month}${map.day}`);
}

export function collectWindow(
  lastSuccessSyncAt?: string | null,
  now = new Date()
): { from: number; to: number; lookbackDays: number } {
  const to = kstYmd(now);
  let lookbackDays = FIRST_LOOKBACK_DAYS;
  if (lastSuccessSyncAt) {
    const last = new Date(lastSuccessSyncAt);
    if (!Number.isNaN(last.getTime())) {
      const elapsedDays = Math.max(0, Math.ceil((now.getTime() - last.getTime()) / (24 * 60 * 60 * 1000)));
      lookbackDays = Math.min(MAX_LOOKBACK_DAYS, Math.max(OVERLAP_DAYS, elapsedDays + OVERLAP_DAYS));
    }
  }
  const fromDate = new Date(now.getTime() - (lookbackDays - 1) * 24 * 60 * 60 * 1000);
  return { from: kstYmd(fromDate), to, lookbackDays };
}
