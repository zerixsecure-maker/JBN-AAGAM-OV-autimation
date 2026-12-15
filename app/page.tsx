import Link from 'next/link';
import { requireAccess } from '@/lib/access';
import { activeMembers, getAllObservations, getOvHistory, getSettings, listVisitors, type Visitor } from '@/lib/data';
import { q } from '@/lib/db';
import { daysBetween, formatDate, addDays, weekStart } from '@/lib/dates';
import { OPEN_STAGES, STAGES, ticketCode, isOverdue, deadlineOf, type Stage } from '@/lib/workflow';
import { statusMessage } from '@/lib/messages';
import { driveConfigured } from '@/lib/drive';
import Ticket from '@/components/Ticket';
import Flash from '@/components/Flash';
import Copy from '@/components/Copy';
import { Bars, Donut, Ring } from '@/components/Charts';

const byDeadline = (a: Visitor, b: Visitor) => (deadlineOf(a) ?? '9999').localeCompare(deadlineOf(b) ?? '9999');

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAccess();
  const [obsAll, ovEvents] = await Promise.all([getAllObservations(), getOvHistory()]);
  const cancelled = ovEvents.filter((e) => e.event === 'cancelled');
  const [visitors, members, s, votes] = await Promise.all([
    listVisitors(), activeMembers(), getSettings(),
    q<{ visitor_id: number; member_id: number }>('SELECT visitor_id, member_id FROM votes'),
  ]);
  const open = visitors.filter((v) => OPEN_STAGES.includes(v.stage as Stage)).sort(byDeadline);
  const count = (stage: Stage) => visitors.filter((v) => v.stage === stage).length;
  const overdue = open.filter((v) => isOverdue(v, s.today));
  const voting = open.filter((v) => v.stage === 'voting');
  const hasVoted = (v: number, m: number) => votes.some((x) => x.visitor_id === v && x.member_id === m);
  const cycleStart = addDays(s.meeting, -s.interval);
  const decided = visitors.filter((v) => v.decided_on && v.decided_on > cycleStart);
  const daysLeft = daysBetween(s.today, s.meeting);
  const decidedAll = visitors.filter((v) => v.decided_on && ['approved', 'rejected'].includes(v.stage));
  const approvedAll = decidedAll.filter((v) => v.stage === 'approved').length;
  const speeds = decidedAll.map((v) => daysBetween(v.visit_date, v.decided_on!));
  const avgDays = speeds.length ? Math.round(speeds.reduce((a, b) => a + b, 0) / speeds.length) : null;
  const pipeline = [
    { label: 'Awaiting review', value: count('review'), color: '#8a8f98' },
    { label: 'OV pending', value: count('ov_pending'), color: '#3b6ea5' },
    { label: 'Discussion', value: count('discussion'), color: '#c2b13a' },
    { label: 'Voting', value: count('voting'), color: '#7d5ba6' },
    { label: 'Approved', value: count('approved'), color: '#2f7d57' },
    { label: 'Future reference', value: count('future'), color: '#d9822b' },
    { label: 'Not approved', value: count('rejected') + count('dropped') + count('removed'), color: '#8a1c2b' },
    { label: 'Category clash', value: count('clash'), color: '#8a8f98' },
  ];
  const thisWeek = weekStart(s.today);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(thisWeek, -7 * (7 - i)));
  const perWeek = weeks.map((w) => ({
    label: new Date(w + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    value: visitors.filter((v) => weekStart(v.visit_date) === w).length,
  }));
  const cycleTotal = open.length + decided.length;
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
        <Link className="stat" href="/visitors?show=discussion"><b>{count('discussion')}</b>In discussion</Link>
        <Link className="stat" href="/visitors?show=voting"><b>{voting.length}</b>In voting</Link>
        <Link className={`stat ${overdue.length ? 'bad' : ''}`} href="/visitors?show=overdue"><b>{overdue.length}</b>Overdue</Link>
        <Link className="stat" href="/visitors?show=approved"><b>{count('approved')}</b>Approved</Link>
      </div>

      <section className="card">
        <div className="row">
          <h2>Ticket status</h2>
          <Link className="btn secondary" href="/status">View all statuses</Link>
        </div>
        <p>
          <b>{open.filter((v) => v.status_text).length}</b> of {open.length} open tickets have a status
          {open.some((v) => !v.status_text) && <> · <span className="muted">{open.filter((v) => !v.status_text).length} without one</span></>}
        </p>
        {[...open].filter((v) => v.status_text).sort((a, b) => +(b.status_at ?? 0) - +(a.status_at ?? 0)).slice(0, 3).map((v) => (
          <p key={v.id} className="status-line"><Link href={`/visitors/${v.id}`}><b>{v.name}</b></Link>: {v.status_text}</p>
        ))}
      </section>

      <section className="card">
        <div className="row">
          <h2>Closed and parked</h2>
          <Link className="btn secondary" href="/closed">View list</Link>
        </div>
        <p>
          {[['future', 'Future reference'], ['rejected', 'Rejected'], ['dropped', 'Not proceeding'], ['clash', 'Category clash'], ['removed', 'Removed']].map(([k, label]) => (
            <Link key={k} className="chip" href={`/closed?group=${k}`}>{label} ({count(k as Stage)})</Link>
          ))}
        </p>
      </section>

      <div className="charts">
        <div className="card"><h2>Where visitors are now</h2><Donut data={pipeline} sub="visitors" /></div>
        <div className="card"><h2>This meeting cycle</h2><Ring value={decided.length} total={cycleTotal} label="visitors decided out of those open or decided since the last meeting" /></div>
        <div className="card"><h2>New visitors per week</h2><Bars data={perWeek} /></div>
        <div className="card"><h2>OVs pending per member</h2><Bars horizontal data={workload.filter((m) => m.pending || m.toVote).map((m) => ({ label: m.name, value: m.pending }))} color="#3b6ea5" />
          {!workload.some((m) => m.pending) && <p className="muted">No OVs pending.</p>}</div>
        <div className="card"><h2>Outcomes so far</h2>
          <p><b>{decidedAll.length ? Math.round((approvedAll / decidedAll.length) * 100) : 0}%</b> approved ({approvedAll} of {decidedAll.length} decided)</p>
          <p><b>{avgDays ?? '—'}</b> days on average from visit to decision</p>
          <p><b>{count('clash')}</b> category clash(es) recorded</p></div>
      </div>

      <div className="charts">
        <section className="card">
          <h2>OV observations ({obsAll.length})</h2>
          {obsAll.length === 0 && <p className="muted">No observations yet.</p>}
          <div className="obs-feed">
            {[...new Set(obsAll.map((o) => o.visitor_id))].map((vid) => {
              const rows = obsAll.filter((o) => o.visitor_id === vid);
              return (
                <div className="obs" key={vid}>
                  <Link href={`/visitors/${vid}`}><b>{rows[0].visitor}</b></Link>
                  {rows.map((o) => (
                    <p key={o.member_id} className="pre">
                      <b>{o.name}</b> <span className="muted">({o.recommendation === 'yes' ? 'induct' : o.recommendation === 'no' ? 'do not induct' : 'no recommendation'})</span>
                      {o.positives && <><br />+ {o.positives}</>}{o.negatives && <><br />− {o.negatives}</>}{o.remarks && <><br />{o.remarks}</>}
                    </p>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
        <section className="card">
          <h2>Future reference ({count('future')})</h2>
          <p className="muted">Cancelled OVs and visitors the M-Com is not sure about. Kept for the future.</p>
          {count('future') === 0 && <p className="muted">Nothing here yet.</p>}
          <ul className="status-list obs-feed">
            {visitors.filter((v) => v.stage === 'future').map((v) => (
              <li key={v.id}>
                <Link href={`/visitors/${v.id}`}><b>{v.name}</b></Link>{v.company && ` · ${v.company}`}{' '}
                <span className="badge warn">{v.future_kind === 'ov_cancelled' ? 'OV cancelled' : 'Not sure'}</span>
                {v.future_note && <> · <i>{v.future_note}</i></>}
                {v.status_text && <><br />Status: <b>{v.status_text}</b></>}
                <span className="muted"> · {v.future_by}{v.future_on && `, ${formatDate(v.future_on)}`}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Cancelled OVs ({cancelled.length})</h2>
          <p className="muted">Kept for tracking. Open the ticket to plan a new OV.</p>
          {cancelled.length === 0 && <p className="muted">No OV has been cancelled.</p>}
          <ul className="status-list obs-feed">
            {cancelled.map((e) => (
              <li key={e.id}>
                <Link href={`/visitors/${e.visitor_id}`}><b>{e.visitor}</b></Link>: {e.ov_date ? formatDate(e.ov_date) : 'no date'} · {e.members || 'no members'}
                {e.reason && <> · <i>{e.reason}</i></>} <span className="muted">· {e.by_name}, {e.created_at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <h2>All open visitors, most urgent first</h2>
      {open.length ? <div className="grid">{open.map((v) => <Ticket key={v.id} v={v} today={s.today} />)}</div>
        : <p className="muted">No open visitors.</p>}
      <p><Copy text={statusMessage(visitors, s.meeting, s.today)} label="Copy status for the group" /></p>

      <div className="card">
        <h2>M-Com workload</h2>
        <p className="muted">Tap a name to see that member’s visitors.</p>
        <div className="scroll">
          <table>
            <thead><tr><th>Member</th><th>OV pending</th><th>Overdue</th><th>Votes to give</th><th>OVs done</th><th>Pending for</th></tr></thead>
            <tbody>
              {workload.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/visitors?member=${m.id}`}>{m.name}</Link></td><td>{m.pending}</td>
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
