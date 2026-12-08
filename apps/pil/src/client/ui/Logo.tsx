/**
 * Pil's mark: the dart from the grip drawing (tips/GripDrawing.tsx), simplified for small sizes and turned to
 * point up-right: the same flights, shaft, barrel and long point, with the barrel as three grip segments.
 * Drawn in currentColor, which defaults to the signature colour. Keep in sync with PilMark in apps/portfolio
 * and public/icon.svg.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ color: "var(--signature)" }}
    >
      <g transform="translate(16 16) rotate(-40) scale(0.12) translate(-165 -112)" strokeWidth={12}>
        <path d="M78 112 L54 84 L34 84 L52 112 L34 140 L54 140 Z" />
        <path d="M78 112 H134" />
        <g fill="currentColor" strokeWidth={4}>
          <rect x={138} y={99} width={20} height={26} rx={4} />
          <rect x={166} y={99} width={20} height={26} rx={4} />
          <rect x={194} y={99} width={18} height={26} rx={4} />
        </g>
        <path d="M214 112 H296" />
      </g>
    </svg>
  );
}
