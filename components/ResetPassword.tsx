'use client';

import { useActionState } from 'react';
import { resetPassword } from '@/app/actions';
import Submit from './Submit';

export default function ResetPassword({ id, hasPassword }: { id: number; hasPassword: boolean }) {
  const [state, action] = useActionState(resetPassword, null);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <Submit className="btn secondary">{hasPassword ? 'Reset password' : 'Create password'}</Submit>
      {state && 'password' in state && (
        <p className="notice ok">Temporary password for {state.name}: <code>{state.password}</code><br />
          Send it to them privately. It is shown only once.</p>
      )}
      {state && 'error' in state && <p className="notice bad">{state.error}</p>}
    </form>
  );
}
