import { NextResponse } from 'next/server';
import { safeEqual } from '@/lib/password';
import { syncDrive } from '@/lib/sync';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return new NextResponse('Unauthorised', { status: 401 });
  }
  return NextResponse.json(await syncDrive());
}
