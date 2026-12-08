'use client';

import { useFormStatus } from 'react-dom';

export default function Submit({ children, className = 'btn', name, value }:
  { children: React.ReactNode; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} name={name} value={value} disabled={pending}>{children}</button>;
}
