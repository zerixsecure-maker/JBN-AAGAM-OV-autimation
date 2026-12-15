'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { q, tx } from '@/lib/db';
import { requireAccess } from '@/lib/access';
import { getSettings, getVisitor, setSetting } from '@/lib/data';
import { addDays, defaultOvDue, isDate } from '@/lib/dates';
import { syncDrive } from '@/lib/sync';
import { OPEN_STAGES, STAGES, folderName, ticketCode } from '@/lib/workflow';

const text = (f: FormData, key: string, max = 200) => String(f.get(key) ?? '').trim().slice(0, max);
const date = (f: FormData, key: string) => { const v = text(f, key); return isDate(v) ? v : null; };
const pick = <T extends string>(f: FormData, key: string, allowed: readonly T[], fallback: T): T => {
  const v = text(f, key) as T; return allowed.includes(v) ? v : fallback;
};
const go = (path: string, kind: 'msg' | 'err', message: string): never =>
  redirect(`${path}?${kind}=${encodeURIComponent(message)}`);

/** Call after any data change: refresh pages and back up to Drive without making the user wait. */
async function changed() {
  revalidatePath('/', 'layout');
  await setSetting('changed_at', new Date().toISOString());
  after(() => syncDrive().catch((e) => console.error('Drive sync failed', e)));
}
async function log(visitorId: number | null, action: string, memberId: number | null = null) {
  await q('INSERT INTO activity (visitor_id, member_id, action) VALUES ($1, $2, $3)', [visitorId, memberId, action]);
}
/** The name picked on the form. Approvals, votes and removals are refused without one. */
async function who(f: FormData, back: string) {
  const id = Number(f.get('by'));
  const [m] = Number.isInteger(id) && id > 0 && id <= 2147483647
    ? await q<{ id: number; name: string }>('SELECT id, name FROM members WHERE id = $1 AND active', [id]) : [];
  if (!m) go(back, 'err', 'Choose your name first');
  return m;
}
async function load(f: FormData) {
  const v = await getVisitor(Number(f.get('id')));
  if (!v) go('/visitors', 'err', 'That visitor no longer exists');
  return v!;
}
const back = (id: number) => `/visitors/${id}`;

// ---------- team and settings ----------

export async function addMember(f: FormData) {
  await requireAccess();
  const name = text(f, 'name', 60);
  if (!name) go('/team', 'err', 'Enter a name');
  const email = text(f, 'email', 120);
  const r = await q('INSERT INTO members (name, email) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id', [name, email]);
  if (!r.length) go('/team', 'err', 'A member with that name already exists');
  await log(null, `added member ${name}`);
  await changed();
  go('/team', 'msg', `${name} added`);
}

export async function updateMember(f: FormData) {
  await requireAccess();
  const active = text(f, 'change') === 'activate';
  const [m] = await q('UPDATE members SET active = $2 WHERE id = $1 RETURNING name', [Number(f.get('id')) || 0, active]);
  if (m) await log(null, `${active ? 'restored' : 'removed'} member ${m.name}`);
  await changed();
  go('/team', 'msg', 'Updated');
}

export async function setEmail(f: FormData) {
  await requireAccess();
  const email = text(f, 'email', 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) go('/team', 'err', 'That email address looks wrong');
  const [m] = await q('UPDATE members SET email = $2 WHERE id = $1 RETURNING name', [Number(f.get('id')) || 0, email]);
  if (m) await log(null, `updated the email of ${m.name}`);
  go('/team', 'msg', 'Email saved');
}

export async function saveSettings(f: FormData) {
  await requireAccess();
  const anchor = date(f, 'meeting');
  const interval = Number(f.get('interval'));
  const voteDays = Number(f.get('vote_days'));
  if (!anchor || !Number.isInteger(interval) || interval < 7 || interval > 60 || !Number.isInteger(voteDays) || voteDays < 1 || voteDays > 14) {
    go('/settings', 'err', 'Check the date, meeting gap (7-60 days) and decision days (1-14)');
  }
  await setSetting('meeting_anchor', anchor!);
  await setSetting('meeting_interval', String(interval));
  await setSetting('vote_days', String(voteDays));
  await log(null, 'changed meeting settings');
  await changed();
  go('/settings', 'msg', 'Saved');
}

export async function syncNow() {
  await requireAccess();
  const r = await syncDrive();
  revalidatePath('/', 'layout');
  go('/settings', r.ok ? 'msg' : 'err', r.ok ? 'Drive backup is up to date' : r.error!);
}

// ---------- visitors ----------

function details(f: FormData) {
  return [
    text(f, 'name', 100), text(f, 'company', 120), text(f, 'category', 120), text(f, 'phone', 30),
    text(f, 'email', 120), text(f, 'sponsor', 100),
    pick(f, 'interested', ['yes', 'maybe', 'no'] as const, 'yes'),
  ] as const;
}

export async function createVisitor(f: FormData) {
  await requireAccess();
  const s = await getSettings();
  const d = details(f);
  if (!d[0]) go('/visitors/new', 'err', 'Visitor name is required');
  // Onboarding only records the visitor. The M-Com decides what happens next at their sitting.
  const [v] = await q(
    `INSERT INTO visitors (name, company, category, phone, email, sponsor, interested, visit_date, stage)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'review') RETURNING id`,
    [...d, date(f, 'visit_date') ?? s.today]);
  await log(v.id, 'onboarded the visitor; waiting for the M-Com decision');
  await changed();
  go(back(v.id), 'msg', 'Visitor onboarded. Upload the orientation form, then take the M-Com decision');
}

export async function editVisitor(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const d = details(f);
  if (!d[0]) go(back(v.id), 'err', 'Visitor name is required');
  await q(
    `UPDATE visitors SET name=$2, company=$3, category=$4, phone=$5, email=$6, sponsor=$7, interested=$8,
     visit_date=$9, updated_at=now() WHERE id=$1`, [v.id, ...d, date(f, 'visit_date') ?? v.visit_date]);
  await log(v.id, 'edited visitor details');
  await changed();
  go(back(v.id), 'msg', 'Details saved');
}

/** The M-Com sitting: proceed to OV, mark a category clash, or close it (not interested etc). */
export async function reviewVisitor(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  const by = await who(f, back(v.id));
  const decision = pick(f, 'decision', ['approve', 'clash', 'drop', 'future'] as const, 'drop');
  const note = text(f, 'note', 1000);
  if (v.stage !== 'review') go(back(v.id), 'err', 'This ticket was already reviewed');
  if (decision === 'clash') {
    const withWhom = text(f, 'clash_with', 300);
    if (!withWhom) go(back(v.id), 'err', 'Say who or what this category clashes with');
    await q(`UPDATE visitors SET stage='clash', clash_with=$2, clash_note=$3, clash_by=$4, clash_on=$5, updated_at=now() WHERE id=$1 AND stage='review'`,
      [v.id, withWhom, note, by.name, s.today]);
    await log(v.id, `M-Com decision: category clash with ${withWhom}`, by.id);
    await changed();
    go(back(v.id), 'msg', 'Marked as a category clash and added to the Category clashes sheet');
  }
  if (decision === 'future') {
    await q(`UPDATE visitors SET stage='future', future_kind='not_sure', future_note=$2, future_by=$3, future_on=$4, updated_at=now() WHERE id=$1 AND stage='review'`,
      [v.id, note, by.name, s.today]);
    await log(v.id, `M-Com decision: not sure, kept for future reference${note ? '. ' + note : ''}`, by.id);
    await changed();
    go(back(v.id), 'msg', 'Kept for future reference');
  }
  const approve = decision === 'approve';
  const r = await q(
    `UPDATE visitors SET stage=$2, ov_due=$3, reviewed_by=$4, decision_note=$5, decided_by=$6, decided_on=$7, updated_at=now() WHERE id=$1 AND stage='review' RETURNING id`,
    [v.id, approve ? 'ov_pending' : 'dropped', approve ? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : null,
      approve ? by.name : '', approve ? '' : note, approve ? '' : by.name, approve ? null : s.today]);
  if (!r.length) go(back(v.id), 'err', 'This ticket was already reviewed');
  await log(v.id, approve ? 'M-Com decision: proceed to OV' : `M-Com decision: not proceeding${note ? '. ' + note : ''}`, by.id);
  await changed();
  go(back(v.id), 'msg', approve ? 'Approved for OV. Assign the OV members next' : 'Closed as not proceeding');
}

/** A free-form status line any M-Com member can set on any ticket. Only the three status columns change. */
export async function setStatus(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const by = await who(f, back(v.id));
  const status = text(f, 'status', 200);
  if (status === v.status_text) go(back(v.id), 'msg', 'Status unchanged');
  await q('UPDATE visitors SET status_text = $2, status_by = $3, status_at = CASE WHEN $2 = \'\' THEN NULL ELSE now() END WHERE id = $1',
    [v.id, status, status ? by.name : '']);
  await log(v.id, status ? `status set to "${status}"` : 'cleared the status', by.id);
  await changed();
  go(back(v.id), 'msg', status ? 'Status updated' : 'Status cleared');
}

/** Take a ticket out of Future reference: plan its OV now, or send it back for the M-Com to decide. */
export async function resumeFuture(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'future') go(back(v.id), 'err', 'This ticket is not in future reference');
  const by = await who(f, back(v.id));
  const s = await getSettings();
  const toOv = text(f, 'to') === 'ov';
  await q(`UPDATE visitors SET stage=$2, ov_due=$3, reviewed_by=CASE WHEN $2='ov_pending' THEN $4 ELSE reviewed_by END,
    future_kind='', updated_at=now() WHERE id=$1 AND stage='future'`,
    [v.id, toOv ? 'ov_pending' : 'review', toOv ? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : null, by.name]);
  await log(v.id, toOv ? 'taken out of future reference: OV to be planned' : 'taken out of future reference: back to M-Com decision', by.id);
  await changed();
  go(back(v.id), 'msg', toOv ? 'Back in play. Plan the OV' : 'Back to the M-Com decision');
}

export async function markClash(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const by = await who(f, back(v.id));
  const withWhom = text(f, 'clash_with', 300);
  if (!OPEN_STAGES.includes(v.stage as never)) go(back(v.id), 'err', 'This ticket is already closed');
  if (!withWhom) go(back(v.id), 'err', 'Say who or what this category clashes with');
  const s = await getSettings();
  await q(`UPDATE visitors SET stage='clash', clash_with=$2, clash_note=$3, clash_by=$4, clash_on=$5, updated_at=now() WHERE id=$1`,
    [v.id, withWhom, text(f, 'clash_note', 1000), by.name, s.today]);
  await log(v.id, `marked as a category clash with ${withWhom}`, by.id);
  await changed();
  go(back(v.id), 'msg', 'Marked as a category clash and added to the Category clashes sheet');
}

/** Tickets are never deleted. Removing one closes it as "not approved" and keeps every record and file. */
export async function removeTicket(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const by = await who(f, back(v.id));
  if (text(f, 'confirm') !== 'REMOVE') go(back(v.id), 'err', 'Type REMOVE to confirm');
  if (v.stage === 'removed') go(back(v.id), 'err', 'Already removed');
  const s = await getSettings();
  await q(`UPDATE visitors SET stage='removed', removed_by=$2, removed_on=$3, removed_reason=$4, updated_at=now() WHERE id=$1`,
    [v.id, by.name, s.today, text(f, 'reason', 500)]);
  await log(v.id, `removed the ticket (was: ${STAGES[v.stage as keyof typeof STAGES]})${text(f, 'reason') ? '. Reason: ' + text(f, 'reason', 500) : ''}`, by.id);
  await changed();
  go(back(v.id), 'msg', 'Ticket removed. Its files stay in Drive under "Not approved"');
}

/** The only way to erase a ticket from the app. Removed tickets only, by name, with the ticket code typed. Drive files and sheet history are left for people to delete by hand. */
export async function deletePermanently(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const by = await who(f, back(v.id));
  if (v.stage !== 'removed') go(back(v.id), 'err', 'Remove the ticket first. Only removed tickets can be deleted');
  if (text(f, 'confirm').toUpperCase() !== ticketCode(v.id)) go(back(v.id), 'err', `Type ${ticketCode(v.id)} to confirm`);
  await log(null, `permanently deleted ${ticketCode(v.id)} ${v.name} (${v.company || 'no company'}) from the app. Drive folder "${folderName(v)}" was left in place`, by.id);
  await q('DELETE FROM visitors WHERE id = $1 AND stage = $2', [v.id, 'removed']);
  await changed();
  go('/visitors', 'msg', `${ticketCode(v.id)} deleted from the app. Its Drive folder and old sheet rows were not touched`);
}

/** Members, date and deadline can change at any time until the OV is marked done. */
export async function scheduleOv(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'ov_pending') go(back(v.id), 'err', 'The OV is no longer pending');
  const ids = f.getAll('members').map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const names = await tx(async (c) => {
    await c.query(
      'UPDATE visitors SET ov_date=$2, ov_time=$3, ov_mode=$4, ov_due=$5, updated_at=now() WHERE id=$1',
      [v.id, date(f, 'ov_date'), text(f, 'ov_time', 30), pick(f, 'ov_mode', ['physical', 'virtual'] as const, 'physical'), date(f, 'ov_due') ?? v.ov_due]);
    await c.query('DELETE FROM assignments WHERE visitor_id=$1', [v.id]);
    const r = await c.query(
      `INSERT INTO assignments (visitor_id, member_id) SELECT $1, id FROM members WHERE id = ANY($2) AND active
       RETURNING (SELECT name FROM members WHERE id = member_id) AS name`, [v.id, ids]);
    return r.rows.map((x) => x.name);
  });
  const newDate = date(f, 'ov_date');
  const had = Boolean(v.ov_date) || v.assignees.length > 0;
  const changedPlan = newDate !== v.ov_date || names.join(',') !== [...v.assignees].join(',');
  if (changedPlan && (newDate || names.length)) {
    await q('INSERT INTO ov_history (visitor_id, event, ov_date, ov_time, members, by_name) VALUES ($1,$2,$3,$4,$5,$6)',
      [v.id, had ? 'rescheduled' : 'scheduled', newDate, text(f, 'ov_time', 30), names.join(', '), '']);
  }
  await log(v.id, `OV plan: ${names.join(', ') || 'unassigned'}; date ${date(f, 'ov_date') ?? 'not fixed'}; due ${date(f, 'ov_due') ?? v.ov_due}`);
  await changed();
  go(back(v.id), 'msg', 'OV plan saved');
}

/** Each member who went for the OV writes their own observations. */
/** The OV fell through. The attempt is kept on record and the ticket moves to Future reference. */
export async function cancelOv(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'ov_pending') go(back(v.id), 'err', 'There is no pending OV to cancel');
  const by = await who(f, back(v.id));
  const reason = text(f, 'reason', 500);
  await tx(async (c) => {
    await c.query('INSERT INTO ov_history (visitor_id, event, ov_date, ov_time, members, reason, by_name) VALUES ($1,\'cancelled\',$2,$3,$4,$5,$6)',
      [v.id, v.ov_date, v.ov_time, v.assignees.join(', '), reason, by.name]);
    await c.query(`UPDATE visitors SET stage='future', future_kind='ov_cancelled', future_note=$2, future_by=$3, future_on=$4, ov_date=NULL, ov_time='', updated_at=now() WHERE id=$1`,
      [v.id, reason, by.name, (await getSettings()).today]);
    await c.query('DELETE FROM assignments WHERE visitor_id=$1', [v.id]);
  });
  await log(v.id, `OV cancelled, moved to future reference${v.ov_date ? ' (was ' + v.ov_date + ')' : ''}${reason ? '. Reason: ' + reason : ''}`, by.id);
  await changed();
  go(back(v.id), 'msg', 'OV cancelled. The ticket is kept under Future reference');
}

export async function saveObservation(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (!['ov_pending', 'discussion'].includes(v.stage)) go(back(v.id), 'err', 'Observations can no longer be changed');
  const by = await who(f, back(v.id));
  if (!v.assignee_ids.includes(by.id)) go(back(v.id), 'err', `${by.name} is not assigned to this OV. Add them in the OV plan first`);
  await q(
    `INSERT INTO observations (visitor_id, member_id, references_note, positives, negatives, recommendation, remarks)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (visitor_id, member_id) DO UPDATE SET references_note=$3, positives=$4, negatives=$5, recommendation=$6, remarks=$7, updated_at=now()`,
    [v.id, by.id, text(f, 'references_note', 3000), text(f, 'positives', 3000), text(f, 'negatives', 3000),
      pick(f, 'recommendation', ['', 'yes', 'no'] as const, ''), text(f, 'remarks', 3000)]);
  await q('UPDATE visitors SET updated_at=now() WHERE id=$1', [v.id]);
  await log(v.id, 'saved OV observations', by.id);
  await changed();
  go(back(v.id), 'msg', `Observations saved for ${by.name}. Use Share on WhatsApp below`);
}

export async function completeOv(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  if (v.stage !== 'ov_pending') go(back(v.id), 'err', 'The OV is already marked done');
  const by = await who(f, back(v.id));
  const doneOn = date(f, 'ov_done_on') ?? s.today;
  if (doneOn > s.today) go(back(v.id), 'err', 'The OV date cannot be in the future');
  if (!v.assignees.length) go(back(v.id), 'err', 'Assign the OV members first');
  const [{ n }] = await q<{ n: number }>('SELECT count(*)::int AS n FROM observations WHERE visitor_id = $1', [v.id]);
  if (!n) go(back(v.id), 'err', 'Add at least one member’s observations first');
  await q(`UPDATE visitors SET stage='discussion', ov_done_on=$2, vote_due=$3, updated_at=now() WHERE id=$1 AND stage='ov_pending'`,
    [v.id, doneOn, addDays(doneOn, s.voteDays)]);
  await log(v.id, 'marked the OV done; discussion open', by.id);
  await changed();
  go(back(v.id), 'msg', 'OV done. After the discussion, set the category, inclusions and exclusions to start voting');
}

/** Saves the category, inclusions and exclusions. With intent=start it also opens voting. */
export async function saveCategory(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (!['discussion', 'voting', 'approved'].includes(v.stage)) go(back(v.id), 'err', 'Not available at this stage');
  const by = await who(f, back(v.id));
  const category = text(f, 'category', 120), inclusions = text(f, 'inclusions', 2000), exclusions = text(f, 'exclusions', 2000);
  const start = text(f, 'intent') === 'start';
  if (start && (v.stage !== 'discussion' || !category || !inclusions || !exclusions)) {
    go(back(v.id), 'err', 'Fill in the category, inclusions and exclusions to start voting');
  }
  await q(`UPDATE visitors SET category=$2, inclusions=$3, exclusions=$4, stage=CASE WHEN $5 THEN 'voting' ELSE stage END, updated_at=now() WHERE id=$1`,
    [v.id, category, inclusions, exclusions, start]);
  await log(v.id, start ? 'defined the category, inclusions and exclusions; voting started' : 'updated the category, inclusions and exclusions', by.id);
  await changed();
  go(back(v.id), 'msg', start ? 'Voting started. Send the voting mail to the M-Com below' : 'Saved');
}

export async function castVote(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'voting') go(back(v.id), 'err', 'Voting is not open');
  const by = await who(f, back(v.id));
  const vote = text(f, 'vote') as 'yes' | 'no' | 'abstain';
  if (!['yes', 'no', 'abstain'].includes(vote)) go(back(v.id), 'err', 'Choose a vote');
  await q(
    `INSERT INTO votes (visitor_id, member_id, vote, comment) VALUES ($1, $2, $3, $4)
     ON CONFLICT (visitor_id, member_id) DO UPDATE SET vote=$3, comment=$4, updated_at=now()`,
    [v.id, by.id, vote, text(f, 'comment', 1000)]);
  await q('UPDATE visitors SET updated_at=now() WHERE id=$1', [v.id]);
  await log(v.id, `voted ${vote}`, by.id);
  await changed();
  go(back(v.id), 'msg', `Vote saved for ${by.name}`);
}

export async function extendVoting(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const due = date(f, 'vote_due');
  if (!['discussion', 'voting'].includes(v.stage) || !due) go(back(v.id), 'err', 'Pick a new date');
  await q('UPDATE visitors SET vote_due=$2, updated_at=now() WHERE id=$1', [v.id, due]);
  await log(v.id, `moved the decision deadline to ${due}`);
  await changed();
  go(back(v.id), 'msg', 'Deadline changed');
}

export async function decide(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  const decision = text(f, 'decision');
  if (!['approved', 'rejected'].includes(decision)) go(back(v.id), 'err', 'Choose approve or reject');
  const by = await who(f, back(v.id));
  const r = await q(
    `UPDATE visitors SET stage=$2, decision_note=$3, decided_on=$4, decided_by=$5, updated_at=now() WHERE id=$1 AND stage='voting' RETURNING id`,
    [v.id, decision, text(f, 'decision_note', 1000), s.today, by.name]);
  if (!r.length) go(back(v.id), 'err', 'Voting is not open');
  await log(v.id, `${decision} (votes ${v.yes} yes, ${v.no} no, ${v.abstain} abstain)`, by.id);
  await changed();
  go(back(v.id), 'msg', `Marked ${decision} by ${by.name}`);
}

export async function saveInduction(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'approved') go(back(v.id), 'err', 'Only approved visitors can be inducted');
  await q('UPDATE visitors SET induction_date=$2, inducted=$3, updated_at=now() WHERE id=$1', [v.id, date(f, 'induction_date'), f.get('inducted') === 'on']);
  await log(v.id, 'updated induction');
  await changed();
  go(back(v.id), 'msg', 'Induction saved');
}

export async function reopen(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  if (OPEN_STAGES.includes(v.stage as never)) go(back(v.id), 'err', 'This ticket is already open');
  const by = await who(f, back(v.id));
  const stage = v.ov_done_on ? 'discussion' : v.reviewed_by ? 'ov_pending' : 'review';
  await q(
    `UPDATE visitors SET stage=$2, decided_on=NULL, decided_by='', decision_note='', inducted=false, removed_by='', removed_on=NULL, removed_reason='', future_kind='', future_note='', future_by='', future_on=NULL,
     vote_due=CASE WHEN $2 = 'discussion' THEN $3::date ELSE vote_due END,
     ov_due=CASE WHEN $2 = 'ov_pending' THEN $4::date ELSE ov_due END,
     interested=CASE WHEN interested='no' THEN 'maybe' ELSE interested END, updated_at=now() WHERE id=$1`,
    [v.id, stage, addDays(s.today, s.voteDays), defaultOvDue(s.today, s.meeting, s.voteDays, s.interval)]);
  await log(v.id, `reopened the ticket (back to ${STAGES[stage]})`, by.id);
  await changed();
  go(back(v.id), 'msg', 'Reopened');
}
