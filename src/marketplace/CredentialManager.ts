import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { EncryptedPayload, MarketplaceCredentials, MarketplaceId } from './types';

const ALGO = 'aes-256-gcm';

function resolveKey(): Buffer {
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw || !raw.trim()) {
    throw new Error('CREDENTIALS_ENCRYPTION_KEY 환경 변수가 설정되지 않았습니다.');
  }
  return createHash('sha256').update(raw.trim()).digest();
}

export function encryptJson(value: unknown): EncryptedPayload {
  const key = resolveKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptJson<T>(payload: EncryptedPayload): T {
  if (!payload || payload.v !== 1) {
    throw new Error('인증정보 형식이 올바르지 않습니다.');
  }
  const key = resolveKey();
  const decipher = createDecipheriv(ALGO, key, Buffer.from(payload.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

export function encryptCredentials(credentials: MarketplaceCredentials): EncryptedPayload {
  return encryptJson(credentials);
}

export function decryptCredentials(payload: EncryptedPayload): MarketplaceCredentials {
  return decryptJson<MarketplaceCredentials>(payload);
}

export function maskCredentials(
  marketplace: MarketplaceId,
  credentials: MarketplaceCredentials
): Record<string, string> {
  const mask = (value?: string) => {
    if (!value) return '';
    if (value.length <= 4) return '****';
    return `${'*'.repeat(Math.max(4, value.length - 4))}${value.slice(-4)}`;
  };

  if (marketplace === 'smartstore') {
    return {
      clientId: mask(credentials.clientId),
      clientSecret: credentials.clientSecret ? '********' : '',
    };
  }
  if (marketplace === 'coupang') {
    return {
      accessKey: mask(credentials.accessKey),
      secretKey: credentials.secretKey ? '********' : '',
      vendorId: credentials.vendorId || '',
    };
  }
  if (marketplace === 'zigzag') {
    return {
      accessKey: mask(credentials.accessKey),
      secretKey: credentials.secretKey ? '********' : '',
    };
  }
  return {
    domain: credentials.domain || '',
    apiKey: credentials.apiKey ? '********' : '',
    productListUrl: credentials.productListUrl || '',
  };
}

export function validateCredentials(
  marketplace: MarketplaceId,
  credentials: MarketplaceCredentials
): string | null {
  if (marketplace === 'smartstore') {
    if (!credentials.clientId?.trim() || !credentials.clientSecret?.trim()) {
      return '스마트스토어 Application ID와 Application Secret이 필요합니다.';
    }
  } else if (marketplace === 'coupang') {
    if (!credentials.accessKey?.trim() || !credentials.secretKey?.trim() || !credentials.vendorId?.trim()) {
      return '쿠팡 Access Key, Secret Key, 판매자 ID(Vendor ID)가 필요합니다.';
    }
  } else if (marketplace === 'zigzag') {
    if (!credentials.accessKey?.trim() || !credentials.secretKey?.trim()) {
      return '지그재그 Access Key와 Secret Key가 필요합니다.';
    }
  } else if (marketplace === 'sellmate') {
    if (!credentials.domain?.trim() || !credentials.apiKey?.trim()) {
      return '셀메이트 도메인과 API Key가 필요합니다.';
    }
  }
  return null;
}

export function credentialsContainSecretLeak(payload: unknown): boolean {
  const text = JSON.stringify(payload || {});
  return /clientSecret|secretKey|"apiKey"\s*:\s*"(?!\*)/.test(text) && !/"\*{4,}"/.test(text);
}
