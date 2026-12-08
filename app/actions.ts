'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { q, tx } from '@/lib/db';
import { requireMember, requireAdmin, startSession, endSession } from '@/lib/auth';
import { hashPassword, verifyPassword, safeEqual, temporaryPassword } from '@/lib/password';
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
async function log(visitorId: number | null, memberId: number, action: string) {
  await q('INSERT INTO activity (visitor_id, member_id, action) VALUES ($1, $2, $3)', [visitorId, memberId, action]);
}
async function load(f: FormData) {
  const v = await getVisitor(Number(f.get('id')));
  if (!v) go('/visitors', 'err', 'That visitor no longer exists');
  return v!;
}

// ---------- accounts ----------

export async function setupAdmin(f: FormData) {
  const code = process.env.SETUP_CODE ?? '';
  if (code.length < 12) go('/setup', 'err', 'SETUP_CODE is missing or shorter than 12 characters');
  if (!safeEqual(text(f, 'code', 200), code)) go('/setup', 'err', 'Setup code is wrong');
  const name = text(f, 'name', 60);
  const password = String(f.get('password') ?? '');
  if (!name || password.length < 8) go('/setup', 'err', 'Enter your name and a password of at least 8 characters');
  const member = await tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(727002)');
    if ((await c.query('SELECT 1 FROM members WHERE password_hash IS NOT NULL LIMIT 1')).rowCount) return null;
    const r = await c.query(
      `INSERT INTO members (name, role, password_hash) VALUES ($1, 'admin', $2)
       ON CONFLICT (lower(name)) DO UPDATE SET role = 'admin', password_hash = $2, active = true
       RETURNING id, session_version`, [name, hashPassword(password)]);
    return r.rows[0];
  });
  if (!member) go('/login', 'err', 'Setup is already done. Sign in instead');
  await startSession(member.id, member.session_version);
  redirect('/team?msg=' + encodeURIComponent('You are the admin. Create passwords for your team below'));
}

export async function login(f: FormData) {
  const name = text(f, 'name', 60);
  const password = String(f.get('password') ?? '').slice(0, 200);
  const [m] = await q('SELECT * FROM members WHERE lower(name) = lower($1) AND active', [name]);
  const fail = 'Wrong name or password';
  if (!m?.password_hash) go('/login', 'err', fail);
  if (m.locked_until && m.locked_until > new Date()) go('/login', 'err', 'Too many attempts. Try again in 15 minutes');
  if (!verifyPassword(password, m.password_hash)) {
    await q(`UPDATE members SET failed_logins = CASE WHEN failed_logins >= 4 THEN 0 ELSE failed_logins + 1 END,
             locked_until = CASE WHEN failed_logins >= 4 THEN now() + interval '15 minutes' ELSE locked_until END WHERE id = $1`, [m.id]);
    go('/login', 'err', fail);
  }
  await q('UPDATE members SET failed_logins = 0, locked_until = NULL WHERE id = $1', [m.id]);
  await startSession(m.id, m.session_version);
  redirect(m.must_change ? '/password' : '/');
}

export async function logout() {
  await endSession();
  redirect('/login');
}

export async function changePassword(f: FormData) {
  const me = await requireMember({ allowTemporary: true });
  const password = String(f.get('password') ?? '');
  if (password.length < 8 || password.length > 200) go('/password', 'err', 'Use at least 8 characters');
  if (password !== String(f.get('confirm') ?? '')) go('/password', 'err', 'The two passwords do not match');
  const [r] = await q(
    'UPDATE members SET password_hash = $2, must_change = false, session_version = session_version + 1 WHERE id = $1 RETURNING session_version',
    [me.id, hashPassword(password)]);
  await startSession(me.id, r.session_version);
  go('/', 'msg', 'Password updated');
}

export async function addMember(f: FormData) {
  const me = await requireAdmin();
  const name = text(f, 'name', 60);
  if (!name) go('/team', 'err', 'Enter a name');
  const r = await q('INSERT INTO members (name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id', [name]);
  if (!r.length) go('/team', 'err', 'A member with that name already exists');
  await log(null, me.id, `added member ${name}`);
  changed();
  go('/team', 'msg', `${name} added. Now create a password for them`);
}

export type TempState = { name: string; password: string } | { error: string } | null;

/** Returns the temporary password to the admin's screen only; it is never put in a URL or log. */
export async function resetPassword(_: TempState, f: FormData): Promise<TempState> {
  const me = await requireAdmin();
  const id = Number(f.get('id'));
  if (id === me.id) return { error: 'Use "Change password" for your own account' };
  const password = temporaryPassword();
  const [m] = await q(
    `UPDATE members SET password_hash = $2, must_change = true, failed_logins = 0, locked_until = NULL,
     session_version = session_version + 1 WHERE id = $1 RETURNING name`, [id, hashPassword(password)]);
  if (!m) return { error: 'Member not found' };
  await log(null, me.id, `reset the password of ${m.name}`);
  revalidatePath('/team');
  return { name: m.name, password };
}

export async function updateMember(f: FormData) {
  const me = await requireAdmin();
  const id = Number(f.get('id'));
  if (id === me.id) go('/team', 'err', 'You cannot change your own role or access');
  const change = pick(f, 'change', ['activate', 'deactivate', 'make_admin', 'make_member'] as const, 'activate');
  const sql = {
    activate: 'active = true', deactivate: 'active = false, session_version = session_version + 1',
    make_admin: "role = 'admin'", make_member: "role = 'member'",
  }[change];
  const [m] = await q(`UPDATE members SET ${sql} WHERE id = $1 RETURNING name`, [id]);
  if (m) await log(null, me.id, `${change.replace('_', ' ')}: ${m.name}`);
  changed();
  go('/team', 'msg', 'Updated');
}

export async function saveSettings(f: FormData) {
  const me = await requireAdmin();
  const anchor = date(f, 'meeting');
  const interval = Number(f.get('interval'));
  const voteDays = Number(f.get('vote_days'));
  if (!anchor || !Number.isInteger(interval) || interval < 7 || interval > 60 || !Number.isInteger(voteDays) || voteDays < 1 || voteDays > 14) {
    go('/settings', 'err', 'Check the date, meeting gap (7-60 days) and voting days (1-14)');
  }
  await setSetting('meeting_anchor', anchor!);
  await setSetting('meeting_interval', String(interval));
  await setSetting('vote_days', String(voteDays));
  await log(null, me.id, 'changed meeting settings');
  changed();
  go('/settings', 'msg', 'Saved');
}

export async function syncNow() {
  await requireMember();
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
  const me = await requireMember();
  const s = await getSettings();
  const d = details(f);
  if (!d[0]) go('/visitors/new', 'err', 'Visitor name is required');
  const approved = text(f, 'next') !== 'review';
  const stage = d[6] === 'no' ? 'dropped' : approved ? 'ov_pending' : 'review';
  const ovDue = stage === 'ov_pending' ? date(f, 'ov_due') ?? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : null;
  const [v] = await q(
    `INSERT INTO visitors (name, company, category, phone, email, sponsor, interested, visit_date, stage, ov_due)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [...d, date(f, 'visit_date') ?? s.today, stage, ovDue]);
  await log(v.id, me.id, stage === 'ov_pending' ? 'created the ticket (approved for OV)' : 'created the ticket');
  changed();
  go(`/visitors/${v.id}`, 'msg', stage === 'ov_pending' ? 'Ticket created. Assign the OV members next' : 'Saved');
}

export async function editVisitor(f: FormData) {
  const me = await requireMember();
  const v = await load(f);
  const d = details(f);
  if (!d[0]) go(`/visitors/${v.id}`, 'err', 'Visitor name is required');
  await q(
    `UPDATE visitors SET name=$2, company=$3, category=$4, phone=$5, email=$6, sponsor=$7, interested=$8,
     visit_date=$9, updated_at=now() WHERE id=$1`, [v.id, ...d, date(f, 'visit_date') ?? v.visit_date]);
  await log(v.id, me.id, 'edited visitor details');
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Details saved');
}

export async function reviewVisitor(f: FormData) {
  const me = await requireMember();
  const v = await load(f);
  const s = await getSettings();
  const approve = text(f, 'decision') === 'approve';
  const r = await q(
    `UPDATE visitors SET stage=$2, ov_due=$3, updated_at=now() WHERE id=$1 AND stage='review' RETURNING id`,
    [v.id, approve ? 'ov_pending' : 'dropped', approve ? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : null]);
  if (!r.length) go(`/visitors/${v.id}`, 'err', 'This ticket was already reviewed');
  await log(v.id, me.id, approve ? 'approved for OV' : 'marked as not proceeding');
  changed();
  go(`/visitors/${v.id}`, 'msg', approve ? 'Approved for OV' : 'Closed');
}

/** Members, date and deadline can change at any time until the OV is marked done. */
export async function scheduleOv(f: FormData) {
  const me = await requireMember();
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
  await log(v.id, me.id, `OV plan: ${names.join(', ') || 'unassigned'}; date ${date(f, 'ov_date') ?? 'not fixed'}; due ${date(f, 'ov_due') ?? v.ov_due}`);
  changed();
  go(`/visitors/${v.id}`, 'msg', 'OV plan saved');
}

export async function saveObservations(f: FormData) {
  const me = await requireMember();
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
  await log(v.id, me.id, complete ? 'marked the OV done; voting opened' : 'updated observations');
  changed();
  go(`/visitors/${v.id}`, 'msg', complete ? 'OV done. Voting is open' : 'Observations saved');
}

export async function castVote(f: FormData) {
  const me = await requireMember();
  const v = await load(f);
  if (v.stage !== 'voting') go(`/visitors/${v.id}`, 'err', 'Voting is not open');
  // Only an admin may record a vote for someone else (for votes given on WhatsApp).
  const forId = me.role === 'admin' && Number(f.get('member_id')) ? Number(f.get('member_id')) : me.id;
  const vote = text(f, 'vote') as 'yes' | 'no' | 'abstain';
  if (!['yes', 'no', 'abstain'].includes(vote)) go(`/visitors/${v.id}`, 'err', 'Choose a vote');
  const r = await q(
    `INSERT INTO votes (visitor_id, member_id, vote, comment, recorded_by)
     SELECT $1, id, $3, $4, $5 FROM members WHERE id = $2 AND active
     ON CONFLICT (visitor_id, member_id) DO UPDATE SET vote=$3, comment=$4, recorded_by=$5, updated_at=now()
     RETURNING (SELECT name FROM members WHERE id = $2) AS name`,
    [v.id, forId, vote, text(f, 'comment', 1000), me.id]);
  if (!r.length) go(`/visitors/${v.id}`, 'err', 'Member not found');
  await log(v.id, me.id, forId === me.id ? 'voted' : `recorded a vote for ${r[0].name}`);
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Vote saved');
}

export async function extendVoting(f: FormData) {
  const me = await requireMember();
  const v = await load(f);
  const due = date(f, 'vote_due');
  if (v.stage !== 'voting' || !due) go(`/visitors/${v.id}`, 'err', 'Pick a new date');
  await q('UPDATE visitors SET vote_due=$2, updated_at=now() WHERE id=$1', [v.id, due]);
  await log(v.id, me.id, `moved the voting deadline to ${due}`);
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Voting deadline changed');
}

export async function decide(f: FormData) {
  const me = await requireMember();
  const v = await load(f);
  const s = await getSettings();
  const decision = text(f, 'decision');
  if (!['approved', 'rejected'].includes(decision)) go(`/visitors/${v.id}`, 'err', 'Choose approve or reject');
  const r = await q(
    `UPDATE visitors SET stage=$2, decision_note=$3, decided_on=$4, updated_at=now() WHERE id=$1 AND stage='voting' RETURNING id`,
    [v.id, decision, text(f, 'decision_note', 1000), s.today]);
  if (!r.length) go(`/visitors/${v.id}`, 'err', 'Voting is not open');
  await log(v.id, me.id, `${decision} (votes ${v.yes} yes, ${v.no} no, ${v.abstain} abstain)`);
  changed();
  go(`/visitors/${v.id}`, 'msg', `Marked ${decision}`);
}

export async function saveInduction(f: FormData) {
  const me = await requireMember();
  const v = await load(f);
  if (v.stage !== 'approved') go(`/visitors/${v.id}`, 'err', 'Only approved visitors can be inducted');
  await q('UPDATE visitors SET induction_date=$2, inducted=$3, updated_at=now() WHERE id=$1',
    [v.id, date(f, 'induction_date'), f.get('inducted') === 'on']);
  await log(v.id, me.id, 'updated induction');
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Induction saved');
}

export async function reopen(f: FormData) {
  const me = await requireMember();
  const v = await load(f);
  const s = await getSettings();
  if (!['approved', 'rejected', 'dropped'].includes(v.stage)) go(`/visitors/${v.id}`, 'err', 'This ticket is already open');
  const stage = v.ov_done_on ? 'voting' : 'ov_pending';
  await q(
    `UPDATE visitors SET stage=$2, decided_on=NULL, inducted=false, vote_due=$3, ov_due=$4,
     interested=CASE WHEN interested='no' THEN 'maybe' ELSE interested END, updated_at=now() WHERE id=$1`,
    [v.id, stage, stage === 'voting' ? addDays(s.today, s.voteDays) : v.vote_due,
      stage === 'ov_pending' ? defaultOvDue(s.today, s.meeting, s.voteDays, s.interval) : v.ov_due]);
  await log(v.id, me.id, 'reopened the ticket');
  changed();
  go(`/visitors/${v.id}`, 'msg', 'Reopened');
}

export async function deleteVisitor(f: FormData) {
  const me = await requireAdmin();
  const v = await load(f);
  if (text(f, 'confirm') !== 'DELETE') go(`/visitors/${v.id}`, 'err', 'Type DELETE to confirm');
  await q('DELETE FROM visitors WHERE id=$1', [v.id]);
  await log(null, me.id, `deleted ticket ${v.id} (${v.name})`);
  changed();
  go('/visitors', 'msg', 'Ticket deleted. Its Drive folder was kept');
}
