/** Weight marks sit under the feet; the front one is larger than the back one in the final pose. */
const mark = (cx: number, cy: number, s: number) => `translate(${cx} ${cy}) scale(${s}) translate(${-cx} ${-cy})`;

/**
 * The stance from the side (top) and from above (bottom), as a static final pose: weight on the front foot,
 * the body leaning a little, and the line of aim in the signature colour. Drawn in currentColor on --card.
 * Parts sit in `data-part` groups so an animation can be added later.
 */
export function StanceDrawing({ label, side, above, line, board }: { label: string; side: string; above: string; line: string; board: string }) {
  return (
    <svg viewBox="0 0 320 250" className="block w-full text-foreground" role="img" aria-label={label}>
      <g fill="none" fontFamily="inherit" fontSize={11} fontWeight={800} stroke="none">
        <text x={4} y={12} fill="var(--muted-foreground)">{side}</text>
        <text x={4} y={200} fill="var(--muted-foreground)">{above}</text>
        <text x={164} y={244} fill="var(--muted-foreground)">{line}</text>
        <text x={298} y={200} textAnchor="end" fill="var(--muted-foreground)">{board}</text>
      </g>
      <g fill="var(--card)" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <g data-part="side-board">
          <path d="M312 2 V160" strokeWidth={1.4} fill="none" />
          <rect x={304} y={2} width={8} height={40} rx={2} />
          <path d="M4 160 H312" strokeWidth={1.4} fill="none" />
          <rect x={156} y={156} width={4} height={4} rx={1} />
        </g>
        <path data-part="side-aim" d="M145 20 L304 22" stroke="var(--signature)" strokeWidth={1.6} strokeDasharray="3 5" fill="none" />
        <ellipse data-part="weight-front" cx={146} cy={161} rx={11} ry={2.5} fill="var(--signature)" stroke="none" opacity={0.55} transform={mark(146, 161, 1.15)} />
        <ellipse data-part="weight-back" cx={102} cy={161} rx={7} ry={2.5} fill="var(--signature)" stroke="none" opacity={0.18} transform={mark(102, 161, 0.55)} />
        <g data-part="legs">
          <path d="M115.0 71.3 C109.5 86.6 103.2 105.3 98.3 117.4 C93.4 129.4 89.8 134.9 85.6 143.6 C84.3 146.1 85.2 149.1 87.6 150.4 C90.1 151.7 93.1 150.8 94.4 148.4 C99.5 139.8 103.9 134.6 109.7 122.6 C115.4 110.7 122.5 92.0 129.0 76.7" />
          <path d="M84 142 C82 148 86 152 92 155 L104 160 L108 160 C109 158 108 156 105 154 L96 144 Z" />
          <path d="M120.1 75.4 C123.2 90.7 126.6 109.0 129.4 121.3 C132.1 133.6 134.2 139.9 136.6 149.2 C137.3 152.1 140.2 154.0 143.2 153.4 C146.1 152.7 148.0 149.8 147.4 146.8 C145.8 137.5 144.5 131.1 142.6 118.7 C140.7 106.3 138.1 88.0 135.9 72.6" />
          <path d="M136 146 C136 152 134 156 134 159 L135 160 L154 160 C155 160 155 157 153 155 C149 153 146 150 146 146 Z" />
        </g>
        <g data-part="body" transform="rotate(4 142 150)">
          <path d="M110 88 C108 70 110 52 118 42 C124 36 134 36 139 42 C142 52 142 72 138 88 Q124 92 110 88 Z" />
          <circle cx={136} cy={21} r={10} />
          <path d="M142.5 19.5 h2.5" strokeWidth={2.4} />
          <path d="M131 31 L131 37 M140 30 L139 37" fill="none" />
          <path d="M129.4 51.0 C142.5 51.8 161.3 57.3 168.7 53.6 C176.1 49.9 172.2 37.0 173.9 28.7 C174.3 26.6 172.9 24.5 170.7 24.1 C168.6 23.7 166.5 25.1 166.1 27.3 C165.1 33.7 169.2 44.1 163.3 46.4 C157.4 48.7 141.5 42.8 130.6 41.0" />
          <path d="M158 21 L153 17.5 L150 17.5 L153 21 L150 24.5 L153 24.5 Z" />
          <rect x={158} y={20} width={8} height={2} rx={1} />
          <rect x={166} y={19} width={12} height={4} rx={2} />
          <path d="M178 20 L190 21 L178 22 Z" />
          <path d="M165 29 C162 25 164 19 169 18 C174 17 178 20 177 25 C176 29 170 31 165 29 Z" />
        </g>
        <g data-part="above-board">
          <path d="M158 194 V246" strokeWidth={2.6} fill="none" />
          <path d="M312 198 V244" strokeWidth={1.4} fill="none" />
          <rect x={304} y={204} width={8} height={32} rx={2} />
        </g>
        <path data-part="above-aim" d="M112 216 L304 220" stroke="var(--signature)" strokeWidth={1.6} strokeDasharray="3 5" fill="none" />
        <g data-part="back-foot">
          <path d="M83.5 237.2 C80.0 243.0 88.9 248.5 92.5 242.8 C98.7 234.0 103.5 229.8 106.9 223.7 C110.4 217.2 103.5 211.9 97.9 213.1 C94.1 215.1 90.6 223.7 89.4 228.3 C87.7 232.6 84.8 235.2 83.5 237.2 Z" />
          <circle cx={99.5} cy={221.3} r={5} fill="var(--signature)" stroke="none" opacity={0.18} transform={mark(99.5, 221.3, 0.55)} />
        </g>
        <g data-part="front-foot">
          <path d="M129.8 230.8 C125.7 236.2 134.1 242.6 138.2 237.2 C146.2 227.8 151.9 223.3 156.4 216.7 C161.1 209.7 154.9 203.7 148.8 204.9 C144.5 206.9 139.4 216.2 137.4 221.3 C134.9 225.9 131.5 228.6 129.8 230.8 Z" />
          <circle cx={149.1} cy={213.8} r={5} fill="var(--signature)" stroke="none" opacity={0.55} transform={mark(149.1, 213.8, 1.15)} />
        </g>
      </g>
    </svg>
  );
}
