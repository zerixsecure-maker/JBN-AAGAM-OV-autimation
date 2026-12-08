import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + scryptSync(password, salt, 32).toString('hex');
}
export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, Buffer.from(salt, 'hex'), 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function signSession(memberId: number, version: number, expires: number, secret: string): string {
  const body = `${memberId}.${version}.${expires}`;
  return body + '.' + createHmac('sha256', secret).update(body).digest('base64url');
}
export function readSession(token: string, secret: string, now = Date.now()): { id: number; version: number } | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [id, version, expires] = parts.map(Number);
  if (!safeEqual(signSession(id, version, expires, secret), token) || !(expires > now)) return null;
  return { id, version };
}
export function temporaryPassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(randomBytes(10), (b) => alphabet[b % alphabet.length]).join('');
}
