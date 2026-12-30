export const SEOUL_TIME_ZONE = 'Asia/Seoul';
export const AUTO_BACKUP_KEEP = 12;
export const AUTO_BACKUP_LAST_DATE_KEY = 'returnAutoBackupDate';

export function seoulDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SEOUL_TIME_ZONE }).format(now);
}

export function isFridaySeoul(now: Date = new Date()): boolean {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: SEOUL_TIME_ZONE,
    weekday: 'short',
  }).format(now) === 'Fri';
}

export function shouldAutoBackup(now: Date, lastBackupDate: string | null | undefined): boolean {
  if (!isFridaySeoul(now)) return false;
  return lastBackupDate !== seoulDateKey(now);
}

export function autoBackupFileName(now: Date = new Date()): string {
  return `반품데이터_자동백업_${seoulDateKey(now)}.json`;
}

export function backupNamesToDelete(names: string[], keep = AUTO_BACKUP_KEEP): string[] {
  const dated = names
    .map((name) => {
      const match = name.match(/(\d{4}-\d{2}-\d{2})/);
      return { name, date: match?.[1] || '' };
    })
    .filter((item) => item.date)
    .sort((left, right) => right.date.localeCompare(left.date));

  return dated.slice(keep).map((item) => item.name);
}

export function downloadJsonFile(fileName: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
