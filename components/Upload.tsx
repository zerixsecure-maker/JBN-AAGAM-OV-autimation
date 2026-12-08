'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const MAX = 4 * 1024 * 1024;

async function toJpeg(file: File, side: number, quality: number): Promise<{ bytes: ArrayBuffer; w: number; h: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error(`${file.name} could not be read. Use a JPG or PNG photo, or a PDF`);
  });
  const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Conversion failed'))), 'image/jpeg', quality));
  return { bytes: await blob.arrayBuffer(), w: canvas.width, h: canvas.height };
}

/** One A4 page per photo. Compression tightens until the PDF fits the upload limit. */
async function imagesToPdf(files: File[]): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  for (const [side, quality] of [[2000, 0.8], [1600, 0.7], [1300, 0.6], [1000, 0.55]]) {
    const pdf = await PDFDocument.create();
    for (const file of files) {
      const img = await toJpeg(file, side, quality);
      const jpg = await pdf.embedJpg(img.bytes);
      const [pw, ph] = img.w > img.h ? [842, 595] : [595, 842];
      const s = Math.min(pw / img.w, ph / img.h);
      pdf.addPage([pw, ph]).drawImage(jpg, { x: (pw - img.w * s) / 2, y: (ph - img.h * s) / 2, width: img.w * s, height: img.h * s });
    }
    const out = new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
    if (out.size <= MAX) return out;
  }
  throw new Error('Too many pages for one upload. Upload them in two parts');
}

export default function Upload({ visitorId, kind, label }: { visitorId: number; kind: string; label: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  function add(list: FileList | null) {
    if (!list) return;
    setNote('');
    const picked = Array.from(list); // copy now: the input is cleared right after
    setFiles((old) => [...old, ...picked]);
  }

  async function upload() {
    setBusy(true);
    setNote('');
    try {
      const pdfs = files.filter((f) => f.type === 'application/pdf');
      if (pdfs.length && files.length > 1) throw new Error('Upload one PDF on its own, or photos only');
      const blob = pdfs.length ? pdfs[0] : await imagesToPdf(files);
      if (blob.size > MAX) throw new Error('This PDF is larger than 4 MB. Compress it or upload photos instead');
      const body = new FormData();
      body.set('kind', kind);
      body.set('file', blob, 'upload.pdf');
      const res = await fetch(`/api/visitors/${visitorId}/documents`, { method: 'POST', body });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Upload failed');
      setFiles([]);
      setNote('Uploaded');
      router.refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="upload">
      <label className="btn secondary">
        {files.length ? 'Add another page' : `Add ${label}`}
        <input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </label>
      {files.length > 0 && (
        <>
          <ol className="pages">
            {files.map((f, i) => (
              <li key={i}>
                <span>{f.name}</span>
                <button type="button" className="link" disabled={busy} onClick={() => setFiles(files.filter((_, j) => j !== i))}>remove</button>
              </li>
            ))}
          </ol>
          <button type="button" className="btn" disabled={busy} onClick={upload}>
            {busy ? 'Converting and uploading…' : files[0].type === 'application/pdf' ? 'Upload PDF' : `Save ${files.length} page(s) as PDF`}
          </button>
        </>
      )}
      {note && <p className="muted" role="status">{note}</p>}
    </div>
  );
}
