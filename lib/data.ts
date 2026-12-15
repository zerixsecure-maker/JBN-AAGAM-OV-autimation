import { q } from './db.ts';
import { nextMeeting, todayIST } from './dates.ts';

export type Visitor = {
  id: number; name: string; company: string; category: string; phone: string; email: string; sponsor: string;
  visit_date: string; interested: 'yes' | 'maybe' | 'no'; stage: string;
  ov_due: string | null; ov_date: string | null; ov_time: string; ov_mode: 'physical' | 'virtual';
  ov_done_on: string | null; vote_due: string | null;
  references_note: string; positives: string; negatives: string; recommendation: '' | 'yes' | 'no'; conclusion: string;
  inclusions: string; exclusions: string; clash_with: string; clash_note: string; clash_by: string; clash_on: string | null;
  removed_by: string; removed_on: string | null; removed_reason: string; folder_title: string;
  future_kind: '' | 'ov_cancelled' | 'not_sure'; future_note: string; future_by: string; future_on: string | null;
  status_text: string; status_by: string; status_at: Date | null;
  reviewed_by: string; decided_by: string; decision_note: string; decided_on: string | null; induction_date: string | null; inducted: boolean;
  drive_folder_url: string; updated_at: Date;
  assignee_ids: number[]; assignees: string[]; yes: number; no: number; abstain: number;
};

const SELECT = `
  SELECT v.*,
    COALESCE((SELECT array_agg(m.id ORDER BY m.name) FROM assignments a JOIN members m ON m.id = a.member_id WHERE a.visitor_id = v.id), '{}') AS assignee_ids,
    COALESCE((SELECT array_agg(m.name ORDER BY m.name) FROM assignments a JOIN members m ON m.id = a.member_id WHERE a.visitor_id = v.id), '{}') AS assignees,
    (SELECT count(*)::int FROM votes WHERE visitor_id = v.id AND vote = 'yes') AS yes,
    (SELECT count(*)::int FROM votes WHERE visitor_id = v.id AND vote = 'no') AS no,
    (SELECT count(*)::int FROM votes WHERE visitor_id = v.id AND vote = 'abstain') AS abstain
  FROM visitors v`;

export async function listVisitors(): Promise<Visitor[]> {
  return q<Visitor>(SELECT + ' ORDER BY v.id DESC');
}
export async function getVisitor(id: number): Promise<Visitor | null> {
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return null;
  return (await q<Visitor>(SELECT + ' WHERE v.id = $1', [id]))[0] ?? null;
}
export type Observation = {
  visitor_id: number; member_id: number; name: string; references_note: string; positives: string; negatives: string;
  recommendation: '' | 'yes' | 'no'; remarks: string; updated_at: Date;
};
export type OvEvent = { id: number; visitor_id: number; event: 'scheduled' | 'rescheduled' | 'cancelled'; ov_date: string | null; ov_time: string; members: string; reason: string; by_name: string; created_at: Date; visitor: string };
export type ObsRow = Observation & { visitor: string };

/** Every OV plan, change and cancellation, newest first. Never deleted, so cancelled OVs stay on record. */
export async function getOvHistory(): Promise<OvEvent[]> {
  return q<OvEvent>(`SELECT h.*, v.name AS visitor FROM ov_history h JOIN visitors v ON v.id = h.visitor_id ORDER BY h.id DESC`);
}
export async function getAllObservations(): Promise<ObsRow[]> {
  return q<ObsRow>(`SELECT o.*, m.name, v.name AS visitor FROM observations o JOIN members m ON m.id = o.member_id
    JOIN visitors v ON v.id = o.visitor_id ORDER BY o.updated_at DESC`);
}

export async function getObservations(visitorId: number): Promise<Observation[]> {
  return q<Observation>(
    'SELECT o.*, m.name FROM observations o JOIN members m ON m.id = o.member_id WHERE o.visitor_id = $1 ORDER BY m.name', [visitorId]);
}
export async function activeMembers() {
  return q<{ id: number; name: string; email: string }>('SELECT id, name, email FROM members WHERE active ORDER BY name');
}
export async function getSettings() {
  const rows = await q<{ key: string; value: string }>('SELECT key, value FROM settings');
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const interval = Number(s.meeting_interval) || 14;
  const today = todayIST();
  return {
    today, interval,
    voteDays: Number(s.vote_days) || 3,
    meetingAnchor: s.meeting_anchor || today,
    meeting: nextMeeting(s.meeting_anchor || today, interval, today),
    lastSync: s.last_sync ?? '',
    syncError: s.sync_error ?? '',
    changedAt: s.changed_at ?? '',
    syncedFor: s.synced_for ?? '',
    syncStarted: s.sync_started ?? '',
  };
}
export async function setSetting(key: string, value: string) {
  await q('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2', [key, value]);
}
