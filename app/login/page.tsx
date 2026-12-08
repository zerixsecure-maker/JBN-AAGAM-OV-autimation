import { redirect } from 'next/navigation';
import { login } from '../actions';
import { q } from '@/lib/db';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const done = await q('SELECT 1 FROM members WHERE password_hash IS NOT NULL LIMIT 1');
  if (!done.length) redirect('/setup');
  return (
    <div className="card narrow">
      <h1>Sign in</h1>
      <Flash {...await searchParams} />
      <form action={login}>
        <label>Your name<input name="name" autoComplete="username" required /></label>
        <label>Password<input type="password" name="password" autoComplete="current-password" required /></label>
        <Submit>Sign in</Submit>
      </form>
      <p className="muted">Forgot it? Ask the admin to reset your password.</p>
    </div>
  );
}
