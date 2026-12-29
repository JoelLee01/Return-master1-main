const DEFAULT_API_URL = 'https://openapi.zigzag.kr/1/graphql';

export interface ZigzagEnv {
  accessKey: string;
  secretKey: string;
  apiUrl: string;
}

function usable(value?: string | null): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (/^(your-.*|<.*>|changeme|xxx+|TODO|replace-with-.*)$/i.test(trimmed)) return '';
  return trimmed;
}

export function readZigzagEnv(env: NodeJS.ProcessEnv = process.env): ZigzagEnv {
  const accessKey = usable(env.ZIGZAG_ACCESS_KEY);
  const secretKey = usable(env.ZIGZAG_SECRET_KEY);
  const apiUrl = usable(env.ZIGZAG_API_URL) || DEFAULT_API_URL;
  if (!accessKey || !secretKey) {
    throw new Error('지그재그 인증정보가 .env.local에 없습니다. ZIGZAG_ACCESS_KEY와 ZIGZAG_SECRET_KEY를 설정하세요.');
  }
  return { accessKey, secretKey, apiUrl };
}

export function zigzagEnvConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  try {
    readZigzagEnv(env);
    return true;
  } catch {
    return false;
  }
}
