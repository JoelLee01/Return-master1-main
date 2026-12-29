import { createHmac } from 'crypto';

export function normalizeGraphqlQuery(query: string): string {
  return String(query).replace(/\s+/g, ' ').trim();
}

export function signZigzagQuery(secretKey: string, query: string, signedDate: string): string {
  const message = `${signedDate}.${normalizeGraphqlQuery(query)}`;
  return createHmac('sha1', secretKey).update(message, 'utf8').digest('hex');
}

export function buildZigzagAuthorization(
  accessKey: string,
  secretKey: string,
  query: string,
  nowMs = Date.now()
): string {
  const signedDate = String(nowMs);
  const signature = signZigzagQuery(secretKey, query, signedDate);
  return `CEA algorithm=HmacSHA256, access-key=${accessKey}, signed-date=${signedDate}, signature=${signature}`;
}
