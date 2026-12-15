import Link from 'next/link';
import type { Visitor } from '@/lib/data';
import { daysBetween, formatDate } from '@/lib/dates';
import { STAGES, ticketCode, deadlineOf, type Stage } from '@/lib/workflow';

export function DueBadge({ v, today }: { v: Visitor; today: string }) {
  const due = deadlineOf(v);
  if (!due) return null;
  const left = daysBetween(today, due);
  const [tone, label] = left < 0 ? ['bad', `${-left}d overdue`] : left === 0 ? ['warn', 'due today'] : [left <= 2 ? 'warn' : 'calm', `${left}d left`];
  return <span className={`badge ${tone}`}>{label}</span>;
}

export default function Ticket({ v, today }: { v: Visitor; today: string }) {
  const due = deadlineOf(v);
  return (
    <Link href={`/visitors/${v.id}`} className="ticket">
      <div className="row">
        <strong>{v.name}</strong>
        <DueBadge v={v} today={today} />
      </div>
      <div className="muted">{ticketCode(v.id)}{v.company && ` · ${v.company}`}{v.category && ` · ${v.category}`}</div>
      {v.status_text && <div className="status-line">Status: <b>{v.status_text}</b></div>}
      <div className="row">
        <span className={`stage s-${v.stage}`}>{STAGES[v.stage as Stage]}{v.decided_by && ` by ${v.decided_by}`}</span>
        <span className="muted">
          {v.stage === 'voting' ? `${v.yes} yes · ${v.no} no` : v.assignees.join(', ') || (v.stage === 'ov_pending' ? 'Unassigned' : '')}
          {due && ` · by ${formatDate(due)}`}
        </span>
      </div>
    </Link>
  );
}
