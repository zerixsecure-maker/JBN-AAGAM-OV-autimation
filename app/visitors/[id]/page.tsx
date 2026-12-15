import { notFound } from 'next/navigation';
import {
  castVote, cancelOv, resumeFuture, completeOv, decide, deletePermanently, setStatus, editVisitor, extendVoting, markClash, removeTicket, reopen, reviewVisitor, saveCategory,
  saveInduction, saveObservation, scheduleOv,
} from '../../actions';
import { requireAccess } from '@/lib/access';
import { activeMembers, getObservations, getOvHistory, getSettings, getVisitor, listVisitors, type Observation } from '@/lib/data';
import { q } from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { DOC_KINDS, OPEN_STAGES, STAGES, ticketCode, type DocKind, type Stage } from '@/lib/workflow';
import { assignmentMessage, calendarLink, observationMessage } from '@/lib/messages';
import { links, votingMail, welcomeMail } from '@/lib/mail';
import { DueBadge } from '@/components/Ticket';
import VisitorFields from '@/components/VisitorFields';
import Upload from '@/components/Upload';
import Copy from '@/components/Copy';
import Flash from '@/components/Flash';
import Submit from '@/components/Submit';
import MemberSelect from '@/components/MemberSelect';
import ShareOv from '@/components/ShareOv';

const digits = (s: string) => s.replace(/\D/g, '').slice(-10);

function ObservationFields({ o }: { o?: Observation }) {
  return (
    <>
      <label>References called and spoken<textarea name="references_note" defaultValue={o?.references_note} /></label>
      <div className="two">
        <label>Positive points<textarea name="positives" defaultValue={o?.positives} /></label>
        <label>Negative points<textarea name="negatives" defaultValue={o?.negatives} /></label>
      </div>
      <label>To induct?
        <select name="recommendation" defaultValue={o?.recommendation ?? ''}>
          <option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option>
        </select>
      </label>
      <label>Remarks / final reasoning<textarea name="remarks" defaultValue={o?.remarks} /></label>
    </>
  );
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; err?: string }>;
}) {
  await requireAccess();
  const v = await getVisitor(Number((await params).id));
  if (!v) notFound();
  const [members, s, all, votes, docs, history, observations] = await Promise.all([
    activeMembers(), getSettings(), listVisitors(),
    q('SELECT vt.*, m.name FROM votes vt JOIN members m ON m.id=vt.member_id WHERE visitor_id=$1 ORDER BY m.name', [v.id]),
    q('SELECT id, kind, filename, size, drive_url FROM documents WHERE visitor_id=$1 ORDER BY id', [v.id]),
    q('SELECT a.action, a.created_at, m.name FROM activity a LEFT JOIN members m ON m.id=a.member_id WHERE visitor_id=$1 ORDER BY a.id DESC', [v.id]),
    getObservations(v.id),
  ]);
  const ovHistory = (await getOvHistory()).filter((h) => h.visitor_id === v.id);
  const id = <input type="hidden" name="id" value={v.id} />;
  const stamp = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const open = OPEN_STAGES.includes(v.stage as Stage);
  const others = all.filter((o) => o.id !== v.id);
  const samePhone = digits(v.phone).length === 10 ? others.filter((o) => digits(o.phone) === digits(v.phone)) : [];
  const sameCategory = v.category ? others.filter((o) =>
    !['rejected', 'dropped', 'removed'].includes(o.stage) && o.category.toLowerCase() === v.category.toLowerCase()) : [];
  const load = (memberId: number) => all.filter((o) => o.stage === 'ov_pending' && o.assignee_ids.includes(memberId)).length;
  const waiting = members.filter((m) => !votes.some((x) => x.member_id === m.id));
  const assigned = members.filter((m) => v.assignee_ids.includes(m.id));
  const shareFiles = docs.filter((d) => d.kind === 'ov' || d.kind === 'photos').map((d) => ({ url: `/api/documents/${d.id}`, name: d.filename }));
  const voteMail = links(votingMail(v, members, votes));
  const welcome = links(welcomeMail(v));
  const noEmails = members.filter((m) => !m.email).map((m) => m.name);
  const showDetails = ['discussion', 'voting', 'approved'].includes(v.stage);

  const categoryForm = (intent: 'start' | 'save') => (
    <form action={saveCategory} key={String(v.updated_at) + intent}>
      {id}
      <label>Category<input name="category" defaultValue={v.category} maxLength={120} required={intent === 'start'} /></label>
      <label>Inclusions<textarea name="inclusions" defaultValue={v.inclusions} required={intent === 'start'} /></label>
      <label>Exclusions<textarea name="exclusions" defaultValue={v.exclusions} required={intent === 'start'} /></label>
      <MemberSelect members={members} />
      {intent === 'start'
        ? <Submit name="intent" value="start">Start voting</Submit>
        : <Submit className="btn secondary" name="intent" value="save">Save</Submit>}
    </form>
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
      {v.decided_by && (
        <p className={`notice ${v.stage === 'approved' ? 'ok' : 'bad'}`}>
          <b>{STAGES[v.stage as Stage]} by {v.decided_by}</b> on {formatDate(v.decided_on)}{v.decision_note && `. ${v.decision_note}`}
        </p>
      )}
      {v.stage === 'clash' && <p className="notice bad"><b>Category clash with {v.clash_with}</b>, marked by {v.clash_by} on {formatDate(v.clash_on)}{v.clash_note && `. ${v.clash_note}`}. Saved in the “Category clashes” sheet.</p>}
      {v.stage === 'removed' && <p className="notice bad"><b>Removed by {v.removed_by}</b> on {formatDate(v.removed_on)}{v.removed_reason && `. ${v.removed_reason}`}. Files are kept in Drive under “Not approved”.</p>}
      <section className="card">
        <h2>Status</h2>
        {v.status_text
          ? <p className="status-line"><b>{v.status_text}</b> <span className="muted">· {v.status_by}{v.status_at && `, ${stamp(v.status_at)}`}</span></p>
          : <p className="muted">No status set yet.</p>}
        <form action={setStatus} key={v.status_text + String(v.status_at)}>
          {id}
          <label>Update status
            <input name="status" list="status-ideas" maxLength={200} defaultValue={v.status_text} placeholder="e.g. Waiting for documents" />
          </label>
          <datalist id="status-ideas">
            <option value="Waiting for documents" /><option value="Waiting for visitor reply" /><option value="OV date fixed" />
            <option value="OV done, waiting for discussion" /><option value="On hold" /><option value="Waiting for M-Com meeting" />
          </datalist>
          <MemberSelect members={members} />
          <Submit>Save status</Submit>
        </form>
      </section>
      {v.reviewed_by && <p className="muted">Approved for OV by {v.reviewed_by}</p>}
      {samePhone.length > 0 && <p className="notice warn">Same contact number as {samePhone.map((o) => `${o.name} (${ticketCode(o.id)})`).join(', ')}.</p>}
      {sameCategory.length > 0 && open && (
        <div className="notice warn">
          <p>Check for a category clash: {sameCategory.map((o) => `${o.name} (${STAGES[o.stage as Stage]})`).join(', ')} also applied under “{v.category}”.</p>
          <details>
            <summary>Mark this as a category clash</summary>
            <form action={markClash}>
              {id}
              <label>Clashes with<input name="clash_with" defaultValue={sameCategory.map((o) => `${o.name}${o.company ? ' (' + o.company + ')' : ''}`).join(', ')} required /></label>
              <label>Note<input name="clash_note" /></label>
              <MemberSelect members={members} />
              <Submit>Close as category clash</Submit>
            </form>
          </details>
        </div>
      )}

      {v.stage === 'review' && (
        <section className="card">
          <h2>M-Com decision</h2>
          <p className="muted">Decide at the M-Com sitting. Pick your name, add a note if needed, then choose the outcome.{v.interested === 'no' ? ' The visitor said they are not interested.' : ''}</p>
          <form action={reviewVisitor}>
            {id}
            <MemberSelect members={members} />
            <label>Note (reason, remarks)<input name="note" maxLength={1000} /></label>
            <Submit name="decision" value="approve">Proceed: start the OV</Submit>
            <Submit className="btn secondary" name="decision" value="drop">Not interested / not proceeding</Submit>
            <Submit className="btn secondary" name="decision" value="future">Not sure: keep for future reference</Submit>
            <details>
              <summary>Category clash</summary>
              <label>Clashes with (member, company or category)<input name="clash_with" maxLength={300} /></label>
              <Submit className="btn secondary" name="decision" value="clash">Mark as category clash</Submit>
            </details>
          </form>
        </section>
      )}

      {v.stage === 'future' && (
        <section className="card">
          <h2>Future reference</h2>
          <p className="notice warn">
            <b>{v.future_kind === 'ov_cancelled' ? 'OV cancelled' : 'Not sure yet'}</b>
            {v.future_note && <>: {v.future_note}</>} <span className="muted">· {v.future_by}{v.future_on && `, ${formatDate(v.future_on)}`}</span>
          </p>
          <p className="muted">Nothing is due while a ticket is here. Take it out when the visitor is ready.</p>
          <form action={resumeFuture}>
            {id}
            <MemberSelect members={members} />
            <Submit name="to" value="ov">Plan the OV now</Submit>
            <Submit className="btn secondary" name="to" value="review">Back to M-Com decision</Submit>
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
          <details>
            <summary>Cancel this OV</summary>
            <p className="muted">The cancelled OV stays on record for future reference. The ticket stays open so a new OV can be planned.</p>
            <form action={cancelOv}>
              {id}
              <MemberSelect members={members} />
              <label>Reason<input name="reason" maxLength={500} /></label>
              <Submit className="btn secondary">Cancel OV</Submit>
            </form>
          </details>
          {v.ov_date && <a className="btn secondary" href={calendarLink(v)} target="_blank" rel="noreferrer">Add to Google Calendar</a>}
        </section>
      )}

      {ovHistory.length > 0 && (
        <section className="card">
          <h2>OV plan history</h2>
          <ul className="status-list">
            {ovHistory.map((h) => (
              <li key={h.id}>
                <span className={`badge ${h.event === 'cancelled' ? 'bad' : 'calm'}`}>{h.event}</span>{' '}
                {h.ov_date ? formatDate(h.ov_date) : 'no date'}{h.ov_time && ` ${h.ov_time}`} · {h.members || 'no members'}
                {h.reason && <> · <i>{h.reason}</i></>} <span className="muted">· {h.by_name && `${h.by_name}, `}{stamp(h.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(v.stage === 'ov_pending' || observations.length > 0) && (
        <section className="card">
          <h2>{v.stage === 'ov_pending' ? '2. After the OV: upload photos, then observations' : 'OV observations'}</h2>
          {v.ov_done_on && <p className="muted">OV conducted {formatDate(v.ov_done_on)} by {v.assignees.join(', ') || '—'}</p>}
          {v.stage === 'ov_pending' && !docs.some((d) => d.kind === 'photos' || d.kind === 'ov') && (
            <p className="notice warn">Upload the OV form or photos under Documents below first, so they can be shared with the observations.</p>
          )}
          {observations.map((o) => (
            <div className="obs" key={o.member_id}>
              <b>{o.name}</b> <span className="muted">· {o.recommendation === 'yes' ? 'Induct' : o.recommendation === 'no' ? 'Do not induct' : 'no recommendation'}</span>
              <p className="pre"><b>References:</b> {o.references_note || '—'}<br /><b>Positives:</b> {o.positives || '—'}<br /><b>Negatives:</b> {o.negatives || '—'}{o.remarks && <><br /><b>Remarks:</b> {o.remarks}</>}</p>
              <ShareOv text={observationMessage(v, o)} files={shareFiles} label={`Share ${o.name}’s observations on WhatsApp`} />
              {['ov_pending', 'discussion'].includes(v.stage) && (
                <details>
                  <summary>Edit</summary>
                  <form action={saveObservation} key={String(o.updated_at)}>{id}<input type="hidden" name="by" value={o.member_id} /><ObservationFields o={o} /><Submit>Save changes</Submit></form>
                </details>
              )}
            </div>
          ))}
          {['ov_pending', 'discussion'].includes(v.stage) && (
            <details open={observations.length === 0}>
              <summary>Add observations</summary>
              {assigned.length ? (
                <form action={saveObservation}>
                  {id}
                  <MemberSelect members={assigned} label="Observations by" />
                  <ObservationFields />
                  <Submit>Save observations</Submit>
                </form>
              ) : <p className="notice warn">Assign the OV members in the plan first.</p>}
            </details>
          )}
          {v.stage === 'ov_pending' && (
            <>
              <hr />
              <form action={completeOv}>
                {id}
                <label>OV conducted on<input type="date" name="ov_done_on" defaultValue={s.today} max={s.today} /></label>
                <MemberSelect members={members} />
                <Submit>OV done: move to discussion</Submit>
              </form>
            </>
          )}
        </section>
      )}

      {v.stage === 'discussion' && (
        <section className="card">
          <h2>3. Discussion, then define the category</h2>
          <p className="muted">After the M-Com have discussed offline, set the category, inclusions and exclusions. Voting starts when you save. Decision due {formatDate(v.vote_due)}.</p>
          {categoryForm('start')}
          <details>
            <summary>Move the deadline</summary>
            <form action={extendVoting}>{id}<label>New date<input type="date" name="vote_due" min={s.today} required /></label><Submit>Move</Submit></form>
          </details>
        </section>
      )}

      {(v.stage === 'voting' || votes.length > 0) && (
        <section className="card">
          <h2>4. Voting: {v.yes} yes · {v.no} no · {v.abstain} abstain</h2>
          {v.stage === 'voting' && <p className="muted">Decide by {formatDate(v.vote_due)}. Waiting for: {waiting.map((m) => m.name).join(', ') || 'nobody'}</p>}
          {(v.inclusions || v.exclusions) && <p className="pre"><b>Category:</b> {v.category}<br /><b>Inclusions:</b> {v.inclusions || '—'}<br /><b>Exclusions:</b> {v.exclusions || '—'}</p>}
          {votes.length > 0 && (
            <div className="scroll"><table><tbody>
              {votes.map((x) => <tr key={x.member_id}><td>{x.name}</td><td><b>{x.vote}</b></td><td className="pre">{x.comment}</td></tr>)}
            </tbody></table></div>
          )}
          {v.stage === 'voting' && (
            <>
              <p>
                <a className="btn secondary" href={voteMail.gmail} target="_blank" rel="noreferrer">Email the M-Com (Gmail)</a>
                <a className="btn secondary" href={voteMail.mailto}>Email the M-Com (mail app)</a>
              </p>
              {noEmails.length > 0 && <p className="notice warn">No email saved for {noEmails.join(', ')}. Add them on the Team page.</p>}
              <form action={castVote} key={String(v.updated_at)}>
                {id}
                <MemberSelect members={members} />
                <label>Input or comment<textarea name="comment" /></label>
                <Submit name="vote" value="yes">Vote yes</Submit>
                <Submit className="btn secondary" name="vote" value="no">Vote no</Submit>
                <Submit className="btn secondary" name="vote" value="abstain">Abstain</Submit>
              </form>
              <hr />
              <h2>Final decision</h2>
              <form action={decide}>
                {id}
                <MemberSelect members={members} />
                <label>Note<input name="decision_note" maxLength={1000} /></label>
                <Submit name="decision" value="approved">Approve</Submit>
                <Submit className="btn secondary" name="decision" value="rejected">Reject</Submit>
              </form>
              <details>
                <summary>Move the decision deadline</summary>
                <form action={extendVoting}>{id}<label>New date<input type="date" name="vote_due" min={s.today} required /></label><Submit>Move</Submit></form>
              </details>
            </>
          )}
        </section>
      )}

      {v.stage === 'approved' && (
        <section className="card">
          <h2>5. Welcome and induction</h2>
          {v.email ? (
            <p>
              <a className="btn" href={welcome.gmail} target="_blank" rel="noreferrer">Draft welcome email (Gmail)</a>
              <a className="btn secondary" href={welcome.mailto}>Draft welcome email (mail app)</a>
            </p>
          ) : <p className="notice warn">No email saved for this visitor. Add it under “Edit visitor details” to draft the welcome email.</p>}
          <form action={saveInduction} key={String(v.updated_at)}>
            {id}
            <label>Induction date<input type="date" name="induction_date" defaultValue={v.induction_date ?? ''} /></label>
            <fieldset className="checks"><label><input type="checkbox" name="inducted" defaultChecked={v.inducted} />Inducted</label></fieldset>
            <Submit>Save</Submit>
          </form>
          <details><summary>Edit category, inclusions and exclusions</summary>{categoryForm('save')}</details>
        </section>
      )}
      {v.stage === 'voting' && showDetails && (
        <section className="card"><details><summary>Edit category, inclusions and exclusions</summary>{categoryForm('save')}</details></section>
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
                  <span className="muted">({Math.ceil(d.size / 1024)} KB, {d.drive_url ? 'in Drive' : 'waiting to reach Drive'})</span>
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
        {!open && (
          <details>
            <summary>Reopen this ticket</summary>
            <form action={reopen}>{id}<MemberSelect members={members} /><Submit className="btn secondary">Reopen ticket</Submit></form>
          </details>
        )}
        {v.stage === 'removed' && (
          <details>
            <summary>Delete permanently</summary>
            <p className="notice bad">This erases the ticket, votes and observations from the app and cannot be undone. Nothing is deleted from Google Drive. Delete the “{v.folder_title || 'Not approved'}” folder and the sheet rows by hand if you want them gone too.</p>
            <form action={deletePermanently}>
              {id}
              <MemberSelect members={members} />
              <label>Type {ticketCode(v.id)} to confirm<input name="confirm" autoComplete="off" /></label>
              <Submit>Delete permanently</Submit>
            </form>
          </details>
        )}
        {v.stage !== 'removed' && (
          <details>
            <summary>Remove this ticket</summary>
            <p className="muted">Nothing is deleted. The ticket is closed as “not approved”, its Drive folder is renamed “Not approved - …”, and the sheet keeps the row.</p>
            <form action={removeTicket}>
              {id}
              <MemberSelect members={members} />
              <label>Reason<input name="reason" maxLength={500} /></label>
              <label>Type REMOVE to confirm<input name="confirm" /></label>
              <Submit>Remove ticket</Submit>
            </form>
          </details>
        )}
      </section>

      <section className="card">
        <details>
          <summary>History ({history.length})</summary>
          <ul>{history.map((h, i) => <li key={i}><span className="muted">{stamp(h.created_at)}</span> {h.name && `${h.name}: `}{h.action}</li>)}</ul>
        </details>
      </section>
    </>
  );
}
