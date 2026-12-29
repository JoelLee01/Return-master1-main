import crypto from 'node:crypto';

/**
 * Kakao Style Open API signing.
 *
 * Official partner samples (and public integrator copies of those samples)
 * send Authorization:
 *   CEA algorithm=HmacSHA256, access-key=..., signed-date=..., signature=...
 * while computing HMAC-SHA1 over `{signedDate}.{normalizedQuery}`.
 * signed-date is Unix milliseconds. Query whitespace is collapsed to one space.
 *
 * The user-provided example omitted `algorithm=` but used the same CEA fields.
 * This implementation follows the official sample header (includes algorithm=).
 *
 * Optional mode `cea-path` is the public CEA HMAC-SHA256 path signature
 * (signedDate + METHOD + path + query, yyMMddTHHmmssZ). Use only if the
 * partner PDF specifies that message, via ZIGZAG_SIGNING_MODE=cea-path.
 */

export function normalizeGraphqlQuery(query) {
  return String(query).replace(/\s+/g, ' ').trim();
}

export function gmtSignedDatePathStyle(date = new Date()) {
  const iso = date.toISOString();
  return iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10)
    + 'T' + iso.slice(11, 13) + iso.slice(14, 16) + iso.slice(17, 19) + 'Z';
}

export function signKakaostyleQuery({ secretKey, query, signedDate }) {
  const message = `${signedDate}.${normalizeGraphqlQuery(query)}`;
  const signature = crypto.createHmac('sha1', secretKey).update(message, 'utf8').digest('hex');
  return { messageLength: message.length, signature };
}

export function signCeaPath({ secretKey, method, path, queryString = '', signedDate }) {
  const message = `${signedDate}${method}${path}${queryString}`;
  const signature = crypto.createHmac('sha256', secretKey).update(message, 'utf8').digest('hex');
  return { messageLength: message.length, signature };
}

export function buildAuthorizationHeader({
  accessKey,
  secretKey,
  query,
  apiUrl,
  signingMode = 'kakaostyle',
  nowMs = Date.now(),
}) {
  const mode = signingMode === 'cea-path' ? 'cea-path' : 'kakaostyle';
  let signedDate;
  let signature;

  if (mode === 'cea-path') {
    const url = new URL(apiUrl);
    signedDate = gmtSignedDatePathStyle(new Date(nowMs));
    ({ signature } = signCeaPath({
      secretKey,
      method: 'POST',
      path: url.pathname,
      queryString: url.search.startsWith('?') ? url.search.slice(1) : '',
      signedDate,
    }));
  } else {
    signedDate = String(nowMs);
    ({ signature } = signKakaostyleQuery({ secretKey, query, signedDate }));
  }

  return {
    authorization: `CEA algorithm=HmacSHA256, access-key=${accessKey}, signed-date=${signedDate}, signature=${signature}`,
    signedDate,
    signingMode: mode,
  };
}
