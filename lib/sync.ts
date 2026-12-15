// Pushes files and a full copy of the tracker to Google Drive. Safe to run repeatedly.
// Nothing is ever deleted in Drive or the sheet by the app.
import { q } from './db.ts';
import { bridge, driveConfigured } from './drive.ts';
import { listVisitors, setSetting, getSettings, type Visitor } from './data.ts';
import { STAGES, ticketCode, folderName, DOC_KINDS, type Stage, type DocKind } from './workflow.ts';
import { addDays } from './dates.ts';

/** Creates a visitor's folder, or renames it when the outcome changed (for example to "Not approved - ..."). */
async function pushFolders(): Promise<void> {
  for (const v of await listVisitors()) {
    const title = folderName(v);
    if (v.drive_folder_url && v.folder_title === title) continue;
    const r = await bridge<{ url: string }>('ensureFolder', { code: ticketCode(v.id), title });
    await q('UPDATE visitors SET drive_folder_url = $2, folder_title = $3 WHERE id = $1', [v.id, r.url, title]);
  }
}

async function pushDocuments(): Promise<void> {
  const docs = await q<{ id: number; visitor_id: number; filename: string; content: Buffer }>(
    'SELECT id, visitor_id, filename, content FROM documents WHERE drive_file_id IS NULL AND content IS NOT NULL ORDER BY id');
  const visitors = new Map((await listVisitors()).map((v) => [v.id, v]));
  for (const d of docs) {
    const v = visitors.get(d.visitor_id)!;
    const r = await bridge<{ fileId: string; url: string }>('uploadFile', {
      code: ticketCode(v.id), title: folderName(v), filename: d.filename, base64: d.content.toString('base64'),
    });
    // Drive now holds the file, so the database copy is released.
    await q('UPDATE documents SET drive_file_id = $2, drive_url = $3, content = NULL WHERE id = $1', [d.id, r.fileId, r.url]);
  }
}

const IST = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
const weekStart = (date: string) => addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));

function ovStatus(v: Visitor, today: string): string {
  if (v.ov_done_on) return 'Done ' + v.ov_done_on;
  if (['rejected', 'dropped', 'clash', 'removed'].includes(v.stage)) return 'Not held';
  if (v.stage === 'review') return 'Not started';
  const late = v.ov_due && v.ov_due < today ? ' (overdue)' : '';
  return (v.ov_date ? 'Scheduled ' + v.ov_date + (v.ov_time ? ' ' + v.ov_time : '') : 'Not scheduled') + late;
}
function approval(v: Visitor): string {
  if (v.stage === 'approved') return 'Approved';
  return ['rejected', 'dropped', 'clash', 'removed'].includes(v.stage) ? 'Not approved' : 'Pending';
}

export async function buildTabs() {
  const { today } = await getSettings();
  const visitors: Visitor[] = (await listVisitors()).reverse();
  const docs = await q<{ visitor_id: number; kind: DocKind; drive_url: string }>('SELECT visitor_id, kind, drive_url FROM documents ORDER BY id');
  const links = (id: number, kind: DocKind) =>
    docs.filter((d) => d.visitor_id === id && d.kind === kind).map((d) => d.drive_url || '(upload pending)').join('\n');
  const votes = await q(
    `SELECT vt.visitor_id, v.name AS visitor, m.name AS member, vt.vote, vt.comment, vt.updated_at
     FROM votes vt JOIN visitors v ON v.id = vt.visitor_id JOIN members m ON m.id = vt.member_id ORDER BY vt.visitor_id, m.name`);
  const obs = await q(
    `SELECT o.*, v.name AS visitor, m.name AS member FROM observations o JOIN visitors v ON v.id = o.visitor_id
     JOIN members m ON m.id = o.member_id ORDER BY o.visitor_id, m.name`);
  const log = await q(
    `SELECT a.created_at, a.visitor_id, v.name AS visitor, m.name AS member, a.action FROM activity a
     LEFT JOIN visitors v ON v.id = a.visitor_id LEFT JOIN members m ON m.id = a.member_id ORDER BY a.id`);

  const ovCancels = (await q<{ visitor_id: number; reason: string }>(`SELECT visitor_id, reason FROM ov_history WHERE event = 'cancelled' ORDER BY id DESC`));

  return [
    {
      name: 'Tracker',
      headers: ['Ticket', 'Visitor', 'Company', 'Category', 'Contact', 'Email', 'Sponsor', 'Visit date', 'Interested', 'Stage',
        'Approved for OV by', 'OV members', 'OV date', 'OV time', 'OV mode', 'OV due', 'OV done on', 'Decision due', 'Votes yes', 'Votes no',
        'Inclusions', 'Exclusions', 'Decided by', 'Decision note', 'Decided on', 'Induction date', 'Inducted',
        'Category clash with', 'Removed by', 'Removed on', 'Removed reason', 'Status', 'Status set by', 'Status updated', 'OVs cancelled', 'Last OV cancel reason', 'Future reference why', 'Future reference note',
        ...Object.values(DOC_KINDS), 'Drive folder', 'Last updated'],
      rows: visitors.map((v) => [ticketCode(v.id), v.name, v.company, v.category, v.phone, v.email, v.sponsor, v.visit_date,
        v.interested, STAGES[v.stage as Stage], v.reviewed_by, v.assignees.join(', '), v.ov_date ?? '', v.ov_time, v.ov_mode, v.ov_due ?? '',
        v.ov_done_on ?? '', v.vote_due ?? '', v.yes, v.no, v.inclusions, v.exclusions, v.decided_by, v.decision_note, v.decided_on ?? '',
        v.induction_date ?? '', v.inducted ? 'Yes' : '', v.clash_with, v.removed_by, v.removed_on ?? '', v.removed_reason,
        v.status_text, v.status_by, v.status_at ? IST(v.status_at) : '',
        ovCancels.filter((e) => e.visitor_id === v.id).length || '', ovCancels.find((e) => e.visitor_id === v.id)?.reason ?? '',
        v.future_kind === 'ov_cancelled' ? 'OV cancelled' : v.future_kind === 'not_sure' ? 'Not sure' : '', v.future_note,
        links(v.id, 'orientation'), links(v.id, 'ov'), links(v.id, 'photos'), v.drive_folder_url, IST(v.updated_at)]),
    },
    {
      name: 'Weekly',
      headers: ['Week starting (Mon)', 'Ticket', 'Visitor', 'Company', 'Category', 'Sponsor', 'Visit date', 'Stage', 'OV members',
        'OV status', 'OV deadline', 'Decision deadline', 'Approved?', 'Decided by', 'Decided on', 'Status'],
      rows: [...visitors].sort((a, b) => weekStart(b.visit_date).localeCompare(weekStart(a.visit_date)) || b.id - a.id).map((v) => [
        weekStart(v.visit_date), ticketCode(v.id), v.name, v.company, v.category, v.sponsor, v.visit_date, STAGES[v.stage as Stage],
        v.assignees.join(', '), ovStatus(v, today), v.ov_due ?? '', v.vote_due ?? '', approval(v), v.decided_by, v.decided_on ?? '', v.status_text]),
    },
    {
      name: 'Log',
      headers: ['When (IST)', 'Ticket', 'Visitor', 'By', 'What happened'],
      rows: log.map((r) => [IST(r.created_at), r.visitor_id ? ticketCode(r.visitor_id) : '', r.visitor ?? '', r.member ?? '', r.action]),
    },
    {
      name: 'Observations',
      headers: ['Ticket', 'Visitor', 'Observed by', 'References', 'Positives', 'Negatives', 'Recommendation', 'Remarks', 'Updated'],
      rows: obs.map((o) => [ticketCode(o.visitor_id), o.visitor, o.member, o.references_note, o.positives, o.negatives,
        o.recommendation === 'yes' ? 'Induct' : o.recommendation === 'no' ? 'Do not induct' : '', o.remarks, IST(o.updated_at)]),
    },
    {
      name: 'Votes',
      headers: ['Ticket', 'Visitor', 'Member', 'Vote', 'Comment', 'Updated'],
      rows: votes.map((r) => [ticketCode(r.visitor_id), r.visitor, r.member, r.vote, r.comment, IST(r.updated_at)]),
    },
    {
      name: 'Category clashes',
      headers: ['Ticket', 'Visitor', 'Company', 'Category', 'Contact', 'Sponsor', 'Clashes with', 'Note', 'Marked by', 'Marked on', 'Status now'],
      rows: visitors.filter((v) => v.clash_on).map((v) => [ticketCode(v.id), v.name, v.company, v.category, v.phone, v.sponsor,
        v.clash_with, v.clash_note, v.clash_by, v.clash_on ?? '', STAGES[v.stage as Stage]]),
    },
  ];
}

export async function syncDrive(): Promise<{ ok: boolean; error?: string }> {
  if (!driveConfigured()) return { ok: false, error: 'Google Drive is not connected yet' };
  const s = await getSettings();
  const mark = s.changedAt;
  await setSetting('sync_started', new Date().toISOString());
  const errors: string[] = [];
  for (const step of [pushFolders, pushDocuments]) {
    try { await step(); } catch (e) { errors.push((e as Error).message); }
  }
  try {
    await bridge('sync', { generatedAt: Date.now(), tabs: await buildTabs() });
  } catch (e) {
    errors.push((e as Error).message);
  }
  const error = errors[0] ?? '';
  await setSetting('sync_error', error);
  if (!error) {
    await setSetting('last_sync', new Date().toISOString());
    await setSetting('synced_for', mark);
  }
  return { ok: !error, error };
}

/** Runs after any page view: catches up a backup that failed or was interrupted, at most once a minute. */
export async function syncIfBehind(): Promise<void> {
  if (!driveConfigured()) return;
  const s = await getSettings();
  const behind = s.changedAt !== s.syncedFor || Boolean(s.syncError);
  const recentlyTried = s.syncStarted && Date.now() - Date.parse(s.syncStarted) < 60000;
  if (behind && !recentlyTried) await syncDrive();
}
