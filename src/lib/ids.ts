import { randomBytes, timingSafeEqual } from 'node:crypto';

/** URL-safe random identifier. Default 12 bytes = 96 bits of entropy. */
export function randomId(prefix = 'id', bytes = 12): string {
  return `${prefix}_${randomBytes(bytes).toString('base64url')}`;
}

/** Secret token for session cookies, operator links and share links. */
export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
