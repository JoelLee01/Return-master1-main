import {
  ConnectionState,
  EncryptedPayload,
  MarketplaceId,
  StoredMarketplaceCredential,
} from './types';

const CRED_KEY = 'marketplaceCredentials';
const STATE_KEY = 'marketplaceConnectionState';
const HISTORY_KEY = 'marketplaceSyncHistory';
const AGENT_ORIGIN = 'http://127.0.0.1:17831';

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

let agentToken = '';

export function clearLegacyCredentialStorage() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(CRED_KEY);
}

export function setCsrfToken(_token: string) {
  // Local agent uses a bearer token kept in memory. CSRF header is no longer used.
}

export interface AgentHealth {
  ok: boolean;
  version?: string;
  message?: string;
}

export async function checkAgentHealth(): Promise<AgentHealth> {
  try {
    const response = await fetch(`${AGENT_ORIGIN}/health`, { method: 'GET' });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json?.ok) {
      return { ok: false, message: '로컬 프로그램이 응답하지 않습니다.' };
    }
    return { ok: true, version: json.version };
  } catch {
    return {
      ok: false,
      message: '로컬 프로그램이 실행되지 않았습니다. 이 PC에서 로컬 에이전트를 실행한 뒤 다시 확인하세요.',
    };
  }
}

async function ensureAgentToken(): Promise<string> {
  if (agentToken) return agentToken;
  const health = await checkAgentHealth();
  if (!health.ok) {
    throw new Error(health.message || '로컬 프로그램이 실행되지 않았습니다.');
  }
  const response = await fetch(`${AGENT_ORIGIN}/session`, {
    method: 'GET',
    headers: { 'X-Returnmaster-Request': '1' },
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json?.token) {
    throw new Error(json?.error || '로컬 프로그램 연결에 실패했습니다.');
  }
  agentToken = json.token;
  return agentToken;
}

function agentPath(path: string): string {
  const normalized = path
    .replace(/^\/api\/marketplace/, '')
    .replace(/\/$/, '');
  if (normalized === '/session') return '/session';
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

export async function marketplaceApi<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const token = await ensureAgentToken();
  const response = await fetch(`${AGENT_ORIGIN}${agentPath(path)}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'X-Returnmaster-Request': '1',
    },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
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
