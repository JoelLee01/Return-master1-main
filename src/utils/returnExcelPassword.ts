import * as CFB from 'cfb';
import { decryptWorkbook, OoxmlEncryptionError } from 'ooxml-encryption';

const RETURN_EXCEL_PASSWORD = '1234';

export const RETURN_EXCEL_PASSWORD_ERROR =
  '반품 엑셀 비밀번호가 1234가 아니어서 파일을 열 수 없습니다.';
export const RETURN_EXCEL_ENCRYPTION_ERROR =
  '이 반품 엑셀의 암호화 방식은 열 수 없습니다.';

const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const STANDARD_ITERATION_COUNT = 50000;
const STANDARD_PACKAGE_CHUNK = 4096;

export function isReturnExcelPasswordError(error: unknown): boolean {
  return error instanceof Error && (
    error.message === RETURN_EXCEL_PASSWORD_ERROR ||
    error.message === RETURN_EXCEL_ENCRYPTION_ERROR
  );
}

export async function unlockReturnExcelBytes(data: Uint8Array): Promise<Uint8Array> {
  if (!isOleCompoundFile(data)) {
    return data;
  }

  const streams = readEncryptionStreams(data);
  if (!streams) {
    return data;
  }

  const versionMinor = readUint16(streams.encryptionInfo, 2);
  if (versionMinor === 4) {
    return decryptAgileWorkbook(data);
  }
  if (versionMinor === 2) {
    return decryptStandardWorkbook(streams.encryptionInfo, streams.encryptedPackage);
  }

  throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
}

function isOleCompoundFile(data: Uint8Array): boolean {
  if (data.length < OLE_SIGNATURE.length) return false;
  return OLE_SIGNATURE.every((byte, index) => data[index] === byte);
}

function readEncryptionStreams(data: Uint8Array): { encryptionInfo: Uint8Array; encryptedPackage: Uint8Array } | null {
  let container: CFB.CFB$Container;
  try {
    container = CFB.read(data, { type: 'array' });
  } catch {
    return null;
  }

  const encryptionInfo = findStream(container, 'EncryptionInfo');
  if (!encryptionInfo) {
    return null;
  }

  const encryptedPackage = findStream(container, 'EncryptedPackage');
  if (!encryptedPackage) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }

  return { encryptionInfo, encryptedPackage };
}

function findStream(container: CFB.CFB$Container, name: string): Uint8Array | null {
  const entry = CFB.find(container, name) || CFB.find(container, `/${name}`);
  if (!entry?.content) return null;
  return toUint8Array(entry.content);
}

async function decryptAgileWorkbook(data: Uint8Array): Promise<Uint8Array> {
  try {
    const decrypted = await decryptWorkbook(data, RETURN_EXCEL_PASSWORD);
    if (!isZipPackage(decrypted)) {
      throw new Error(RETURN_EXCEL_PASSWORD_ERROR);
    }
    return decrypted;
  } catch (error) {
    if (error instanceof Error && error.message === RETURN_EXCEL_PASSWORD_ERROR) {
      throw error;
    }
    if (error instanceof OoxmlEncryptionError && error.code === 'invalidPassword') {
      throw new Error(RETURN_EXCEL_PASSWORD_ERROR);
    }
    if (error instanceof OoxmlEncryptionError) {
      throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
    }
    throw error;
  }
}

async function decryptStandardWorkbook(
  encryptionInfo: Uint8Array,
  encryptedPackage: Uint8Array,
): Promise<Uint8Array> {
  const parsed = parseStandardEncryptionInfo(encryptionInfo);
  const key = await deriveStandardKey(RETURN_EXCEL_PASSWORD, parsed.salt, parsed.keySizeBits);
  const passwordMatches = await verifyStandardKey(key, parsed.encryptedVerifier, parsed.encryptedVerifierHash);
  if (!passwordMatches) {
    throw new Error(RETURN_EXCEL_PASSWORD_ERROR);
  }

  const decrypted = await decryptStandardPackage(key, encryptedPackage);
  if (!isZipPackage(decrypted)) {
    throw new Error(RETURN_EXCEL_PASSWORD_ERROR);
  }
  return decrypted;
}

function parseStandardEncryptionInfo(encryptionInfo: Uint8Array): {
  keySizeBits: number;
  salt: Uint8Array;
  encryptedVerifier: Uint8Array;
  encryptedVerifierHash: Uint8Array;
} {
  if (encryptionInfo.length < 16) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }

  const headerSize = readUint32(encryptionInfo, 8);
  const headerStart = 12;
  const verifierStart = headerStart + headerSize;
  if (headerSize < 32 || verifierStart + 36 > encryptionInfo.length) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }

  const algId = readUint32(encryptionInfo, headerStart + 8);
  const algIdHash = readUint32(encryptionInfo, headerStart + 12);
  const keySizeBits = readUint32(encryptionInfo, headerStart + 16);
  if (![0x660e, 0x660f, 0x6610].includes(algId) || algIdHash !== 0x8004) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }
  if (![128, 192, 256].includes(keySizeBits)) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }

  const saltSize = readUint32(encryptionInfo, verifierStart);
  if (saltSize !== 16) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }

  const salt = encryptionInfo.slice(verifierStart + 4, verifierStart + 20);
  const encryptedVerifier = encryptionInfo.slice(verifierStart + 20, verifierStart + 36);
  const encryptedVerifierHash = encryptionInfo.slice(verifierStart + 40);
  if (encryptedVerifier.length !== 16 || encryptedVerifierHash.length < 20) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }

  return { keySizeBits, salt, encryptedVerifier, encryptedVerifierHash };
}

async function deriveStandardKey(password: string, salt: Uint8Array, keySizeBits: number): Promise<Uint8Array> {
  let hash = await sha1(concatBytes(salt, utf16le(password)));
  const iterator = new Uint8Array(4);
  for (let i = 0; i < STANDARD_ITERATION_COUNT; i += 1) {
    writeUint32(iterator, i);
    hash = await sha1(concatBytes(iterator, hash));
  }

  const finalHash = await sha1(concatBytes(hash, new Uint8Array(4)));
  const block1 = new Uint8Array(64).fill(0x36);
  const block2 = new Uint8Array(64).fill(0x5c);
  for (let i = 0; i < finalHash.length; i += 1) {
    block1[i] ^= finalHash[i];
    block2[i] ^= finalHash[i];
  }

  const derived = concatBytes(await sha1(block1), await sha1(block2));
  return derived.slice(0, keySizeBits / 8);
}

async function verifyStandardKey(
  key: Uint8Array,
  encryptedVerifier: Uint8Array,
  encryptedVerifierHash: Uint8Array,
): Promise<boolean> {
  const verifier = await aesEcbDecrypt(key, encryptedVerifier);
  const expectedHash = await sha1(verifier);
  const decryptedHash = (await aesEcbDecrypt(key, padToBlock(encryptedVerifierHash))).slice(0, 20);
  return constantTimeEqual(expectedHash, decryptedHash);
}

async function decryptStandardPackage(key: Uint8Array, encryptedPackage: Uint8Array): Promise<Uint8Array> {
  if (encryptedPackage.length < 8) {
    throw new Error(RETURN_EXCEL_PASSWORD_ERROR);
  }

  const totalSize = readUint32(encryptedPackage, 0);
  const chunks: Uint8Array[] = [];
  for (let offset = 8; offset < encryptedPackage.length; offset += STANDARD_PACKAGE_CHUNK) {
    const chunk = encryptedPackage.slice(offset, offset + STANDARD_PACKAGE_CHUNK);
    chunks.push(await aesEcbDecrypt(key, padToBlock(chunk)));
  }

  const decrypted = concatBytes(...chunks).slice(0, totalSize);
  return decrypted;
}

async function aesEcbDecrypt(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  if (data.length % 16 !== 0) {
    throw new Error(RETURN_EXCEL_ENCRYPTION_ERROR);
  }

  const output = new Uint8Array(data.length);
  const zeroIv = new Uint8Array(16);
  for (let offset = 0; offset < data.length; offset += 16) {
    const block = await aesCbcDecryptBlock(key, zeroIv, data.subarray(offset, offset + 16));
    output.set(block, offset);
  }
  return output;
}

async function aesCbcDecryptBlock(keyBytes: Uint8Array, iv: Uint8Array, block: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-CBC', false, ['encrypt', 'decrypt']);
  const lastCipherBlock = block;
  const syntheticPlainBlock = new Uint8Array(16).fill(16);
  for (let i = 0; i < syntheticPlainBlock.length; i += 1) {
    syntheticPlainBlock[i] ^= lastCipherBlock[i];
  }
  const syntheticEncrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-CBC', iv: new Uint8Array(16) }, key, syntheticPlainBlock),
  );
  const combined = concatBytes(block, syntheticEncrypted.slice(0, 16));
  const decrypted = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, combined));
  return decrypted.slice(0, 16);
}

async function sha1(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
}

function isZipPackage(data: Uint8Array): boolean {
  return data.length >= 2 && data[0] === 0x50 && data[1] === 0x4b;
}

function padToBlock(data: Uint8Array): Uint8Array {
  const remainder = data.length % 16;
  if (remainder === 0) return data;
  const padded = new Uint8Array(data.length + (16 - remainder));
  padded.set(data);
  return padded;
}

function toUint8Array(content: ArrayLike<number>): Uint8Array {
  return content instanceof Uint8Array ? content : Uint8Array.from(content);
}

function utf16le(value: string): Uint8Array {
  const output = new Uint8Array(value.length * 2);
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    output[i * 2] = code & 0xff;
    output[i * 2 + 1] = code >> 8;
  }
  return output;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left[i] ^ right[i];
  }
  return diff === 0;
}

function readUint16(data: Uint8Array, offset: number): number {
  return data[offset] | (data[offset + 1] << 8);
}

function readUint32(data: Uint8Array, offset: number): number {
  return (
    data[offset] |
    (data[offset + 1] << 8) |
    (data[offset + 2] << 16) |
    (data[offset + 3] << 24)
  ) >>> 0;
}

function writeUint32(data: Uint8Array, value: number): void {
  data[0] = value & 0xff;
  data[1] = (value >>> 8) & 0xff;
  data[2] = (value >>> 16) & 0xff;
  data[3] = (value >>> 24) & 0xff;
}
