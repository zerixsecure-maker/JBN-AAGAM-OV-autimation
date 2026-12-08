import { createHash, timingSafeEqual } from 'node:crypto';

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
/** What the browser keeps after opening the team link. Changing ACCESS_KEY invalidates it. */
export function accessToken(key: string): string {
  return createHash('sha256').update('ov-access:' + key).digest('base64url');
}
