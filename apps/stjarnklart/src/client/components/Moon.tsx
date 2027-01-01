/** The moon as it stands in the sky here: lit from the right while it grows. */
export function Moon({ lit, growing, className }: { lit: number; growing: boolean; className?: string }) {
  const k = Math.abs(1 - 2 * lit) * 9;
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={className}>
      <circle cx={10} cy={10} r={9} fill="var(--moon-dark)" opacity={0.55} />
      <path d={`M10 1A9 9 0 0 1 10 19A${k} 9 0 0 ${lit > 0.5 ? 1 : 0} 10 1Z`} fill="var(--moon)" transform={growing ? undefined : "rotate(180 10 10)"} />
    </svg>
  );
}
