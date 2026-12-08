import Link from 'next/link';
import { requireAccess } from '@/lib/access';
import { getSettings, listVisitors } from '@/lib/data';
import { STAGES, isOverdue, ticketCode } from '@/lib/workflow';
import Ticket from '@/components/Ticket';
import Flash from '@/components/Flash';

export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string; find?: string; member?: string; msg?: string; err?: string }> }) {
  await requireAccess();
  const p = await searchParams;
  const [all, s] = await Promise.all([listVisitors(), getSettings()]);
  const find = (p.find ?? '').trim().toLowerCase();
  const list = all.filter((v) =>
    (!p.member || v.assignee_ids.includes(Number(p.member))) &&
    (!p.show || (p.show === 'overdue' ? isOverdue(v, s.today) : v.stage === p.show)) &&
    (!find || [v.name, v.company, v.category, v.phone, v.sponsor, ticketCode(v.id)].join(' ').toLowerCase().includes(find)));
  return (
    <>
      <Flash msg={p.msg} err={p.err} />
      {p.member && <p className="notice warn">Showing one member’s OVs. <Link href="/visitors">Show all</Link></p>}
      <div className="row"><h1>Visitors</h1><Link href="/visitors/new" className="btn">+ New visitor</Link></div>
      <form className="card two">
        <label>Search<input name="find" defaultValue={p.find} placeholder="Name, company, category, phone, sponsor" /></label>
        <label>Stage
          <select name="show" defaultValue={p.show ?? ''}>
            <option value="">All</option>
            <option value="overdue">Overdue</option>
            {Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <div><button className="btn">Apply</button></div>
      </form>
      {list.length ? <div className="grid">{list.map((v) => <Ticket key={v.id} v={v} today={s.today} />)}</div>
        : <p className="muted">No visitors match.</p>}
    </>
  );
}
