import { createVisitor } from '../../actions';
import { requireMember } from '@/lib/auth';
import { getSettings } from '@/lib/data';
import { defaultOvDue, formatDate } from '@/lib/dates';
import VisitorFields from '@/components/VisitorFields';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireMember();
  const s = await getSettings();
  const due = defaultOvDue(s.today, s.meeting, s.voteDays, s.interval);
  return (
    <>
      <h1>New visitor</h1>
      <Flash {...await searchParams} />
      <form action={createVisitor} className="card">
        <VisitorFields today={s.today} />
        <label>Management review
          <select name="next" defaultValue="ov">
            <option value="ov">Approved: start the OV</option>
            <option value="review">Not reviewed yet: keep for review</option>
          </select>
        </label>
        <label>Complete the OV by (leave blank for {formatDate(due)})<input type="date" name="ov_due" min={s.today} /></label>
        <Submit>Create ticket</Submit>
        <p className="muted">After saving, upload the orientation form on the ticket.</p>
      </form>
    </>
  );
}
