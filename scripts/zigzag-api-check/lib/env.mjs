import fs from 'node:fs';
import path from 'node:path';

const PLACEHOLDER = /^(your-.*|<.*>|changeme|xxx+|TODO)$/i;

export function parseEnvFile(contents) {
  const out = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function loadEnvFiles(repoRoot) {
  const files = [
    path.join(repoRoot, '.env.local'),
    path.join(repoRoot, 'scripts/zigzag-api-check/.env.local'),
    path.join(repoRoot, 'scripts/zigzag-api-check/.env'),
  ];
  const loaded = [];
  const merged = {};
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    Object.assign(merged, parseEnvFile(fs.readFileSync(file, 'utf8')));
    loaded.push(path.relative(repoRoot, file));
  }
  return { merged, loaded };
}

export function isUsableSecret(value) {
  return typeof value === 'string' && value.trim() !== '' && !PLACEHOLDER.test(value.trim());
}

export function resolveConfig(repoRoot, env = process.env) {
  const { merged, loaded } = loadEnvFiles(repoRoot);
  const get = (key) => {
    if (isUsableSecret(env[key])) return env[key].trim();
    if (isUsableSecret(merged[key])) return merged[key].trim();
    return '';
  };

  return {
    accessKey: get('ZIGZAG_ACCESS_KEY'),
    secretKey: get('ZIGZAG_SECRET_KEY'),
    apiUrl: get('ZIGZAG_API_URL') || 'https://openapi.alpha.zigzag.kr/1/graphql',
    signingMode: (get('ZIGZAG_SIGNING_MODE') || 'kakaostyle').toLowerCase(),
    loadedFrom: loaded,
    hasAccessKey: isUsableSecret(get('ZIGZAG_ACCESS_KEY')),
    hasSecretKey: isUsableSecret(get('ZIGZAG_SECRET_KEY')),
  };
}
