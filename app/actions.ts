'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { q, tx } from '@/lib/db';
import { requireAccess } from '@/lib/access';
import { getSettings, getVisitor, setSetting } from '@/lib/data';
import { addDays, defaultOvDue, isDate } from '@/lib/dates';
import { syncDrive } from '@/lib/sync';

const text = (f: FormData, key: string, max = 200) => String(f.get(key) ?? '').trim().slice(0, max);
const date = (f: FormData, key: string) => { const v = text(f, key); return isDate(v) ? v : null; };
const pick = <T extends string>(f: FormData, key: string, allowed: readonly T[], fallback: T): T => {
  const v = text(f, key) as T; return allowed.includes(v) ? v : fallback;
};
const go = (path: string, kind: 'msg' | 'err', message: string): never =>
  redirect(`${path}?${kind}=${encodeURIComponent(message)}`);

/** Call after any data change: refresh pages and back up to Drive without making the user wait. */
function changed() {
  revalidatePath('/', 'layout');
  after(() => syncDrive().catch((e) => console.error('Drive sync failed', e)));
}
async function log(visitorId: number | null, action: string, memberId: number | null = null) {
  await q('INSERT INTO activity (visitor_id, member_id, action) VALUES ($1, $2, $3)', [visitorId, memberId, action]);
}
/** The name picked on the form. Approvals, votes and deletions are refused without one. */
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

// ---------- team and settings ----------

export async function addMember(f: FormData) {
  await requireAccess();
  const name = text(f, 'name', 60);
  if (!name) go('/team', 'err', 'Enter a name');
  const r = await q('INSERT INTO members (name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id', [name]);
  if (!r.length) go('/team', 'err', 'A member with that name already exists');
  await log(null, `added member ${name}`);
  changed();
  go('/team', 'msg', `${name} added`);
}

export async function updateMember(f: FormData) {
  await requireAccess();
  const active = text(f, 'change') === 'activate';
  const [m] = await q('UPDATE members SET active = $2 WHERE id = $1 RETURNING name', [Number(f.get('id')) || 0, active]);
  if (m) await log(null, `${active ? 'restored' : 'removed'} member ${m.name}`);
  changed();
  go('/team', 'msg', 'Updated');
}

export async function saveSettings(f: FormData) {
  await requireAccess();
  const anchor = date(f, 'meeting');
  const interval = Number(f.get('interval'));
  const voteDays = Number(f.get('vote_days'));
  if (!anchor || !Number.isInteger(interval) || interval < 7 || interval > 60 || !Number.isInteger(voteDays) || voteDays < 1 || voteDays > 14) {
    go('/settings', 'err', 'Check the date, meeting gap (7-60 days) and voting days (1-14)');
  }
  await setSetting('meeting_anchor', anchor!);
  await setSetting('meeting_interval', String(interval));
  await setSetting('vote_days', String(voteDays));
  await log(null, 'changed meeting settings');
  changed();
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
  const approved = text(f, 'next') !== 'review';
  const stage = d[6] === 'no' ? 'dropped' : approved ? 'ov_pending' : 'review';
  const by = stage === 'ov_pending' ? await who(f, '/visitors/new') : null;
  const ovDue = stage === 'ov_pending' ? date(f, 'ov_due') ?? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : null;
  const [v] = await q(
    `INSERT INTO visitors (name, company, category, phone, email, sponsor, interested, visit_date, stage, ov_due, reviewed_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [...d, date(f, 'visit_date') ?? s.today, stage, ovDue, by?.name ?? '']);
  await log(v.id, stage === 'ov_pending' ? 'created the ticket (approved for OV)' : 'created the ticket', by?.id ?? null);
  changed();
  go(`/visitors/${v.id}`, 'msg', stage === 'ov_pending' ? 'Ticket created. Assign the OV members next' : 'Saved');
}

export async function editVisitor(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const d = details(f);
  if (!d[0]) go(`/visitors/${v.id}`, 'err', 'Visitor name is required');
  await q(
    `UPDATE visitors SET name=$2, company=$3, category=$4, phone=$5, email=$6, sponsor=$7, interested=$8,
     visit_date=$9, updated_at=now() WHERE id=$1`, [v.id, ...d, date(f, 'visit_date') ?? v.visit_date]);
  await log(v.id, 'edited visitor details');
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Details saved');
}

export async function reviewVisitor(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  const by = await who(f, `/visitors/${v.id}`);
  const approve = text(f, 'decision') === 'approve';
  const r = await q(
    `UPDATE visitors SET stage=$2, ov_due=$3, reviewed_by=$4, updated_at=now() WHERE id=$1 AND stage='review' RETURNING id`,
    [v.id, approve ? 'ov_pending' : 'dropped', approve ? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : null,
      approve ? by.name : '']);
  if (!r.length) go(`/visitors/${v.id}`, 'err', 'This ticket was already reviewed');
  await log(v.id, approve ? 'approved for OV' : 'marked as not proceeding', by.id);
  changed();
  go(`/visitors/${v.id}`, 'msg', approve ? 'Approved for OV' : 'Closed');
}

/** Members, date and deadline can change at any time until the OV is marked done. */
export async function scheduleOv(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'ov_pending') go(`/visitors/${v.id}`, 'err', 'The OV is no longer pending');
  const ids = f.getAll('members').map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const names = await tx(async (c) => {
    await c.query(
      'UPDATE visitors SET ov_date=$2, ov_time=$3, ov_mode=$4, ov_due=$5, updated_at=now() WHERE id=$1',
      [v.id, date(f, 'ov_date'), text(f, 'ov_time', 30), pick(f, 'ov_mode', ['physical', 'virtual'] as const, 'physical'),
        date(f, 'ov_due') ?? v.ov_due]);
    await c.query('DELETE FROM assignments WHERE visitor_id=$1', [v.id]);
    const r = await c.query(
      `INSERT INTO assignments (visitor_id, member_id) SELECT $1, id FROM members WHERE id = ANY($2) AND active
       RETURNING (SELECT name FROM members WHERE id = member_id) AS name`, [v.id, ids]);
    return r.rows.map((x) => x.name);
  });
  await log(v.id, `OV plan: ${names.join(', ') || 'unassigned'}; date ${date(f, 'ov_date') ?? 'not fixed'}; due ${date(f, 'ov_due') ?? v.ov_due}`);
  changed();
  go(`/visitors/${v.id}`, 'msg', 'OV plan saved');
}

export async function saveObservations(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  const complete = text(f, 'intent') === 'complete';
  if (complete && v.stage !== 'ov_pending') go(`/visitors/${v.id}`, 'err', 'The OV is already marked done');
  const doneOn = date(f, 'ov_done_on') ?? v.ov_done_on ?? s.today;
  if (complete) {
    if (!v.assignees.length) go(`/visitors/${v.id}`, 'err', 'Assign the OV members before marking the OV done');
    if (doneOn > s.today) go(`/visitors/${v.id}`, 'err', 'The OV date cannot be in the future');
  }
  await q(
    `UPDATE visitors SET references_note=$2, positives=$3, negatives=$4, recommendation=$5, conclusion=$6, updated_at=now() WHERE id=$1`,
    [v.id, text(f, 'references_note', 3000), text(f, 'positives', 3000), text(f, 'negatives', 3000),
      pick(f, 'recommendation', ['', 'yes', 'no'] as const, ''), text(f, 'conclusion', 3000)]);
  if (complete) {
    await q(`UPDATE visitors SET stage='voting', ov_done_on=$2, vote_due=$3 WHERE id=$1 AND stage='ov_pending'`,
      [v.id, doneOn, addDays(doneOn, s.voteDays)]);
  }
  await log(v.id, complete ? 'marked the OV done; voting opened' : 'updated observations');
  changed();
  go(`/visitors/${v.id}`, 'msg', complete ? 'OV done. Voting is open' : 'Observations saved');
}

export async function castVote(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'voting') go(`/visitors/${v.id}`, 'err', 'Voting is not open');
  const by = await who(f, `/visitors/${v.id}`);
  const vote = text(f, 'vote') as 'yes' | 'no' | 'abstain';
  if (!['yes', 'no', 'abstain'].includes(vote)) go(`/visitors/${v.id}`, 'err', 'Choose a vote');
  await q(
    `INSERT INTO votes (visitor_id, member_id, vote, comment) VALUES ($1, $2, $3, $4)
     ON CONFLICT (visitor_id, member_id) DO UPDATE SET vote=$3, comment=$4, updated_at=now()`,
    [v.id, by.id, vote, text(f, 'comment', 1000)]);
  await log(v.id, 'voted', by.id);
  changed();
  go(`/visitors/${v.id}`, 'msg', `Vote saved for ${by.name}`);
}

export async function extendVoting(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const due = date(f, 'vote_due');
  if (v.stage !== 'voting' || !due) go(`/visitors/${v.id}`, 'err', 'Pick a new date');
  await q('UPDATE visitors SET vote_due=$2, updated_at=now() WHERE id=$1', [v.id, due]);
  await log(v.id, `moved the voting deadline to ${due}`);
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Voting deadline changed');
}

export async function decide(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  const decision = text(f, 'decision');
  if (!['approved', 'rejected'].includes(decision)) go(`/visitors/${v.id}`, 'err', 'Choose approve or reject');
  const by = await who(f, `/visitors/${v.id}`);
  const r = await q(
    `UPDATE visitors SET stage=$2, decision_note=$3, decided_on=$4, decided_by=$5, updated_at=now() WHERE id=$1 AND stage='voting' RETURNING id`,
    [v.id, decision, text(f, 'decision_note', 1000), s.today, by.name]);
  if (!r.length) go(`/visitors/${v.id}`, 'err', 'Voting is not open');
  await log(v.id, `${decision} (votes ${v.yes} yes, ${v.no} no, ${v.abstain} abstain)`, by.id);
  changed();
  go(`/visitors/${v.id}`, 'msg', `Marked ${decision} by ${by.name}`);
}

export async function saveInduction(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (v.stage !== 'approved') go(`/visitors/${v.id}`, 'err', 'Only approved visitors can be inducted');
  await q('UPDATE visitors SET induction_date=$2, inducted=$3, updated_at=now() WHERE id=$1',
    [v.id, date(f, 'induction_date'), f.get('inducted') === 'on']);
  await log(v.id, 'updated induction');
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Induction saved');
}

export async function reopen(f: FormData) {
  await requireAccess();
  const v = await load(f);
  const s = await getSettings();
  if (!['approved', 'rejected', 'dropped'].includes(v.stage)) go(`/visitors/${v.id}`, 'err', 'This ticket is already open');
  const stage = v.ov_done_on ? 'voting' : 'ov_pending';
  await q(
    `UPDATE visitors SET stage=$2, decided_on=NULL, decided_by='', decision_note='', inducted=false, vote_due=$3, ov_due=$4,
     interested=CASE WHEN interested='no' THEN 'maybe' ELSE interested END, updated_at=now() WHERE id=$1`,
    [v.id, stage, stage === 'voting' ? addDays(s.today, s.voteDays) : v.vote_due,
      stage === 'ov_pending' ? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : v.ov_due]);
  await log(v.id, 'reopened the ticket');
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Reopened');
}

export async function deleteVisitor(f: FormData) {
  await requireAccess();
  const v = await load(f);
  if (text(f, 'confirm') !== 'DELETE') go(`/visitors/${v.id}`, 'err', 'Type DELETE to confirm');
  const by = await who(f, `/visitors/${v.id}`);
  await q('DELETE FROM visitors WHERE id=$1', [v.id]);
  await log(null, `deleted ticket ${v.id} (${v.name})`, by.id);
  changed();
  go('/visitors', 'msg', 'Ticket deleted. Its Drive folder was kept');
}
