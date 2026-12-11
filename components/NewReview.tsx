'use client';

import { useEffect, useRef, useState } from 'react';
import MemberSelect from './MemberSelect';

/** Asks for the approver's name when the ticket starts approved, and for clash details when it starts as a clash. */
export default function NewReview({ members }: { members: { id: number; name: string }[] }) {
  const [next, setNext] = useState('ov');
  const [declined, setDeclined] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = ref.current?.closest('form');
    const check = () => setDeclined((form?.elements.namedItem('interested') as HTMLSelectElement | null)?.value === 'no');
    check();
    form?.addEventListener('change', check);
    return () => form?.removeEventListener('change', check);
  }, []);

  return (
    <div ref={ref}>
      {declined ? <p className="notice warn">Not interested: this will be saved as “Not proceeding”.</p> : (
        <>
          <label>Management review
            <select name="next" value={next} onChange={(e) => setNext(e.target.value)}>
              <option value="ov">Approved: start the OV</option>
              <option value="review">Not reviewed yet: keep for review</option>
              <option value="clash">Category clash: close and record it</option>
            </select>
          </label>
          {next === 'clash' && (
            <>
              <label>Clashes with (member, company or category) *<input name="clash_with" maxLength={300} /></label>
              <label>Note<input name="clash_note" maxLength={1000} /></label>
            </>
          )}
          {next !== 'review' && <MemberSelect members={members} label={next === 'clash' ? 'Marked by' : 'Approved by'} />}
        </>
      )}
    </div>
  );
}
