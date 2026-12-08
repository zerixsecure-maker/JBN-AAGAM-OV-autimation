import Link from 'next/link';

export default function NotFound() {
  return <div className="card narrow"><h1>Not found</h1><Link href="/">Back to the dashboard</Link></div>;
}
