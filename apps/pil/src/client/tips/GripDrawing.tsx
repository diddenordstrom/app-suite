export type Fingers = 2 | 3 | 4;

interface GripData {
  /** Contact points in the signature colour. */
  dots: [number, number][];
  fist: [fill: string, line: string, crease: string];
}

const GRIPS: Record<Fingers, GripData> = {
  2: {
    dots: [[190, 119], [200, 105]],
    fist: [
      "M150 150 L178 146 C188.0 152.0 186.0 170.0 170.0 174.0 C176.0 184.0 166.0 192.0 152.0 192.0 C152.0 202.0 140.0 206.0 126.0 204.0 C108 204 92 210 80 218 L60 218 L100 170 Z",
      "M150 150 L178 146 C188.0 152.0 186.0 170.0 170.0 174.0 C176.0 184.0 166.0 192.0 152.0 192.0 C152.0 202.0 140.0 206.0 126.0 204.0 C108 204 92 210 80 218",
      "M170 174 Q161 173 155 168 M152 192 Q144 191 138 186",
    ],
  },
  3: {
    dots: [[190, 119], [200, 105], [222, 109]],
    fist: [
      "M150 150 L178 146 C188.0 152.0 186.0 170.0 170.0 174.0 C176.0 184.0 166.0 192.0 152.0 192.0 C108 204 92 210 80 218 L60 218 L100 170 Z",
      "M150 150 L178 146 C188.0 152.0 186.0 170.0 170.0 174.0 C176.0 184.0 166.0 192.0 152.0 192.0 C108 204 92 210 80 218",
      "M170 174 Q161 173 155 168",
    ],
  },
  4: {
    dots: [[190, 119], [200, 105], [222, 109], [240, 111]],
    fist: [
      "M150 150 L178 146 C188.0 152.0 186.0 170.0 170.0 174.0 C108 204 92 210 80 218 L60 218 L100 170 Z",
      "M150 150 L178 146 C188.0 152.0 186.0 170.0 170.0 174.0 C108 204 92 210 80 218",
      "M0 0",
    ],
  },
};

/**
 * The dart in a two, three or four finger grip, from the side, as a static final pose: the thumb under the
 * centre of gravity (the crosshair), index finger on top, and the contact points in the signature colour.
 * Drawn in currentColor on --card. Each part sits in its own `data-part` group so an animation can be added
 * later without redrawing anything.
 */
export function GripDrawing({ fingers, label }: { fingers: Fingers; label: string }) {
  const g = GRIPS[fingers];
  return (
    <svg viewBox="0 0 320 210" className="block w-full text-foreground" role="img" aria-label={label}>
      <g fill="var(--card)" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" transform="rotate(-6 190 112)">
        <g data-part="hand">
          {fingers === 4 && (
            <g data-part="ring">
              <path d="M97.3 128.5 C119.4 114.0 144.1 90.6 163.6 85.2 C183.2 79.8 202.6 91.9 214.6 96.0 C226.6 100.0 228.5 105.1 235.5 109.6 C239.1 112.1 244.1 111.1 246.6 107.5 C249.1 103.9 248.1 98.9 244.5 96.4 C236.8 90.9 235.4 85.0 221.4 80.0 C207.4 75.1 182.8 61.6 160.4 66.8 C137.9 72.1 111.2 96.6 86.7 111.5" />
              <path d="M214.6 96.0 Q218.3 93.8 217.3 89.6M237.0 91.8 Q236.7 99.3 244.3 104.5" fill="none" strokeWidth={1.4} />
            </g>
          )}
          {fingers !== 2 && (
            <g data-part="middle">
              <path d="M98.5 120.3 C118.3 104.1 141.3 78.1 158.0 71.6 C174.8 65.2 189.3 76.0 198.8 81.5 C208.3 87.1 209.6 97.1 215.0 104.8 C217.7 108.7 223.0 109.6 226.8 107.0 C230.7 104.3 231.6 99.0 229.0 95.2 C222.4 85.6 221.7 73.6 209.2 66.5 C196.7 59.3 174.6 46.2 154.0 52.4 C133.3 58.6 108.3 86.6 85.5 103.7" />
              <path d="M198.8 81.5 Q202.9 79.9 203.0 75.5M223.3 87.7 Q220.1 95.1 225.7 103.1" fill="none" strokeWidth={1.4} />
            </g>
          )}
          <path d="M96.2 86.2 C80 92 50 120 22 160 L-10 210 L80 216 L87.2 223.2 L116.0 158.8 C132 138 130 116 118.0 97.0 L111.8 101.8 L114 84 Z" stroke="none" />
          <path d="M96.2 86.2 C80 92 50 120 22 160 L-4 200" fill="none" />
          <path d="M118.0 97.0 C130 116 132 138 116.0 158.8" fill="none" />
          <path d={g.fist[0]} stroke="none" />
          <path d={g.fist[1]} fill="none" />
          <path d={g.fist[2]} fill="none" strokeWidth={1.4} />
        </g>
        <g data-part="dart">
          <path d="M78 112 L56 90 L36 90 L54 112 L36 134 L56 134 Z" />
          <rect x={76} y={109} width={62} height={6} rx={2.5} />
          <rect x={136} y={105} width={78} height={14} rx={6} />
          <path d="M152 105.5v13M160 105.5v13M168 105.5v13M176 105.5v13M196 105.5v13M204 105.5v13" strokeWidth={1.2} />
          <path d="M214 109.6 L294 112 L214 114.4 Z" />
        </g>
        <g data-part="thumb-index">
          <g data-part="index">
            <path d="M111.8 101.8 C124.0 88.5 137.3 67.1 148.5 62.0 C159.6 56.9 171.4 65.0 178.7 71.3 C185.9 77.6 187.5 90.3 191.9 99.8 C194.0 104.3 199.3 106.3 203.8 104.1 C208.3 102.0 210.3 96.7 208.1 92.2 C202.5 80.4 202.1 65.1 191.3 56.7 C180.6 48.3 159.4 37.1 143.5 42.0 C127.7 46.9 112.0 71.5 96.2 86.2" />
            <path d="M148.5 62.0 Q149.9 57.4 146.5 54.0M178.7 71.3 Q183.1 70.0 183.7 65.5M143.5 42.0 Q146.7 44.4 145.0 48.0M203.5 83.4 Q198.9 90.5 203.3 99.9" fill="none" strokeWidth={1.4} />
          </g>
          <g data-part="thumb">
            <path d="M87.2 223.2 C102.1 207.9 118.9 189.2 132.0 177.2 C145.0 165.1 155.2 157.3 165.6 150.9 C175.9 144.5 184.5 142.8 193.9 138.7 C199.3 136.6 201.9 130.5 199.7 125.1 C197.6 119.7 191.5 117.1 186.1 119.3 C175.5 123.2 166.1 124.5 154.4 131.1 C142.8 137.7 130.3 146.5 116.0 158.8 C101.8 171.1 84.5 189.5 68.8 204.8" />
            <path d="M154.4 131.1 Q158.6 133.4 158.3 138.0M183.0 142.6 Q184.7 132.8 195.9 128.3" fill="none" strokeWidth={1.4} />
          </g>
        </g>
        <g data-part="centre-of-gravity">
          <circle cx={190} cy={112} r={4.5} fill="none" stroke="var(--signature)" strokeWidth={2} />
          <path d="M190 105v14M183 112h14" stroke="var(--signature)" strokeWidth={1.4} />
        </g>
        <g data-part="contacts" fill="var(--signature)" stroke="none">
          {g.dots.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={4} />)}
        </g>
      </g>
    </svg>
  );
}
