import { createHmac, timingSafeEqual } from 'node:crypto';

// A signed URL is a capability: whoever holds it can download that one file until it expires.
// sig = HMAC-SHA256(secret, "<id>.<exp>")  -> nobody can change id or exp without the secret.
export function signDownload(secret: string, id: string, exp: number): string {
  return createHmac('sha256', secret).update(`${id}.${exp}`).digest('base64url');
}

export function verifyDownload(
  secret: string,
  id: string,
  exp: number,
  sig: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!Number.isInteger(exp) || exp < nowSeconds) return false;
  const expected = Buffer.from(signDownload(secret, id, exp));
  const given = Buffer.from(sig);
  // timingSafeEqual: the comparison time does not tell an attacker how many bytes matched.
  return expected.length === given.length && timingSafeEqual(expected, given);
}
