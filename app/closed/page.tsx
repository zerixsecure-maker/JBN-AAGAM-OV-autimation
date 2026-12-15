import Link from 'next/link';
import { requireAccess } from '@/lib/access';
import { getOvHistory, listVisitors, type Visitor } from '@/lib/data';
import { formatDate } from '@/lib/dates';
import { STAGES, ticketCode, type Stage } from '@/lib/workflow';

// Every group is computed from each ticket's current stage, so a ticket that is moved or reopened changes group straight away.
const GROUPS: { key: Stage; title: string }[] = [
  { key: 'future', title: 'Future reference' },
  { key: 'rejected', title: 'Rejected' },
  { key: 'dropped', title: 'Not proceeding' },
  { key: 'clash', title: 'Category clash' },
  { key: 'removed', title: 'Removed' },
];

function why(v: Visitor): { reason: string; by: string; on: string | null } {
  switch (v.stage) {
    case 'future': return { reason: `${v.future_kind === 'ov_cancelled' ? 'OV cancelled' : 'Not sure'}${v.future_note ? ': ' + v.future_note : ''}`, by: v.future_by, on: v.future_on };
    case 'clash': return { reason: `Clashes with ${v.clash_with}${v.clash_note ? '. ' + v.clash_note : ''}`, by: v.clash_by, on: v.clash_on };
    case 'removed': return { reason: v.removed_reason, by: v.removed_by, on: v.removed_on };
    default: return { reason: v.decision_note, by: v.decided_by, on: v.decided_on };
  }
}

export default async function Page({ searchParams }: { searchParams: Promise<{ group?: string; find?: string }> }) {
  await requireAccess();
  const p = await searchParams;
  const [all, history] = await Promise.all([listVisitors(), getOvHistory()]);
  const closed = all.filter((v) => GROUPS.some((g) => g.key === v.stage));
  const group = GROUPS.find((g) => g.key === p.group)?.key ?? null;
  const find = (p.find ?? '').toLowerCase();
  const rows = closed
    .filter((v) => (!group || v.stage === group) && (!find || `${v.name} ${v.company} ${v.category} ${v.status_text}`.toLowerCase().includes(find)))
    .sort((a, b) => (why(b).on ?? '').localeCompare(why(a).on ?? '') || b.id - a.id);
  const cancels = (id: number) => history.filter((h) => h.visitor_id === id && h.event === 'cancelled').length;
  return (
    <>
      <h1>Closed and parked visitors</h1>
      <p className="muted">Cancelled, kept for future, rejected, not proceeding, category clash and removed tickets. This list always follows each ticket’s current stage: if a ticket is moved or reopened it changes group here too.</p>
      <p>
        <Link className={`chip ${group ? '' : 'on'}`} href="/closed">All ({closed.length})</Link>{' '}
        {GROUPS.map((g) => (
          <Link key={g.key} className={`chip ${group === g.key ? 'on' : ''}`} href={`/closed?group=${g.key}`}>
            {g.title} ({closed.filter((v) => v.stage === g.key).length})
          </Link>
        ))}
      </p>
      <form className="row" method="get">
        {group && <input type="hidden" name="group" value={group} />}
        <input name="find" placeholder="Search name, company, category or status" defaultValue={p.find ?? ''} />
        <button className="btn secondary" type="submit">Search</button>
      </form>
      <div className="scroll">
        <table>
          <thead><tr><th>Ticket</th><th>Visitor</th><th>Now</th><th>Why</th><th>By and when</th><th>Status</th><th>OVs cancelled</th></tr></thead>
          <tbody>
            {rows.map((v) => {
              const w = why(v);
              return (
                <tr key={v.id}>
                  <td>{ticketCode(v.id)}</td>
                  <td><Link href={`/visitors/${v.id}`}><b>{v.name}</b></Link>{v.company && <span className="muted"> · {v.company}</span>}{v.category && <div className="muted">{v.category}</div>}</td>
                  <td><span className={`stage s-${v.stage}`}>{STAGES[v.stage as Stage]}</span></td>
                  <td className="pre">{w.reason || <span className="muted">—</span>}</td>
                  <td className="muted">{w.by || '—'}{w.on && `, ${formatDate(w.on)}`}</td>
                  <td>{v.status_text || <span className="muted">—</span>}</td>
                  <td>{cancels(v.id) || '—'}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} className="muted">Nothing here.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
