import { changePassword } from '../actions';
import { requireMember } from '@/lib/auth';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const me = await requireMember({ allowTemporary: true });
  return (
    <div className="card narrow">
      <h1>{me.must_change ? 'Set your own password' : 'Change password'}</h1>
      <Flash {...await searchParams} />
      <form action={changePassword}>
        <label>New password<input type="password" name="password" minLength={8} autoComplete="new-password" required /></label>
        <label>Repeat it<input type="password" name="confirm" minLength={8} autoComplete="new-password" required /></label>
        <Submit>Save password</Submit>
      </form>
    </div>
  );
}
