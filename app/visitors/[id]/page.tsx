import { notFound } from 'next/navigation';
import {
  castVote, decide, deleteVisitor, editVisitor, extendVoting, reopen, reviewVisitor, saveInduction,
  saveObservations, scheduleOv,
} from '../../actions';
import { requireMember } from '@/lib/auth';
import { activeMembers, getSettings, getVisitor, listVisitors } from '@/lib/data';
import { q } from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { DOC_KINDS, OPEN_STAGES, STAGES, ticketCode, type DocKind, type Stage } from '@/lib/workflow';
import { assignmentMessage, calendarLink, observationMessage } from '@/lib/messages';
import { DueBadge } from '@/components/Ticket';
import VisitorFields from '@/components/VisitorFields';
import Upload from '@/components/Upload';
import Copy from '@/components/Copy';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';

const digits = (s: string) => s.replace(/\D/g, '').slice(-10);

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; err?: string }>;
}) {
  const me = await requireMember();
  const v = await getVisitor(Number((await params).id));
  if (!v) notFound();
  const [members, s, all, votes, docs, history] = await Promise.all([
    activeMembers(), getSettings(), listVisitors(),
    q('SELECT vt.*, m.name, r.name AS recorder FROM votes vt JOIN members m ON m.id=vt.member_id JOIN members r ON r.id=vt.recorded_by WHERE visitor_id=$1 ORDER BY m.name', [v.id]),
    q('SELECT d.id, d.kind, d.filename, d.size, d.drive_url, d.created_at, m.name FROM documents d JOIN members m ON m.id=d.uploaded_by WHERE visitor_id=$1 ORDER BY d.id', [v.id]),
    q('SELECT a.action, a.created_at, m.name FROM activity a LEFT JOIN members m ON m.id=a.member_id WHERE visitor_id=$1 ORDER BY a.id DESC', [v.id]),
  ]);
  const id = <input type="hidden" name="id" value={v.id} />;
  const stamp = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const others = all.filter((o) => o.id !== v.id);
  const samePhone = digits(v.phone).length === 10 ? others.filter((o) => digits(o.phone) === digits(v.phone)) : [];
  const sameCategory = v.category ? others.filter((o) =>
    !['rejected', 'dropped'].includes(o.stage) && o.category.toLowerCase() === v.category.toLowerCase()) : [];
  const load = (memberId: number) => all.filter((o) => o.stage === 'ov_pending' && o.assignee_ids.includes(memberId)).length;
  const waiting = members.filter((m) => !votes.some((x) => x.member_id === m.id));
  const mine = votes.find((x) => x.member_id === me.id);

  const observations = (
    <>
      <label>References called and spoken<textarea name="references_note" defaultValue={v.references_note} /></label>
      <div className="two">
        <label>Positive points<textarea name="positives" defaultValue={v.positives} /></label>
        <label>Negative points<textarea name="negatives" defaultValue={v.negatives} /></label>
      </div>
      <label>To induct?
        <select name="recommendation" defaultValue={v.recommendation}>
          <option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option>
        </select>
      </label>
      <label>Final reasoning<textarea name="conclusion" defaultValue={v.conclusion} /></label>
    </>
  );

  return (
    <>
      <Flash {...await searchParams} />
      <div className="row">
        <h1>{v.name}</h1>
        <div><span className={`stage s-${v.stage}`}>{STAGES[v.stage as Stage]}</span> <DueBadge v={v} today={s.today} /></div>
      </div>
      <p className="muted">
        {ticketCode(v.id)} · {v.company || 'No company'} · {v.category || 'No category'} · Sponsor: {v.sponsor || '—'} · Visited {formatDate(v.visit_date)}
        <br />
        {v.phone && <><a href={`tel:${v.phone}`}>{v.phone}</a> · <a href={`https://wa.me/91${digits(v.phone)}`} target="_blank" rel="noreferrer">WhatsApp</a></>}
        {v.email && <> · {v.email}</>}
      </p>
      {samePhone.length > 0 && <p className="notice warn">Same contact number as {samePhone.map((o) => `${o.name} (${ticketCode(o.id)})`).join(', ')}.</p>}
      {sameCategory.length > 0 && <p className="notice warn">Check for a category clash: {sameCategory.map((o) => `${o.name} (${STAGES[o.stage as Stage]})`).join(', ')} also applied under “{v.category}”.</p>}

      {v.stage === 'review' && (
        <section className="card">
          <h2>Management review</h2>
          <form action={reviewVisitor}>
            {id}
            <Submit name="decision" value="approve">Approve for OV</Submit>
            <Submit className="btn secondary" name="decision" value="drop">Not proceeding</Submit>
          </form>
        </section>
      )}

      {v.stage === 'ov_pending' && (
        <section className="card">
          <h2>1. Plan the OV</h2>
          <form action={scheduleOv} key={String(v.updated_at)}>
            {id}
            <fieldset className="checks">
              <legend className="muted">M-Com members conducting (2 or 3). The number is their other pending OVs.</legend>
              {members.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" name="members" value={m.id} defaultChecked={v.assignee_ids.includes(m.id)} />
                  {m.name} <span className="muted">({load(m.id) - (v.assignee_ids.includes(m.id) ? 1 : 0)})</span>
                </label>
              ))}
            </fieldset>
            <div className="two">
              <label>OV date<input type="date" name="ov_date" defaultValue={v.ov_date ?? ''} /></label>
              <label>Time<input type="time" name="ov_time" defaultValue={v.ov_time} /></label>
              <label>Mode
                <select name="ov_mode" defaultValue={v.ov_mode}><option value="physical">Physical</option><option value="virtual">Virtual</option></select>
              </label>
              <label>Must be completed by<input type="date" name="ov_due" defaultValue={v.ov_due ?? ''} /></label>
            </div>
            {v.ov_date && v.ov_due && v.ov_date > v.ov_due && <p className="notice warn">The OV date is after the deadline.</p>}
            <Submit>Save plan</Submit>
          </form>
          <Copy text={assignmentMessage(v)} label="Copy assignment message" />
          {v.ov_date && <a className="btn secondary" href={calendarLink(v)} target="_blank" rel="noreferrer">Add to Google Calendar</a>}
        </section>
      )}

      {v.stage === 'ov_pending' && (
        <section className="card">
          <h2>2. After the OV</h2>
          <form action={saveObservations} key={String(v.updated_at)}>
            {id}
            {observations}
            <label>OV conducted on<input type="date" name="ov_done_on" defaultValue={s.today} max={s.today} /></label>
            <Submit className="btn secondary" name="intent" value="save">Save draft</Submit>
            <Submit name="intent" value="complete">OV done: open voting ({s.voteDays} days)</Submit>
          </form>
        </section>
      )}

      {v.ov_done_on && v.stage !== 'ov_pending' && (
        <section className="card">
          <h2>OV observations</h2>
          <p className="muted">Conducted {formatDate(v.ov_done_on)} by {v.assignees.join(', ') || '—'}</p>
          <p className="pre"><b>References:</b> {v.references_note || '—'}</p>
          <p className="pre"><b>Positives:</b> {v.positives || '—'}</p>
          <p className="pre"><b>Negatives:</b> {v.negatives || '—'}</p>
          <p className="pre"><b>Induct?</b> {v.recommendation || '—'} {v.conclusion && `· ${v.conclusion}`}</p>
          <Copy text={observationMessage(v)} label="Copy observations for the group" />
          <details>
            <summary>Edit observations</summary>
            <form action={saveObservations} key={String(v.updated_at)}>{id}{observations}<Submit name="intent" value="save">Save</Submit></form>
          </details>
        </section>
      )}

      {(v.stage === 'voting' || votes.length > 0) && (
        <section className="card">
          <h2>Voting: {v.yes} yes · {v.no} no · {v.abstain} abstain</h2>
          {v.stage === 'voting' && <p className="muted">Decide by {formatDate(v.vote_due)}. Waiting for: {waiting.map((m) => m.name).join(', ') || 'nobody'}</p>}
          {votes.length > 0 && (
            <div className="scroll"><table><tbody>
              {votes.map((x) => (
                <tr key={x.member_id}>
                  <td>{x.name}{x.recorder !== x.name && <div className="muted">recorded by {x.recorder}</div>}</td>
                  <td><b>{x.vote}</b></td><td className="pre">{x.comment}</td>
                </tr>
              ))}
            </tbody></table></div>
          )}
          {v.stage === 'voting' && (
            <>
              <form action={castVote} key={String(v.updated_at)}>
                {id}
                {me.role === 'admin' && (
                  <label>Vote of
                    <select name="member_id" defaultValue={me.id}>
                      {members.map((m) => <option key={m.id} value={m.id}>{m.id === me.id ? `${m.name} (me)` : `${m.name} (given on WhatsApp)`}</option>)}
                    </select>
                  </label>
                )}
                <label>Input or comment<textarea name="comment" defaultValue={mine?.comment} /></label>
                <Submit name="vote" value="yes">Vote yes</Submit>
                <Submit className="btn secondary" name="vote" value="no">Vote no</Submit>
                <Submit className="btn secondary" name="vote" value="abstain">Abstain</Submit>
              </form>
              <hr />
              <h2>Final decision</h2>
              <form action={decide}>
                {id}
                <label>Note<input name="decision_note" maxLength={1000} /></label>
                <Submit name="decision" value="approved">Approve</Submit>
                <Submit className="btn secondary" name="decision" value="rejected">Reject</Submit>
              </form>
              <details>
                <summary>Move the voting deadline</summary>
                <form action={extendVoting}>{id}<label>New date<input type="date" name="vote_due" min={s.today} required /></label><Submit>Move</Submit></form>
              </details>
            </>
          )}
        </section>
      )}

      {v.stage === 'approved' && (
        <section className="card">
          <h2>Induction</h2>
          {v.decision_note && <p className="pre">{v.decision_note}</p>}
          <form action={saveInduction} key={String(v.updated_at)}>
            {id}
            <label>Induction date<input type="date" name="induction_date" defaultValue={v.induction_date ?? ''} /></label>
            <fieldset className="checks"><label><input type="checkbox" name="inducted" defaultChecked={v.inducted} />Inducted</label></fieldset>
            <Submit>Save</Submit>
          </form>
        </section>
      )}

      <section className="card">
        <h2>Documents</h2>
        <p className="muted">Photos are converted into one PDF. {v.drive_folder_url && <a href={v.drive_folder_url} target="_blank" rel="noreferrer">Open Drive folder</a>}</p>
        {(Object.entries(DOC_KINDS) as [DocKind, string][]).map(([kind, label]) => (
          <div key={kind}>
            <b>{label}</b>
            <ul>
              {docs.filter((d) => d.kind === kind).map((d) => (
                <li key={d.id}>
                  <a href={`/api/documents/${d.id}`} target="_blank">{d.filename}</a>{' '}
                  <span className="muted">({Math.ceil(d.size / 1024)} KB, {d.name}, {d.drive_url ? 'in Drive' : 'waiting to reach Drive'})</span>
                </li>
              ))}
            </ul>
            <Upload visitorId={v.id} kind={kind} label={label.toLowerCase().replace('ov', 'OV')} />
          </div>
        ))}
      </section>

      <section className="card">
        <details>
          <summary>Edit visitor details</summary>
          <form action={editVisitor} key={String(v.updated_at)}>{id}<VisitorFields v={v} today={s.today} /><Submit>Save details</Submit></form>
        </details>
        {!OPEN_STAGES.includes(v.stage as Stage) && (
          <form action={reopen}>{id}<Submit className="btn secondary">Reopen ticket</Submit></form>
        )}
        {me.role === 'admin' && (
          <details>
            <summary>Delete this ticket</summary>
            <form action={deleteVisitor}>{id}<label>Type DELETE to confirm<input name="confirm" /></label><Submit>Delete</Submit></form>
          </details>
        )}
      </section>

      <section className="card">
        <details>
          <summary>History ({history.length})</summary>
          <ul>{history.map((h, i) => <li key={i}><span className="muted">{stamp(h.created_at)}</span> {h.name}: {h.action}</li>)}</ul>
        </details>
      </section>
    </>
  );
}
