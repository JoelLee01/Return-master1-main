const PRODUCTION_ORIGIN = 'https://return-master1-main.vercel.app';

export function allowedAgentOrigins(): string[] {
  const origins = new Set<string>([
    PRODUCTION_ORIGIN,
    'http://localhost:3002',
    'http://127.0.0.1:3002',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  for (const extra of (process.env.RETURNMASTER_UI_ORIGINS || '').split(',')) {
    const origin = extra.trim().replace(/\/$/, '');
    if (origin) origins.add(origin);
  }
  return [...origins];
}

export function isAllowedAgentOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/$/, '');
  if (allowedAgentOrigins().includes(normalized)) return true;
  return /^https:\/\/return-master1-main[a-z0-9-]*\.vercel\.app$/i.test(normalized);
}
