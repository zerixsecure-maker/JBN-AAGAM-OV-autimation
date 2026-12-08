import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { q } from './db.ts';
import { readSession, signSession } from './password.ts';

const COOKIE = 'ov_session';
const DAYS = 14;

export type Member = { id: number; name: string; role: 'admin' | 'member'; must_change: boolean };

function secret(): string {
  const s = process.env.SESSION_SECRET ?? '';
  if (s.length < 32) throw new Error('SESSION_SECRET must be set (32+ characters)');
  return s;
}

export async function startSession(memberId: number, version: number): Promise<void> {
  const expires = Date.now() + DAYS * 86400000;
  (await cookies()).set(COOKIE, signSession(memberId, version, expires, secret()), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: DAYS * 86400,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function currentMember(): Promise<Member | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const s = readSession(token, secret());
  if (!s) return null;
  const [m] = await q<Member>(
    'SELECT id, name, role, must_change FROM members WHERE id = $1 AND session_version = $2 AND active',
    [s.id, s.version],
  );
  return m ?? null;
}

/** Every page and action that reads or changes data goes through this. */
export async function requireMember(opts: { allowTemporary?: boolean } = {}): Promise<Member> {
  const m = await currentMember();
  if (!m) redirect('/login');
  if (m.must_change && !opts.allowTemporary) redirect('/password');
  return m;
}

export async function requireAdmin(): Promise<Member> {
  const m = await requireMember();
  if (m.role !== 'admin') redirect('/?err=' + encodeURIComponent('Only an admin can do that'));
  return m;
}
