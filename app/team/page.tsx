import Link from 'next/link';
import { addMember, updateMember } from '../actions';
import { requireMember } from '@/lib/auth';
import { q } from '@/lib/db';
import ResetPassword from '@/components/ResetPassword';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const me = await requireMember();
  const admin = me.role === 'admin';
  const members = await q('SELECT id, name, role, active, password_hash IS NOT NULL AS has_password FROM members ORDER BY active DESC, name');
  return (
    <>
      <h1>M-Com team ({members.filter((m) => m.active).length} active)</h1>
      <Flash {...await searchParams} />
      <p><Link href="/password">Change my password</Link></p>
      <div className="grid">
        {members.map((m) => (
          <div className="card" key={m.id}>
            <h2>{m.name}</h2>
            <p className="muted">{m.role} · {m.active ? (m.has_password ? 'can sign in' : 'no password yet') : 'access removed'}</p>
            {admin && m.id !== me.id && (
              <>
                {m.active && <ResetPassword id={m.id} hasPassword={m.has_password} />}
                <form action={updateMember}>
                  <input type="hidden" name="id" value={m.id} />
                  <Submit className="link" name="change" value={m.active ? 'deactivate' : 'activate'}>{m.active ? 'Remove access' : 'Restore access'}</Submit>{' · '}
                  <Submit className="link" name="change" value={m.role === 'admin' ? 'make_member' : 'make_admin'}>{m.role === 'admin' ? 'Make member' : 'Make admin'}</Submit>
                </form>
              </>
            )}
          </div>
        ))}
      </div>
      {admin && (
        <form action={addMember} className="card narrow">
          <h2>Add a member</h2>
          <label>Name<input name="name" required maxLength={60} /></label>
          <Submit>Add</Submit>
        </form>
      )}
    </>
  );
}
