// Pushes files and a full snapshot of the tracker to Google Drive. Safe to run repeatedly.
import { q } from './db.ts';
import { bridge, driveConfigured } from './drive.ts';
import { listVisitors, setSetting, type Visitor } from './data.ts';
import { STAGES, ticketCode, DOC_KINDS, type Stage, type DocKind } from './workflow.ts';

export function folderTitle(v: { id: number; name: string; company: string }): string {
  return `${ticketCode(v.id)} ${v.name}${v.company ? ' - ' + v.company : ''}`.replace(/[\\/]/g, '-').slice(0, 180);
}

async function pushFolders(): Promise<void> {
  for (const v of await q<{ id: number; name: string; company: string }>("SELECT id, name, company FROM visitors WHERE drive_folder_url = ''")) {
    const r = await bridge<{ url: string }>('ensureFolder', { code: ticketCode(v.id), title: folderTitle(v) });
    await q('UPDATE visitors SET drive_folder_url = $2 WHERE id = $1', [v.id, r.url]);
  }
}

async function pushDocuments(): Promise<void> {
  const docs = await q<{ id: number; visitor_id: number; filename: string; content: Buffer; name: string; company: string }>(
    `SELECT d.id, d.visitor_id, d.filename, d.content, v.name, v.company
     FROM documents d JOIN visitors v ON v.id = d.visitor_id
     WHERE d.drive_file_id IS NULL AND d.content IS NOT NULL ORDER BY d.id`);
  for (const d of docs) {
    const r = await bridge<{ fileId: string; url: string }>('uploadFile', {
      code: ticketCode(d.visitor_id), title: folderTitle({ id: d.visitor_id, name: d.name, company: d.company }),
      filename: d.filename, base64: d.content.toString('base64'),
    });
    // Drive now holds the file, so the database copy is released.
    await q('UPDATE documents SET drive_file_id = $2, drive_url = $3, content = NULL WHERE id = $1', [d.id, r.fileId, r.url]);
  }
}

export async function buildTabs() {
  const visitors: Visitor[] = (await listVisitors()).reverse();
  const docs = await q<{ visitor_id: number; kind: DocKind; drive_url: string }>(
    'SELECT visitor_id, kind, drive_url FROM documents ORDER BY id');
  const links = (id: number, kind: DocKind) =>
    docs.filter((d) => d.visitor_id === id && d.kind === kind).map((d) => d.drive_url || '(upload pending)').join('\n');
  const votes = await q(
    `SELECT vt.visitor_id, v.name AS visitor, m.name AS member, vt.vote, vt.comment, r.name AS recorded_by, vt.updated_at
     FROM votes vt JOIN visitors v ON v.id = vt.visitor_id JOIN members m ON m.id = vt.member_id
     JOIN members r ON r.id = vt.recorded_by ORDER BY vt.visitor_id, m.name`);
  const when = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  return [
    {
      name: 'Tracker',
      headers: ['Ticket', 'Visitor', 'Company', 'Category', 'Contact', 'Email', 'Sponsor', 'Visit date', 'Interested', 'Stage',
        'OV members', 'OV date', 'OV time', 'OV mode', 'OV due', 'OV done on', 'Vote due', 'Votes yes', 'Votes no',
        'References', 'Positives', 'Negatives', 'Recommendation', 'Conclusion', 'Decision note', 'Decided on', 'Induction date',
        'Inducted', ...Object.values(DOC_KINDS), 'Drive folder', 'Last updated'],
      rows: visitors.map((v) => [ticketCode(v.id), v.name, v.company, v.category, v.phone, v.email, v.sponsor, v.visit_date,
        v.interested, STAGES[v.stage as Stage], v.assignees.join(', '), v.ov_date ?? '', v.ov_time, v.ov_mode, v.ov_due ?? '',
        v.ov_done_on ?? '', v.vote_due ?? '', v.yes, v.no, v.references_note, v.positives, v.negatives, v.recommendation,
        v.conclusion, v.decision_note, v.decided_on ?? '', v.induction_date ?? '', v.inducted ? 'Yes' : '',
        links(v.id, 'orientation'), links(v.id, 'ov'), links(v.id, 'photos'), v.drive_folder_url, when(v.updated_at)]),
    },
    {
      name: 'Votes',
      headers: ['Ticket', 'Visitor', 'Member', 'Vote', 'Comment', 'Recorded by', 'Updated'],
      rows: votes.map((r) => [ticketCode(r.visitor_id), r.visitor, r.member, r.vote, r.comment, r.recorded_by, when(r.updated_at)]),
    },
  ];
}

export async function syncDrive(): Promise<{ ok: boolean; error?: string }> {
  if (!driveConfigured()) return { ok: false, error: 'Google Drive is not connected yet' };
  const errors: string[] = [];
  for (const step of [pushFolders, pushDocuments]) {
    try { await step(); } catch (e) { errors.push((e as Error).message); }
  }
  try {
    const generatedAt = Date.now();
    await bridge('sync', { generatedAt, tabs: await buildTabs() });
  } catch (e) {
    errors.push((e as Error).message);
  }
  const error = errors[0] ?? '';
  await setSetting('sync_error', error);
  if (!error) await setSetting('last_sync', new Date().toISOString());
  return { ok: !error, error };
}
