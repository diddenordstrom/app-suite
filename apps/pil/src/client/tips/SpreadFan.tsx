const pt = (r: number, deg: number): string => {
  const a = (deg * Math.PI) / 180;
  return `${(r * Math.sin(a)).toFixed(1)},${(-r * Math.cos(a)).toFixed(1)}`;
};
const sector = (r0: number, r1: number, a0: number, a1: number): string =>
  `M${pt(r1, a0)} A${r1} ${r1} 0 0 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0} ${r0} 0 0 0 ${pt(r0, a0)} Z`;

export interface FanSlice {
  /** The board number: 5, 20 or 1, left to right as the player sees the board. */
  n: number;
  /** 0..1 */
  share: number;
  /** Shown as text, already formatted. */
  pct: string;
}

/** Three wedges around the 20 as seen from the thrower: 5 left, 20 up, 1 right; the 20 is signature coloured, the strength is the share. */
export function SpreadFan({ slices, label }: { slices: [FanSlice, FanSlice, FanSlice]; label: string }) {
  const max = Math.max(...slices.map((s) => s.share), 0.01);
  return (
    <svg viewBox="-84 -126 168 106" className="block w-full" role="img" aria-label={label}>
      {slices.map((s, i) => (
        <path
          key={s.n}
          d={sector(28, 124, (i - 1) * 26 - 12, (i - 1) * 26 + 12)}
          fill={s.n === 20 ? "var(--signature)" : "var(--chart-1)"}
          fillOpacity={0.15 + (0.55 * s.share) / max}
          stroke="var(--card)"
          strokeWidth={2}
        />
      ))}
      {slices.map((s, i) => {
        const a = ((i - 1) * 26 * Math.PI) / 180;
        const x = 92 * Math.sin(a);
        const y = -92 * Math.cos(a);
        return (
          <g key={s.n} fontFamily="inherit" textAnchor="middle">
            <text x={x} y={y} fontSize={15} fontWeight={900} fill="var(--foreground)">{s.n}</text>
            <text x={x} y={y + 16} fontSize={12} fontWeight={700} fill="var(--muted-foreground)">{s.pct}</text>
          </g>
        );
      })}
    </svg>
  );
}
