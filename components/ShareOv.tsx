'use client';

import { useState } from 'react';

type F = { url: string; name: string };

/** On a phone this hands the text and the PDFs to WhatsApp together. On a computer it opens WhatsApp with the text. */
export default function ShareOv({ text, files, label }: { text: string; files: F[]; label: string }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function share() {
    setBusy(true);
    setNote('');
    try {
      const pdfs = await Promise.all(files.map(async (f) => {
        const r = await fetch(f.url);
        if (!r.ok) throw new Error(`Could not load ${f.name}`);
        return new File([await r.blob()], f.name, { type: 'application/pdf' });
      }));
      if (pdfs.length && navigator.canShare?.({ files: pdfs })) {
        await navigator.share({ files: pdfs, text });
        setNote('Pick the M-Com WhatsApp group in the sheet that opened.');
        return;
      }
      await navigator.clipboard.writeText(text).catch(() => {});
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
      setNote(files.length ? 'WhatsApp opened with the message. A computer cannot attach files from here: open them below and add them to the chat.' : 'WhatsApp opened with the message.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="btn" disabled={busy} onClick={share}>{busy ? 'Preparing…' : label}</button>
      {note && <p className="muted" role="status">{note}</p>}
      {note && files.length > 0 && <ul>{files.map((f) => <li key={f.url}><a href={f.url} target="_blank">{f.name}</a></li>)}</ul>}
    </div>
  );
}
