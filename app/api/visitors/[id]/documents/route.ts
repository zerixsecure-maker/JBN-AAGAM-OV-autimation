import { after, NextResponse } from 'next/server';
import { hasAccess } from '@/lib/access';
import { q } from '@/lib/db';
import { getVisitor } from '@/lib/data';
import { syncDrive } from '@/lib/sync';
import { setSetting } from '@/lib/data';
import { DOC_KINDS, ticketCode, type DocKind } from '@/lib/workflow';
import { todayIST } from '@/lib/dates';

export const maxDuration = 60;
const MAX = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  // Cross-site request protection: the browser's Origin must be this site.
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!origin || new URL(origin).host !== host) return fail('Blocked', 403);
  if (!(await hasAccess())) return fail('Open the team link again', 401);
  const v = await getVisitor(Number((await params).id));
  if (!v) return fail('Visitor not found', 404);
  if (Number(req.headers.get('content-length')) > MAX + 10000) return fail('File is larger than 4 MB', 413);

  const form = await req.formData();
  const kind = String(form.get('kind')) as DocKind;
  const file = form.get('file');
  if (!Object.hasOwn(DOC_KINDS, kind) || !(file instanceof File)) return fail('Choose a file', 400);
  if (file.size > MAX) return fail('File is larger than 4 MB', 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return fail('Only PDF or image files are accepted', 415);

  // The document id keeps every filename unique, so one upload can never replace another in Drive.
  const [{ n }] = await q<{ n: number }>("SELECT nextval('documents_id_seq')::int AS n");
  const safeName = v.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'visitor';
  const filename = `${ticketCode(v.id)} ${DOC_KINDS[kind]} - ${safeName} - ${todayIST()} (D${n}).pdf`;
  await q('INSERT INTO documents (id, visitor_id, kind, filename, content, size) VALUES ($1,$2,$3,$4,$5,$6)',
    [n, v.id, kind, filename, bytes, bytes.length]);
  await q('UPDATE visitors SET updated_at=now() WHERE id=$1', [v.id]);
  await q('INSERT INTO activity (visitor_id, action) VALUES ($1,$2)', [v.id, `uploaded ${DOC_KINDS[kind]}`]);
  await setSetting('changed_at', new Date().toISOString());
  after(() => syncDrive().catch((e) => console.error('Drive sync failed', e)));
  return NextResponse.json({ ok: true });
}
