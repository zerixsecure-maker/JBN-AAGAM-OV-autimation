import { addMember, setEmail, updateMember } from '../actions';
import { requireAccess } from '@/lib/access';
import { q } from '@/lib/db';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAccess();
  const members = await q('SELECT id, name, email, active FROM members ORDER BY active DESC, name');
  return (
    <>
      <h1>M-Com team ({members.filter((m) => m.active).length} active)</h1>
      <Flash {...await searchParams} />
      <p className="muted">Email addresses are used for the voting mail to the M-Com.</p>
      <div className="grid">
        {members.map((m) => (
          <div className="card" key={m.id}>
            <div className="row">
              <span><b>{m.name}</b> {!m.active && <span className="muted">(removed)</span>}</span>
              <form action={updateMember}>
                <input type="hidden" name="id" value={m.id} />
                <Submit className="link" name="change" value={m.active ? 'deactivate' : 'activate'}>{m.active ? 'Remove' : 'Restore'}</Submit>
              </form>
            </div>
            <form action={setEmail}>
              <input type="hidden" name="id" value={m.id} />
              <label>Email<input type="email" name="email" defaultValue={m.email} placeholder="not added yet" /></label>
              <Submit className="btn secondary">Save email</Submit>
            </form>
          </div>
        ))}
      </div>
      <form action={addMember} className="card narrow">
        <h2>Add a member</h2>
        <label>Name<input name="name" required maxLength={60} /></label>
        <label>Email<input name="email" type="email" /></label>
        <Submit>Add</Submit>
      </form>
    </>
  );
}
