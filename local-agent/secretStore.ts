import { spawnSync } from 'child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import fs from 'fs';
import path from 'path';
import { EncryptedPayload, MarketplaceCredentials, MarketplaceId } from '../src/marketplace/types';
import { dataDir } from './paths';

type StoredVault = Partial<Record<MarketplaceId, EncryptedPayload>>;

interface KeyFile {
  v: 1;
  protection: 'dpapi' | 'file';
  blob: string;
}

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function keyPath() {
  return path.join(dataDir(), 'master.key');
}

function vaultPath() {
  return path.join(dataDir(), 'credentials.vault');
}

function tokenPath() {
  return path.join(dataDir(), 'agent.token');
}

function runPowerShell(script: string): string {
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { encoding: 'utf8', windowsHide: true }
  );
  if (result.status !== 0) {
    throw new Error('Windows 자격 증명 보호에 실패했습니다.');
  }
  return (result.stdout || '').trim();
}

function protectKey(raw: Buffer): KeyFile {
  if (process.platform === 'win32') {
    const blob = runPowerShell(
      [
        'Add-Type -AssemblyName System.Security',
        `$bytes = [Convert]::FromBase64String('${raw.toString('base64')}')`,
        "$protected = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')",
        '[Convert]::ToBase64String($protected)',
      ].join('; ')
    );
    return { v: 1, protection: 'dpapi', blob };
  }
  return { v: 1, protection: 'file', blob: raw.toString('base64') };
}

function unprotectKey(file: KeyFile): Buffer {
  if (file.protection === 'dpapi') {
    if (process.platform !== 'win32') {
      throw new Error('이 인증정보 키는 Windows에서만 열 수 있습니다.');
    }
    const plain = runPowerShell(
      [
        'Add-Type -AssemblyName System.Security',
        `$bytes = [Convert]::FromBase64String('${file.blob}')`,
        "$plain = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, 'CurrentUser')",
        '[Convert]::ToBase64String($plain)',
      ].join('; ')
    );
    return Buffer.from(plain, 'base64');
  }
  return Buffer.from(file.blob, 'base64');
}

function writePrivateFile(file: string, contents: string) {
  fs.writeFileSync(file, contents, { encoding: 'utf8', mode: 0o600 });
}

export function loadOrCreateMasterKey(): Buffer {
  ensureDir(dataDir());
  const file = keyPath();
  if (fs.existsSync(file)) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as KeyFile;
    const key = unprotectKey(parsed);
    if (key.length !== 32) throw new Error('로컬 암호화 키 형식이 올바르지 않습니다.');
    return key;
  }
  const key = randomBytes(32);
  writePrivateFile(file, JSON.stringify(protectKey(key)));
  return key;
}

export function loadOrCreateAgentToken(): string {
  ensureDir(dataDir());
  const file = tokenPath();
  if (fs.existsSync(file)) {
    const token = fs.readFileSync(file, 'utf8').trim();
    if (token) return token;
  }
  const token = randomBytes(32).toString('base64url');
  writePrivateFile(file, token);
  return token;
}

function encryptWithKey(key: Buffer, value: unknown): EncryptedPayload {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(value), 'utf8')), cipher.final()]);
  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptWithKey<T>(key: Buffer, payload: EncryptedPayload): T {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

export function readVault(key: Buffer): StoredVault {
  const file = vaultPath();
  if (!fs.existsSync(file)) return {};
  const wrapper = JSON.parse(fs.readFileSync(file, 'utf8')) as EncryptedPayload;
  return decryptWithKey<StoredVault>(key, wrapper) || {};
}

export function writeVault(key: Buffer, vault: StoredVault) {
  ensureDir(dataDir());
  writePrivateFile(vaultPath(), JSON.stringify(encryptWithKey(key, vault)));
}

export function vaultContainsPlainSecret(raw: string, secrets: string[]): boolean {
  return secrets.some((secret) => secret && raw.includes(secret));
}

export function readVaultFileText(): string {
  const file = vaultPath();
  if (!fs.existsSync(file)) return '';
  return fs.readFileSync(file, 'utf8');
}

export type { MarketplaceCredentials, StoredVault };
