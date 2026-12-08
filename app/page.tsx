import Link from 'next/link';
import { requireMember } from '@/lib/auth';
import { activeMembers, getSettings, listVisitors, type Visitor } from '@/lib/data';
import { q } from '@/lib/db';
import { daysBetween, formatDate, addDays } from '@/lib/dates';
import { OPEN_STAGES, isOverdue, deadlineOf, type Stage } from '@/lib/workflow';
import { statusMessage } from '@/lib/messages';
import { driveConfigured } from '@/lib/drive';
import Ticket from '@/components/Ticket';
import Flash from '@/components/Flash';
import Copy from '@/components/Copy';

const byDeadline = (a: Visitor, b: Visitor) => (deadlineOf(a) ?? '9999').localeCompare(deadlineOf(b) ?? '9999');

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const me = await requireMember();
  const [visitors, members, s, votes] = await Promise.all([
    listVisitors(), activeMembers(), getSettings(),
    q<{ visitor_id: number; member_id: number }>('SELECT visitor_id, member_id FROM votes'),
  ]);
  const open = visitors.filter((v) => OPEN_STAGES.includes(v.stage as Stage)).sort(byDeadline);
  const count = (stage: Stage) => visitors.filter((v) => v.stage === stage).length;
  const overdue = open.filter((v) => isOverdue(v, s.today));
  const voting = open.filter((v) => v.stage === 'voting');
  const hasVoted = (v: number, m: number) => votes.some((x) => x.visitor_id === v && x.member_id === m);
  const mine = open.filter((v) =>
    (v.stage === 'ov_pending' && v.assignee_ids.includes(me.id)) || (v.stage === 'voting' && !hasVoted(v.id, me.id)));
  const cycleStart = addDays(s.meeting, -s.interval);
  const decided = visitors.filter((v) => v.decided_on && v.decided_on > cycleStart);
  const daysLeft = daysBetween(s.today, s.meeting);
  const workload = members.map((m) => {
    const pending = open.filter((v) => v.stage === 'ov_pending' && v.assignee_ids.includes(m.id));
    return {
      ...m,
      pending: pending.length,
      late: pending.filter((v) => isOverdue(v, s.today)).length,
      done: visitors.filter((v) => v.ov_done_on && v.assignee_ids.includes(m.id)).length,
      toVote: voting.filter((v) => !hasVoted(v.id, m.id)).length,
      names: pending.map((v) => v.name).join(', '),
    };
  }).sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name));

  return (
    <>
      <Flash {...await searchParams} />
      <div className="row">
        <div>
          <h1>Next meeting: {formatDate(s.meeting)}</h1>
          <p className="muted">
            {daysLeft === 0 ? 'Today' : `${daysLeft} day(s) to go`} · {open.length} open visitor(s) to close · {decided.length} decided this cycle
          </p>
        </div>
        <Link href="/visitors/new" className="btn">+ New visitor</Link>
      </div>

      <div className="stats">
        <Link className="stat" href="/visitors?show=review"><b>{count('review')}</b>Awaiting review</Link>
        <Link className="stat" href="/visitors?show=ov_pending"><b>{count('ov_pending')}</b>OV pending</Link>
        <Link className="stat" href="/visitors?show=voting"><b>{voting.length}</b>In voting</Link>
        <Link className={`stat ${overdue.length ? 'bad' : ''}`} href="/visitors?show=overdue"><b>{overdue.length}</b>Overdue</Link>
        <Link className="stat" href="/visitors?show=approved"><b>{count('approved')}</b>Approved</Link>
      </div>

      <h2>Your actions</h2>
      {mine.length ? <div className="grid">{mine.map((v) => <Ticket key={v.id} v={v} today={s.today} />)}</div>
        : <p className="muted">Nothing is waiting on you.</p>}

      <h2>All open visitors, most urgent first</h2>
      {open.length ? <div className="grid">{open.map((v) => <Ticket key={v.id} v={v} today={s.today} />)}</div>
        : <p className="muted">No open visitors.</p>}
      <p><Copy text={statusMessage(visitors, s.meeting, s.today)} label="Copy status for the group" /></p>

      <div className="card">
        <h2>M-Com workload</h2>
        <div className="scroll">
          <table>
            <thead><tr><th>Member</th><th>OV pending</th><th>Overdue</th><th>Votes to give</th><th>OVs done</th><th>Pending for</th></tr></thead>
            <tbody>
              {workload.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td><td>{m.pending}</td>
                  <td>{m.late ? <span className="badge bad">{m.late}</span> : 0}</td>
                  <td>{m.toVote}</td><td>{m.done}</td><td className="muted">{m.names || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className={`notice ${!driveConfigured() || s.syncError ? 'warn' : 'ok'}`}>
        {!driveConfigured() ? 'Google Drive backup is not connected yet.'
          : s.syncError ? `Last Drive backup failed: ${s.syncError}`
          : s.lastSync ? `Drive backup updated ${new Date(s.lastSync).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`
          : 'Drive backup has not run yet.'}{' '}
        <Link href="/settings">Settings</Link>
      </p>
    </>
  );
}
