import { currentMember } from '@/lib/auth';
import { q } from '@/lib/db';
import { bridge } from '@/lib/drive';

export const maxDuration = 60;

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentMember();
  if (!me || me.must_change) return new Response('Please sign in', { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return new Response('Not found', { status: 404 });
  const [d] = await q('SELECT filename, content, drive_file_id FROM documents WHERE id=$1', [id]);
  if (!d) return new Response('Not found', { status: 404 });
  let bytes: Buffer = d.content;
  if (!bytes) {
    try {
      bytes = Buffer.from((await bridge<{ base64: string }>('getFile', { fileId: d.drive_file_id })).base64, 'base64');
    } catch (e) {
      console.error(e);
      return new Response('Could not fetch the file from Google Drive', { status: 502 });
    }
  }
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(d.filename)}`,
      'Cache-Control': 'private, no-store',
    },
  });
}
