import Link from 'next/link';
import { requireAccess } from '@/lib/access';
import { getSettings, listVisitors } from '@/lib/data';
import { formatDate } from '@/lib/dates';
import { OPEN_STAGES, STAGES, deadlineOf, ticketCode, type Stage } from '@/lib/workflow';
import { DueBadge } from '@/components/Ticket';

export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string; find?: string }> }) {
  await requireAccess();
  const p = await searchParams;
  const [all, s] = await Promise.all([listVisitors(), getSettings()]);
  const scope = p.show ?? 'open';
  const find = (p.find ?? '').toLowerCase();
  const pool = all.filter((v) => scope === 'all' ? true : scope === 'future' ? v.stage === 'future' : OPEN_STAGES.includes(v.stage as Stage));
  const rows = pool
    .filter((v) => !find || `${v.name} ${v.company} ${v.status_text}`.toLowerCase().includes(find))
    .sort((a, b) => Number(Boolean(b.status_text)) - Number(Boolean(a.status_text)) || +(b.status_at ?? 0) - +(a.status_at ?? 0) || (deadlineOf(a) ?? '9999').localeCompare(deadlineOf(b) ?? '9999'));
  const stamp = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      <h1>Ticket status</h1>
      <p className="muted">The latest status line for each ticket. Open a ticket to change it.</p>
      <form className="row" method="get">
        <select name="show" defaultValue={scope}>
          <option value="open">Open tickets</option>
          <option value="future">Future reference</option>
          <option value="all">All tickets</option>
        </select>
        <input name="find" placeholder="Search name, company or status" defaultValue={p.find ?? ''} />
        <button className="btn secondary" type="submit">Show</button>
      </form>
      <p className="muted">{rows.length} ticket(s) · {rows.filter((v) => v.status_text).length} with a status</p>
      <div className="scroll">
        <table>
          <thead><tr><th>Ticket</th><th>Visitor</th><th>Stage</th><th>Status</th><th>Updated</th><th>Due</th></tr></thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id}>
                <td>{ticketCode(v.id)}</td>
                <td><Link href={`/visitors/${v.id}`}><b>{v.name}</b></Link>{v.company && <span className="muted"> · {v.company}</span>}</td>
                <td><span className={`stage s-${v.stage}`}>{STAGES[v.stage as Stage]}</span></td>
                <td>{v.status_text ? <b>{v.status_text}</b> : <span className="muted">No status</span>}</td>
                <td className="muted">{v.status_by ? `${v.status_by}, ${stamp(v.status_at!)}` : '—'}</td>
                <td>{deadlineOf(v) ? <>{formatDate(deadlineOf(v)!)} <DueBadge v={v} today={s.today} /></> : '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="muted">Nothing matches.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
