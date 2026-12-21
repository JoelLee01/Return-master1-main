/**
 * Local agent checks with dummy credentials only.
 * Does not call marketplace APIs.
 */
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const port = 17832;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'returnmaster-agent-'));
const origin = 'http://localhost:3002';
const dummySecret = 'dummy-secret-value-not-real';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      if (response.ok) return;
    } catch {
      // Agent is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('local agent did not become healthy');
}

async function main() {
  const child = spawn('npx', ['tsx', 'local-agent/server.ts'], {
    cwd: path.resolve('.'),
    env: {
      ...process.env,
      RETURNMASTER_AGENT_PORT: String(port),
      RETURNMASTER_DATA_DIR: dataDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });

  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });

  try {
    await waitForHealth();

    const health = await fetch(`http://127.0.0.1:${port}/health`, { headers: { Origin: origin } });
    const healthBody = await health.json();
    assert(health.ok && healthBody.ok === true, 'health responds');
    assert(health.headers.get('access-control-allow-origin') === origin, 'health allows the UI origin');

    const blocked = await fetch(`http://127.0.0.1:${port}/health`, { headers: { Origin: 'https://evil.example' } });
    assert(blocked.status === 403, 'unknown origin is rejected');

    const session = await fetch(`http://127.0.0.1:${port}/session`, { headers: { Origin: origin } });
    const sessionBody = await session.json();
    assert(session.ok && sessionBody.token, 'session returns a local token');

    const unauth = await fetch(`http://127.0.0.1:${port}/credentials`, { headers: { Origin: origin } });
    assert(unauth.status === 401, 'credentials require the local token');

    const save = await fetch(`http://127.0.0.1:${port}/credentials`, {
      method: 'POST',
      headers: {
        Origin: origin,
        Authorization: `Bearer ${sessionBody.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        marketplace: 'coupang',
        credentials: {
          accessKey: 'dummy-access-key',
          secretKey: dummySecret,
          vendorId: 'A00000000',
        },
      }),
    });
    const saved = await save.json();
    assert(save.ok, 'dummy credentials can be saved');
    assert(!JSON.stringify(saved).includes(dummySecret), 'save response does not echo the secret');

    const listed = await fetch(`http://127.0.0.1:${port}/credentials`, {
      headers: { Origin: origin, Authorization: `Bearer ${sessionBody.token}` },
    });
    const listedBody = await listed.json();
    assert(listedBody.stored?.coupang?.masked?.secretKey === '********', 'stored secret is masked');
    assert(!JSON.stringify(listedBody).includes(dummySecret), 'list response does not include the secret');

    const vaultText = fs.readFileSync(path.join(dataDir, 'credentials.vault'), 'utf8');
    assert(!vaultText.includes(dummySecret), 'vault file does not contain the plaintext secret');
    assert(!vaultText.includes('dummy-access-key'), 'vault file does not contain the plaintext access key');

    const missing = await fetch(`http://127.0.0.1:${port}/test`, {
      method: 'POST',
      headers: {
        Origin: origin,
        Authorization: `Bearer ${sessionBody.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ marketplace: 'smartstore' }),
    });
    assert(missing.status === 400, 'connection test without saved credentials does not call a marketplace');

    const sync = await fetch(`http://127.0.0.1:${port}/sync`, {
      method: 'POST',
      headers: {
        Origin: origin,
        Authorization: `Bearer ${sessionBody.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ marketplaces: ['zigzag'], lookbackDays: 1 }),
    });
    const syncBody = await sync.json();
    assert(sync.ok, 'sync without zigzag credentials returns a local result');
    assert(syncBody.marketplaces?.[0]?.success === false, 'missing credentials fail locally');
    assert(String(syncBody.marketplaces?.[0]?.error || '').includes('인증정보'), 'sync reports missing credentials');

    console.log('local agent checks passed');
  } catch (error) {
    console.error(output);
    throw error;
  } finally {
    if (child.pid) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
