import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { currentMember } from '@/lib/auth';
import { logout } from './actions';
import './globals.css';

export const metadata: Metadata = { title: 'JBN AAGAM · OV Tracker', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await currentMember();
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/" className="brand">JBN AAGAM <span>OV Tracker</span></Link>
          {me && (
            <nav>
              <Link href="/">Dashboard</Link>
              <Link href="/visitors">Visitors</Link>
              <Link href="/team">Team</Link>
              <Link href="/settings">Settings</Link>
              <form action={logout}><button className="link">Sign out ({me.name})</button></form>
            </nav>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
