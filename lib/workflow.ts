export const STAGES = {
  review: 'Awaiting review',
  ov_pending: 'OV pending',
  voting: 'Voting',
  approved: 'Approved',
  rejected: 'Rejected',
  dropped: 'Not proceeding',
} as const;
export type Stage = keyof typeof STAGES;
export const OPEN_STAGES: Stage[] = ['review', 'ov_pending', 'voting'];
export const DOC_KINDS = { orientation: 'Orientation form', ov: 'OV form', photos: 'OV photos' } as const;
export type DocKind = keyof typeof DOC_KINDS;

export function ticketCode(id: number): string {
  return 'AAG-' + String(id).padStart(3, '0');
}
export function deadlineOf(v: { stage: string; ov_due: string | null; vote_due: string | null }): string | null {
  if (v.stage === 'ov_pending') return v.ov_due;
  if (v.stage === 'voting') return v.vote_due;
  return null;
}
export function isOverdue(v: { stage: string; ov_due: string | null; vote_due: string | null }, today: string): boolean {
  const d = deadlineOf(v);
  return d !== null && d < today;
}
