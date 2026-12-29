const PII_KEY = /^(name|mobile_tel|email|contract_number|contact_number|address|address1|address2|detail_address|postcode|personal_clearance_code|personal_clearance_auth_code)$/i;

export function presenceOf(value) {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  if (typeof value === 'string' && value.trim() === '') return 'empty_string';
  if (Array.isArray(value) && value.length === 0) return 'empty_array';
  return 'has_value';
}

export function getPath(obj, dotted) {
  const parts = dotted.split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

export function hasOwnPath(obj, dotted) {
  const parts = dotted.split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return false;
    if (!Object.prototype.hasOwnProperty.call(cur, part)) return false;
    cur = cur[part];
  }
  return true;
}

export function redactPii(value) {
  if (Array.isArray(value)) return value.map(redactPii);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (PII_KEY.test(key)) {
        out[key] = presenceOf(child);
      } else {
        out[key] = redactPii(child);
      }
    }
    return out;
  }
  return value;
}

export function sanitizeErrorText(text) {
  if (!text) return '';
  return String(text)
    .replace(/CEA[^,\n]*/gi, 'CEA [redacted]')
    .replace(/access-key=\S+/gi, 'access-key=[redacted]')
    .replace(/signature=\S+/gi, 'signature=[redacted]')
    .replace(/secret[_\s-]?key[=:]\S+/gi, 'secret_key=[redacted]')
    .replace(/\b01[016789]-?\d{3,4}-?\d{4}\b/g, '[phone]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .slice(0, 500);
}
