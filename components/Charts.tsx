// Small server-rendered SVG charts. No chart library, so nothing to load in the browser.
export const PALETTE = ['#8a1c2b', '#d9822b', '#2f7d57', '#3b6ea5', '#7d5ba6', '#8a8f98', '#c2b13a', '#b34f8e', '#4aa3a3'];

export type Slice = { label: string; value: number; color?: string };

export function Donut({ data, centre, sub }: { data: Slice[]; centre?: string; sub?: string }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="chart-row">
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={data.map((d) => `${d.label} ${d.value}`).join(', ')}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--line)" strokeWidth="18" />
        {total > 0 && data.map((d, i) => {
          const len = (d.value / total) * C;
          const el = (
            <circle key={d.label} cx="70" cy="70" r={R} fill="none" stroke={d.color ?? PALETTE[i % PALETTE.length]} strokeWidth="18"
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
          );
          offset += len;
          return d.value > 0 ? el : null;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="24" fontWeight="700" fill="var(--ink)">{centre ?? total}</text>
        {sub && <text x="70" y="86" textAnchor="middle" fontSize="10" fill="var(--muted)">{sub}</text>}
      </svg>
      <ul className="legend">
        {data.map((d, i) => (
          <li key={d.label}><i style={{ background: d.color ?? PALETTE[i % PALETTE.length] }} />{d.label}: <b>{d.value}</b></li>
        ))}
      </ul>
    </div>
  );
}

/** A ring showing part of a whole, such as visitors closed this cycle. */
export function Ring({ value, total, label }: { value: number; total: number; label: string }) {
  const R = 52, C = 2 * Math.PI * R;
  const share = total > 0 ? value / total : 0;
  return (
    <div className="chart-row">
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={`${value} of ${total} ${label}`}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--line)" strokeWidth="14" />
        <circle cx="70" cy="70" r={R} fill="none" stroke="#2f7d57" strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${share * C} ${C}`} transform="rotate(-90 70 70)" />
        <text x="70" y="68" textAnchor="middle" fontSize="24" fontWeight="700" fill="var(--ink)">{total ? Math.round(share * 100) : 0}%</text>
        <text x="70" y="86" textAnchor="middle" fontSize="10" fill="var(--muted)">{value} of {total}</text>
      </svg>
      <p className="muted">{label}</p>
    </div>
  );
}

export function Bars({ data, horizontal = false, color = PALETTE[0] }: { data: Slice[]; horizontal?: boolean; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (horizontal) {
    return (
      <div className="hbars" role="img" aria-label={data.map((d) => `${d.label} ${d.value}`).join(', ')}>
        {data.map((d) => (
          <div className="hbar" key={d.label}>
            <span>{d.label}</span>
            <span className="track"><span style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? color }} /></span>
            <b>{d.value}</b>
          </div>
        ))}
      </div>
    );
  }
  const W = 36, H = 110;
  return (
    <svg viewBox={`0 0 ${data.length * W} ${H + 34}`} width="100%" role="img" aria-label={data.map((d) => `${d.label} ${d.value}`).join(', ')}>
      {data.map((d, i) => {
        const h = (d.value / max) * H;
        return (
          <g key={d.label + i}>
            <rect x={i * W + 6} y={H - h + 14} width={W - 12} height={h} rx="3" fill={d.color ?? color} />
            <text x={i * W + W / 2} y={H - h + 10} textAnchor="middle" fontSize="10" fill="var(--ink)">{d.value}</text>
            <text x={i * W + W / 2} y={H + 28} textAnchor="middle" fontSize="9" fill="var(--muted)">{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
