import { redirect } from 'next/navigation';
import { setupAdmin } from '../actions';
import { q } from '@/lib/db';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const done = await q('SELECT 1 FROM members WHERE password_hash IS NOT NULL LIMIT 1');
  if (done.length) redirect('/login');
  return (
    <div className="card narrow">
      <h1>First-time setup</h1>
      <p className="muted">This creates the admin account. It works only once.</p>
      <Flash {...await searchParams} />
      <form action={setupAdmin}>
        <label>Setup code (SETUP_CODE)<input type="password" name="code" required /></label>
        <label>Your name<input name="name" autoComplete="username" required /></label>
        <label>Choose a password<input type="password" name="password" minLength={8} autoComplete="new-password" required /></label>
        <Submit>Create admin account</Submit>
      </form>
    </div>
  );
}
