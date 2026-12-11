import { createVisitor } from '../../actions';
import { requireAccess } from '@/lib/access';
import { getSettings } from '@/lib/data';
import VisitorFields from '@/components/VisitorFields';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAccess();
  const s = await getSettings();
  return (
    <>
      <h1>New visitor</h1>
      <Flash {...await searchParams} />
      <form action={createVisitor} className="card">
        <VisitorFields today={s.today} />
        <Submit>Create ticket</Submit>
        <p className="muted">Saving only onboards the visitor. The M-Com decides later, at their sitting, whether to proceed, mark a category clash or close it. Upload the orientation form on the ticket.</p>
      </form>
    </>
  );
}
