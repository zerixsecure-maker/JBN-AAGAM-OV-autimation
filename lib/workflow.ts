export const STAGES = {
  review: 'Awaiting review',
  ov_pending: 'OV pending',
  discussion: 'Discussion',
  voting: 'Voting',
  approved: 'Approved',
  rejected: 'Rejected',
  dropped: 'Not proceeding',
  future: 'Future reference',
  clash: 'Category clash',
  removed: 'Removed (not approved)',
} as const;
export type Stage = keyof typeof STAGES;
export const OPEN_STAGES: Stage[] = ['review', 'ov_pending', 'discussion', 'voting'];
export const NOT_APPROVED: Stage[] = ['rejected', 'dropped', 'clash', 'removed'];
export const DOC_KINDS = { orientation: 'Orientation form', ov: 'OV form', photos: 'OV photos' } as const;
export type DocKind = keyof typeof DOC_KINDS;

export function ticketCode(id: number): string {
  return 'AAG-' + String(id).padStart(3, '0');
}
type Due = { stage: string; ov_due: string | null; vote_due: string | null };
export function deadlineOf(v: Due): string | null {
  if (v.stage === 'ov_pending') return v.ov_due;
  if (v.stage === 'discussion' || v.stage === 'voting') return v.vote_due;
  return null;
}
export function isOverdue(v: Due, today: string): boolean {
  const d = deadlineOf(v);
  return d !== null && d < today;
}
/** Drive folder name. Anything that did not end in approval says so at the front. */
export function folderName(v: { id: number; name: string; company: string; stage: string }): string {
  const prefix = v.stage === 'clash' ? 'Category clash - ' : NOT_APPROVED.includes(v.stage as Stage) ? 'Not approved - ' : '';
  return (prefix + `${ticketCode(v.id)} ${v.name}${v.company ? ' - ' + v.company : ''}`).replace(/[\\/]/g, '-').slice(0, 200);
}
