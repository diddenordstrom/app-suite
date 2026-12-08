/**
 * The throw from the side, as a static final pose: the arm has followed through until the hand points at the
 * board and the dart is in flight on the aim line (signature colour). Drawn in currentColor on --card. The
 * forearm group is a rotation about the elbow and the hand a rotation about the wrist, both kept in
 * `data-part` groups so an animation can be added later (the dart in hand is left out of the final pose).
 */
export function ThrowDrawing({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 320 200" className="block w-full text-foreground" role="img" aria-label={label}>
      <g fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <g data-part="body">
          <circle cx={58} cy={62} r={22} />
          <path d="M72 58 h6" strokeWidth={2.6} />
          <path d="M50 84 C46 120 44 160 46 204 M74 84 C84 96 92 100 100 100" />
          <path d="M60 96 L120 96 M62 112 L120 106" />
        </g>
        <g data-part="board">
          <path d="M296 24 V156 M304 24 V156 M296 24 H304 M296 156 H304" />
          <path d="M280 156 H316" strokeWidth={1.6} />
        </g>
        <path data-part="aim" d="M80 58 L296 74" stroke="var(--signature)" strokeWidth={1.4} strokeDasharray="3 5" />
      </g>
      <g data-part="forearm" transform="rotate(-10 120 101)">
        <path d="M120 96 L178 96 M120 106 L178 106" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
        <path d="M178 94 C190 92 194 102 190 108 C186 112 180 110 178 108" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g data-part="dart" transform="translate(262 73) rotate(5)" fill="var(--card)" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
        <path d="M-32 0 L-46 -8 L-52 -8 L-44 0 L-52 8 L-46 8 Z" />
        <rect x={-32} y={-2} width={12} height={4} rx={1.5} />
        <rect x={-20} y={-4} width={20} height={8} rx={3.5} />
        <path d="M0 -2 L32 0 L0 2 Z" />
      </g>
    </svg>
  );
}
