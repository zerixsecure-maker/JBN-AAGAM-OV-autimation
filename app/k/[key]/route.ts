import { NextResponse } from 'next/server';
import { COOKIE, accessKey } from '@/lib/access';
import { accessToken, safeEqual } from '@/lib/secrets';

export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const key = accessKey();
  const ok = Boolean(key) && safeEqual((await params).key, key);
  const res = new NextResponse(null, { status: 303, headers: { Location: ok ? '/' : '/no-access', 'Cache-Control': 'no-store' } });
  if (ok) {
    res.cookies.set(COOKIE, accessToken(key), {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 365 * 86400,
    });
  }
  return res;
}
