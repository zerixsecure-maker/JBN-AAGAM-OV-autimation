import { createVisitor } from '../../actions';
import { requireAccess } from '@/lib/access';
import { activeMembers, getSettings } from '@/lib/data';
import NewReview from '@/components/NewReview';
import { defaultOvDue, formatDate } from '@/lib/dates';
import VisitorFields from '@/components/VisitorFields';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAccess();
  const [s, members] = await Promise.all([getSettings(), activeMembers()]);
  const due = defaultOvDue(s.today, s.meeting, s.voteDays, s.interval);
  return (
    <>
      <h1>New visitor</h1>
      <Flash {...await searchParams} />
      <form action={createVisitor} className="card">
        <VisitorFields today={s.today} />
        <NewReview members={members} />
        <label>Complete the OV by (leave blank for {formatDate(due)})<input type="date" name="ov_due" min={s.today} /></label>
        <Submit>Create ticket</Submit>
        <p className="muted">After saving, upload the orientation form on the ticket.</p>
      </form>
    </>
  );
}
