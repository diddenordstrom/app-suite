/**
 * Pil's mark: the dart from the grip drawing (tips/GripDrawing.tsx), turned to run corner to corner with the
 * point up-right. Drawn in currentColor, which defaults to the signature colour.
 * - From 32 px: the drawing's outline, a kite flight, thin shaft, one barrel capsule with three grip rings
 *   and a tapering point.
 * - Below 32 px: bolder strokes and a filled barrel with two gaps, so it still reads at 24 px.
 * The switch is a container query on the wrapper, so it follows whatever size `className` gives it.
 * Keep in sync with PilMark in apps/portfolio and public/icon.svg (both use the outlined dart).
 */
const SVG = { viewBox: "0 0 32 32", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, className: "size-full" } as const;
const TURN = "translate(16.5 15) rotate(-45) scale(0.14) translate(-165 -112)";

export function DartOutline() {
  return (
    <svg {...SVG}>
      <g transform={TURN} strokeWidth={8}>
        <path d="M78 112 L54 86 L34 86 L52 112 L34 138 L54 138 Z" />
        <path d="M78 112 H136" strokeWidth={6} />
        <rect x={136} y={102} width={78} height={20} rx={9} />
        <path d="M158 102v20M176 102v20M194 102v20" strokeWidth={5} />
        <path d="M214 107 L294 112 L214 117 Z" fill="currentColor" strokeWidth={4} />
      </g>
    </svg>
  );
}

export function DartBold() {
  return (
    <svg {...SVG}>
      <g transform={TURN} strokeWidth={11}>
        <path d="M80 112 L54 82 L34 82 L52 112 L34 142 L54 142 Z" />
        <path d="M80 112 H136" />
        <g fill="currentColor" strokeWidth={0}>
          <rect x={134} y={98} width={26} height={28} rx={6} />
          <rect x={166} y={98} width={20} height={28} rx={5} />
          <rect x={192} y={98} width={24} height={28} rx={8} />
        </g>
        <path d="M216 112 H296" strokeWidth={9} />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={`@container inline-block ${className ?? ""}`} style={{ color: "var(--signature)" }} aria-hidden="true">
      <span className="block size-full @max-[31px]:hidden"><DartOutline /></span>
      <span className="hidden size-full @max-[31px]:block"><DartBold /></span>
    </span>
  );
}
