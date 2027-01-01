import type { Palette } from "@/shared/palettes";
import { cn } from "../ui";

/** A palette as it looks when it has been splattered: the four paints, the lighter ones under. */
export function Dabs({ palette, className }: { palette: Palette; className?: string }) {
  const [a, b, c, d] = palette.paints;
  return (
    <svg viewBox="0 0 72 52" aria-hidden="true" className={cn("overflow-visible", className)}>
      <g style={{ isolation: "isolate" }}>
        <path fill={a} d="M8 20C6 9 19 3 32 4c14-2 29 1 33 13 5 10-1 22-13 26-12 5-29 6-38-1C6 37 9 29 8 20z" />
        <g style={{ mixBlendMode: "multiply" }}>
          <path fill={b} d="M33 9c9-5 23-2 26 8 4 9 0 19-9 21-8 3-19 0-21-8-3-7-3-17 4-21z" />
          <path fill={c} d="M13 26c2-8 12-10 19-6 6 4 5 14 0 19-5 6-15 6-18 0-3-4-2-8-1-13z" />
        </g>
        <path fill={d} d="M31 13c4-4 12-3 13 2 2 5-1 10-6 11-5 0-9-1-9-5 0-3 0-6 2-8z" />
        <circle cx="50" cy="8" r="1.4" fill={d} /><circle cx="10" cy="44" r="1.7" fill={c} /><circle cx="63" cy="41" r="1.1" fill={b} />
      </g>
    </svg>
  );
}
