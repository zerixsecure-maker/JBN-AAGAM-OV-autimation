// No logins: whoever opens the private team link (/k/<ACCESS_KEY>) can use the app.
import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { accessToken, safeEqual } from './secrets.ts';

export const COOKIE = 'ov_access';

/** Empty when unset or too short, which keeps the app closed. */
export function accessKey(): string {
  const k = process.env.ACCESS_KEY ?? '';
  return k.length >= 20 ? k : '';
}
export async function hasAccess(): Promise<boolean> {
  const key = accessKey();
  const token = (await cookies()).get(COOKIE)?.value;
  return Boolean(key && token && safeEqual(token, accessToken(key)));
}
/** Every page and action that reads or changes data goes through this. */
export async function requireAccess(): Promise<void> {
  if (!(await hasAccess())) redirect('/no-access');
}
