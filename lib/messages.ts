// Ready-to-paste WhatsApp text. WhatsApp reads *stars* as bold.
import { formatDate } from './dates.ts';
import { STAGES, ticketCode, deadlineOf, isOverdue, OPEN_STAGES, type Stage } from './workflow.ts';
import type { Observation, Visitor } from './data.ts';

export function assignmentMessage(v: Visitor): string {
  return [
    `*OV assignment: ${ticketCode(v.id)}*`,
    `Visitor: ${v.name}${v.company ? ' (' + v.company + ')' : ''}`,
    v.category && `Category: ${v.category}`,
    v.phone && `Contact: ${v.phone}`,
    v.sponsor && `Sponsor: ${v.sponsor}`,
    `OV by: ${v.assignees.join(', ') || 'to be assigned'}`,
    `OV date: ${v.ov_date ? formatDate(v.ov_date) + (v.ov_time ? ', ' + v.ov_time : '') + ' (' + v.ov_mode + ')' : 'to be fixed'}`,
    `Complete by: ${formatDate(v.ov_due)}`,
    v.status_text && `Status: ${v.status_text}`,
  ].filter(Boolean).join('\n');
}

export function observationMessage(v: Visitor, o: Observation): string {
  return [
    `*OV observations: ${v.name}${v.company ? ' (' + v.company + ')' : ''}*`,
    v.category && `Category: ${v.category}`,
    `OV by: ${v.assignees.join(', ') || '—'}${v.ov_done_on ? ' on ' + formatDate(v.ov_done_on) : ''}`,
    v.status_text && `Status: ${v.status_text}`,
    `*Observed by:* ${o.name}`,
    `\n*References:* ${o.references_note || '—'}`,
    `*Positives:* ${o.positives || '—'}`,
    `*Negatives:* ${o.negatives || '—'}`,
    `*Recommendation:* ${o.recommendation === 'yes' ? 'Induct' : o.recommendation === 'no' ? 'Do not induct' : '—'}`,
    o.remarks && `*Remarks:* ${o.remarks}`,
  ].filter(Boolean).join('\n');
}

export function statusMessage(visitors: Visitor[], meeting: string, today: string): string {
  const open = visitors.filter((v) => OPEN_STAGES.includes(v.stage as Stage));
  const lines = open.map((v) => {
    const due = deadlineOf(v);
    return `• ${v.name}: ${STAGES[v.stage as Stage]}${v.assignees.length ? ' [' + v.assignees.join(', ') + ']' : ''}` +
      (due ? `, due ${formatDate(due)}` : '') + (isOverdue(v, today) ? ' ⚠️ OVERDUE' : '') + (v.status_text ? `\n   Status: ${v.status_text}` : '');
  });
  const future = visitors.filter((v) => v.stage === 'future').map((v) =>
    `• ${v.name}: ${v.future_kind === 'ov_cancelled' ? 'OV cancelled' : 'not sure'}${v.future_note ? ' (' + v.future_note + ')' : ''}${v.status_text ? ', status: ' + v.status_text : ''}`);
  return [`*OV status. Next meeting ${formatDate(meeting)}*`, lines.length ? lines.join('\n') : 'No open visitors 🎉',
    ...(future.length ? ['*Future reference*\n' + future.join('\n')] : [])].join('\n\n');
}

export function calendarLink(v: Visitor): string {
  if (!v.ov_date) return '';
  const day = v.ov_date.replaceAll('-', '');
  const next = new Date(Date.parse(v.ov_date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10).replaceAll('-', '');
  const p = new URLSearchParams({
    action: 'TEMPLATE', text: `OV: ${v.name}${v.company ? ' (' + v.company + ')' : ''}`,
    dates: `${day}/${next}`, details: `${ticketCode(v.id)}. OV by ${v.assignees.join(', ')}. ${v.ov_time}`,
  });
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}
