import { createServer, IncomingMessage, ServerResponse } from 'http';
import { timingSafeEqual } from 'crypto';
import {
  decryptCredentials,
  encryptCredentials,
  maskCredentials,
  validateCredentials,
} from '../src/marketplace/CredentialManager';
import { getConnector } from '../src/marketplace/connectors';
import { collectMarketplaceReturns, syncSellmateProducts } from '../src/marketplace/SyncManager';
import { toHistoryRecords } from '../src/marketplace/SyncHistoryManager';
import { MarketplaceCredentials, MarketplaceId } from '../src/marketplace/types';
import { isAllowedAgentOrigin } from './origins';
import { AGENT_HOST, AGENT_PORT, AGENT_VERSION, dataDir } from './paths';
import {
  loadOrCreateAgentToken,
  loadOrCreateMasterKey,
  readVault,
  writeVault,
} from './secretStore';

const MARKETPLACES: MarketplaceId[] = ['sellmate', 'smartstore', 'coupang', 'zigzag'];

const masterKey = loadOrCreateMasterKey();
process.env.CREDENTIALS_ENCRYPTION_KEY = masterKey.toString('base64');
const agentToken = loadOrCreateAgentToken();

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 200_000) {
        reject(new Error('요청이 너무 큽니다.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown, origin: string | null) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (origin && isAllowedAgentOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Access-Control-Allow-Private-Network'] = 'true';
    headers.Vary = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function authorized(req: IncomingMessage): boolean {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  return Boolean(token) && safeEqual(token, agentToken);
}

function maskedStore() {
  const vault = readVault(masterKey);
  const stored: Record<string, { marketplace: MarketplaceId; masked: Record<string, string> }> = {};
  for (const marketplace of MARKETPLACES) {
    const encrypted = vault[marketplace];
    if (!encrypted) continue;
    const credentials = decryptCredentials(encrypted);
    stored[marketplace] = {
      marketplace,
      masked: maskCredentials(marketplace, credentials),
    };
  }
  return stored;
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : null;
  const url = new URL(req.url || '/', `http://${AGENT_HOST}:${AGENT_PORT}`);
  const method = req.method || 'GET';

  if (method === 'OPTIONS') {
    if (!isAllowedAgentOrigin(origin)) {
      send(res, 403, { error: '허용되지 않은 요청 출처입니다.' }, null);
      return;
    }
    res.writeHead(204, {
      'Access-Control-Allow-Origin': origin!,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Private-Network': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Returnmaster-Request',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    });
    res.end();
    return;
  }

  if (origin && !isAllowedAgentOrigin(origin)) {
    send(res, 403, { error: '허용되지 않은 요청 출처입니다.' }, null);
    return;
  }

  if (method === 'GET' && url.pathname === '/health') {
    send(res, 200, {
      ok: true,
      agent: true,
      version: AGENT_VERSION,
      host: AGENT_HOST,
      port: AGENT_PORT,
    }, origin);
    return;
  }

  if (method === 'GET' && url.pathname === '/session') {
    if (origin && !isAllowedAgentOrigin(origin)) {
      send(res, 403, { error: '허용되지 않은 요청 출처입니다.' }, null);
      return;
    }
    send(res, 200, { connected: true, token: agentToken, version: AGENT_VERSION }, origin);
    return;
  }

  if (!authorized(req)) {
    send(res, 401, { error: '로컬 프로그램 연결 확인이 필요합니다.' }, origin);
    return;
  }

  try {
    if (method === 'GET' && url.pathname === '/credentials') {
      send(res, 200, { stored: maskedStore() }, origin);
      return;
    }

    if (method === 'POST' && url.pathname === '/credentials') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const marketplace = body?.marketplace as MarketplaceId;
      const credentials = (body?.credentials || {}) as MarketplaceCredentials;
      if (!MARKETPLACES.includes(marketplace)) {
        send(res, 400, { error: '지원하지 않는 판매처입니다.' }, origin);
        return;
      }
      const validationError = validateCredentials(marketplace, credentials);
      if (validationError) {
        send(res, 400, { error: validationError }, origin);
        return;
      }
      const vault = readVault(masterKey);
      vault[marketplace] = encryptCredentials(credentials);
      writeVault(masterKey, vault);
      send(res, 200, {
        marketplace,
        masked: maskCredentials(marketplace, credentials),
        updatedAt: new Date().toISOString(),
      }, origin);
      return;
    }

    if (method === 'DELETE' && url.pathname === '/credentials') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const marketplace = body?.marketplace as MarketplaceId;
      if (!MARKETPLACES.includes(marketplace)) {
        send(res, 400, { error: '지원하지 않는 판매처입니다.' }, origin);
        return;
      }
      const vault = readVault(masterKey);
      delete vault[marketplace];
      writeVault(masterKey, vault);
      send(res, 200, { marketplace, removed: true }, origin);
      return;
    }

    if (method === 'POST' && url.pathname === '/test') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const marketplace = body?.marketplace as MarketplaceId;
      const encrypted = readVault(masterKey)[marketplace];
      if (!marketplace || !encrypted) {
        send(res, 400, { error: '저장된 인증정보가 없습니다.' }, origin);
        return;
      }
      const result = await getConnector(marketplace).testConnection(decryptCredentials(encrypted));
      send(res, 200, {
        marketplace,
        status: result.status,
        message: result.message,
        permissionOk: result.permissionOk,
        testedAt: new Date().toISOString(),
      }, origin);
      return;
    }

    if (method === 'POST' && url.pathname === '/sync') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const marketplaces = Array.isArray(body?.marketplaces) ? (body.marketplaces as MarketplaceId[]) : undefined;
      const lookbackDays = Number(body?.lookbackDays) > 0 ? Number(body.lookbackDays) : 7;
      const run = await collectMarketplaceReturns({
        marketplaces,
        credentials: readVault(masterKey),
        lookbackDays,
      });
      send(res, 200, { ...run, history: toHistoryRecords(run) }, origin);
      return;
    }

    if (method === 'POST' && url.pathname === '/sellmate-sync') {
      const run = await syncSellmateProducts(readVault(masterKey).sellmate);
      send(res, 200, { ...run, history: toHistoryRecords(run) }, origin);
      return;
    }

    send(res, 404, { error: '지원하지 않는 요청입니다.' }, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : '요청에 실패했습니다.';
    const status = message.includes('진행 중') ? 409 : 500;
    send(res, status, { error: message }, origin);
  }
}

const server = createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) send(res, 500, { error: '로컬 프로그램 오류가 발생했습니다.' }, null);
  });
});

server.listen(AGENT_PORT, AGENT_HOST, () => {
  console.log(`ReturnMaster local agent ${AGENT_VERSION} http://${AGENT_HOST}:${AGENT_PORT}`);
  console.log(`data: ${dataDir()}`);
});
