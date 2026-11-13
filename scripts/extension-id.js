import crypto from 'node:crypto';

/** Chrome extension ID derived from the manifest "key" (base64 SPKI DER public key). */
export function extensionIdFromKey(base64Key) {
  const hex = crypto.createHash('sha256').update(Buffer.from(base64Key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}
