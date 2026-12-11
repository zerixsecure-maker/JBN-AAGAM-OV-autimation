// Calendar dates are plain 'YYYY-MM-DD' strings, evaluated in India time.
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}
export function isDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}
/** First meeting on or after `today`, counting every `interval` days from `anchor`. */
export function nextMeeting(anchor: string, interval: number, today: string): string {
  const diff = daysBetween(anchor, today);
  if (diff <= 0) return anchor;
  return addDays(anchor, Math.ceil(diff / interval) * interval);
}
/**
 * OV deadline that leaves the full voting window before the next meeting.
 * If that leaves under 2 days to do the OV, it moves to the following cycle.
 */
export function defaultOvDue(today: string, meeting: string, voteDays: number, interval: number): string {
  let due = addDays(meeting, -(voteDays + 1));
  while (daysBetween(today, due) < 2) due = addDays(due, interval);
  return due;
}
export function formatDate(date: string | null | undefined): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'));
}
/** Monday of the week containing the date. */
export function weekStart(date: string): string {
  return addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));
}
