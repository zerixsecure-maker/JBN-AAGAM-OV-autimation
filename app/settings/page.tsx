import { saveSettings, syncNow } from '../actions';
import { requireMember } from '@/lib/auth';
import { getSettings } from '@/lib/data';
import { driveConfigured } from '@/lib/drive';
import { formatDate } from '@/lib/dates';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const me = await requireMember();
  const s = await getSettings();
  return (
    <>
      <h1>Settings</h1>
      <Flash {...await searchParams} />
      <section className="card">
        <h2>Meeting cycle</h2>
        <p className="muted">Next meeting: {formatDate(s.meeting)}. {me.role !== 'admin' && 'Only an admin can change this.'}</p>
        {me.role === 'admin' && (
          <form action={saveSettings} className="two">
            <label>A meeting date to count from<input type="date" name="meeting" defaultValue={s.meeting} required /></label>
            <label>Days between meetings<input type="number" name="interval" min={7} max={60} defaultValue={s.interval} required /></label>
            <label>Days to vote after an OV<input type="number" name="vote_days" min={1} max={14} defaultValue={s.voteDays} required /></label>
            <div><Submit>Save</Submit></div>
          </form>
        )}
      </section>
      <section className="card">
        <h2>Google Drive backup</h2>
        <p className={`notice ${!driveConfigured() || s.syncError ? 'warn' : 'ok'}`}>
          {!driveConfigured() ? 'Not connected. Add DRIVE_BRIDGE_URL and DRIVE_BRIDGE_SECRET (see the README).'
            : s.syncError ? s.syncError
            : s.lastSync ? `Last updated ${new Date(s.lastSync).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}` : 'Not run yet.'}
        </p>
        <p className="muted">The sheet is rewritten from this app after each change. If the app is down, write changes in the “Offline updates” tab, then enter them here when it is back.</p>
        <form action={syncNow}><Submit>Sync now</Submit></form>
      </section>
    </>
  );
}
