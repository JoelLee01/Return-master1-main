import {
  ConnectionState,
  EncryptedPayload,
  MarketplaceId,
  StoredMarketplaceCredential,
} from './types';

const CRED_KEY = 'marketplaceCredentials';
const STATE_KEY = 'marketplaceConnectionState';
const HISTORY_KEY = 'marketplaceSyncHistory';

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadStoredCredentials(): Partial<Record<MarketplaceId, StoredMarketplaceCredential>> {
  return readJson(CRED_KEY, {});
}

export function saveStoredCredential(record: StoredMarketplaceCredential) {
  const current = loadStoredCredentials();
  current[record.marketplace] = record;
  localStorage.setItem(CRED_KEY, JSON.stringify(current));
}

export function removeStoredCredential(marketplace: MarketplaceId) {
  const current = loadStoredCredentials();
  delete current[marketplace];
  localStorage.setItem(CRED_KEY, JSON.stringify(current));
  const states = loadConnectionStates();
  states[marketplace] = {
    marketplace,
    status: 'disconnected',
    authError: false,
  };
  localStorage.setItem(STATE_KEY, JSON.stringify(states));
}

export function loadConnectionStates(): Partial<Record<MarketplaceId, ConnectionState>> {
  return readJson(STATE_KEY, {});
}

export function saveConnectionState(state: ConnectionState) {
  const current = loadConnectionStates();
  current[state.marketplace] = state;
  localStorage.setItem(STATE_KEY, JSON.stringify(current));
}

export function encryptedMap(): Partial<Record<MarketplaceId, EncryptedPayload>> {
  const stored = loadStoredCredentials();
  const result: Partial<Record<MarketplaceId, EncryptedPayload>> = {};
  (Object.keys(stored) as MarketplaceId[]).forEach((id) => {
    if (stored[id]?.encrypted) result[id] = stored[id]!.encrypted;
  });
  return result;
}

export function loadSyncHistory(): any[] {
  return readJson(HISTORY_KEY, []);
}

export function appendSyncHistory(records: any[]) {
  const current = loadSyncHistory();
  const next = [...records, ...current].slice(0, 100);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}

let csrfToken = '';

export function clearLegacyCredentialStorage() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(CRED_KEY);
}

export function setCsrfToken(token: string) {
  csrfToken = token;
}

function authHeaders(json = true): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Returnmaster-Request': '1',
  };
  if (json) headers['Content-Type'] = 'application/json';
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  return headers;
}

export async function marketplaceApi<T>(path: string, body?: unknown, method = 'POST', signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'include',
    headers: authHeaders(method !== 'GET'),
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
    signal,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json?.error || '요청에 실패했습니다.');
  }
  return json as T;
}

export async function marketplaceGet<T>(path: string): Promise<T> {
  return marketplaceApi<T>(path, undefined, 'GET');
}
