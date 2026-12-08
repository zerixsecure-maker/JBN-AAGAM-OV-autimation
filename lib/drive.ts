// Talks to the Google Apps Script bridge in apps-script/Code.gs.
export function driveConfigured(): boolean {
  return Boolean(process.env.DRIVE_BRIDGE_URL && process.env.DRIVE_BRIDGE_SECRET);
}
export async function bridge<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!driveConfigured()) throw new Error('Google Drive is not connected yet');
  const res = await fetch(process.env.DRIVE_BRIDGE_URL!, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: process.env.DRIVE_BRIDGE_SECRET, action, ...payload }),
    cache: 'no-store',
    signal: AbortSignal.timeout(45000),
  });
  const text = await res.text();
  let data: { ok?: boolean; error?: string };
  try { data = JSON.parse(text); } catch { throw new Error(`Drive bridge returned HTTP ${res.status}; check the web app URL and access setting`); }
  if (!data.ok) throw new Error('Drive bridge: ' + (data.error || 'request failed'));
  return data as T;
}
