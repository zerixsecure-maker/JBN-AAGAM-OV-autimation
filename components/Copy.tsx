'use client';

import { useState } from 'react';

export default function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="copy">
      <button type="button" className="btn secondary" onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}>
        {done ? 'Copied ✓' : label}
      </button>
      <a className="btn secondary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
    </span>
  );
}
