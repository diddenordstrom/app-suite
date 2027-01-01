import { type Item, ITEMS, LINES, where } from "@/shared/items";
import { bodies, type Planet } from "@/shared/ephemeris";
import { cross, dot, norm, type Vec } from "@/shared/vec";
import { hull, type Point } from "../sky/draw";
import { glowOf, PLANET_COLOR } from "../sky/palette";

const MOMENTS: Record<string, string> = {
  ISS: "M8 22h14v20H8zM42 22h14v20H42zM22 32h20M15 22v20M49 22v20M37 32a5 5 0 11-10 0 5 5 0 0110 0z",
  met: "M10 14l30 26M20 12l18 15M9 25l19 17M53 45a7 7 0 11-14 0 7 7 0 0114 0z",
  aur: "M8 46c6-10 10-26 16-30 4 10 8 12 12 2 5 8 10 16 20 12v18c-16 6-34 6-48-2z",
  nlc: "M6 24c9-8 17 8 26 0s17 8 26 0M6 35c9-8 17 8 26 0s17 8 26 0M6 46c9-8 17 8 26 0s17 8 26 0",
  ear: "M32 11a21 21 0 010 42 27 27 0 000-42zM32 11a21 21 0 000 42",
  sol: "M32 14a18 18 0 1018 18 15 15 0 01-18-18zM32 4v4M32 56v4M4 32h4M12 12l3 3M12 52l3-3M52 52l-3-3",
  ecl: "M53 32a21 21 0 11-42 0 21 21 0 0142 0zM20 15a21 21 0 000 34 30 30 0 000-34z",
};
const ANY = bodies(0);

function Lines({ x, fill }: { x: Item; fill: string }) {
  const m = where(x, ANY)!, E = norm([-m[1], m[0], 0]), N = cross(m, E), flat = LINES[x.id]!.map((l) => l.map((v: Vec): Point => [-dot(v, E), -dot(v, N)])), all = flat.flat();
  const [x0, x1, y0, y1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const k = 44 / Math.max(x1 - x0, y1 - y0), at = (p: Point) => `${(32 + (p[0] - (x0 + x1) / 2) * k).toFixed(1)},${(32 + (p[1] - (y0 + y1) / 2) * k).toFixed(1)}`;
  return (
    <>
      {fill !== "none" && <polygon points={hull(all).map(at).join(" ")} fill={fill} stroke={fill} strokeWidth={12} strokeLinejoin="round" opacity={0.55} />}
      {flat.map((l, i) => <polyline key={i} points={l.map(at).join(" ")} />)}
      {[...new Set(all.map(at))].map((p) => <circle key={p} cx={p.split(",")[0]} cy={p.split(",")[1]} r={2} fill="currentColor" stroke="none" />)}
    </>
  );
}
/** A small drawing of a thing: an outline until it is found, then in its colour. */
export function Picture({ x, lit, className }: { x: Item; lit: boolean; className?: string }) {
  const fill = lit ? `var(--${glowOf(ITEMS.indexOf(x))})` : "none";
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {x.kind === "constellation" ? <Lines x={x} fill={fill} />
        : x.kind === "planet" ? <><circle cx={32} cy={32} r={x.id === "Jupiter" ? 20 : x.id === "Merkurius" ? 10 : 15} fill={lit ? `var(--${PLANET_COLOR[x.id as Planet]})` : "none"} />{x.id === "Saturnus" && <ellipse cx={32} cy={32} rx={28} ry={8} transform="rotate(-18 32 32)" />}{x.id === "Jupiter" && <path d="M13 27h38M13 36h38" stroke={lit ? "var(--background)" : undefined} />}</>
          : x.kind === "star" ? <path d="M32 7l5 20 20 5-20 5-5 20-5-20-20-5 20-5z" fill={fill} />
            : x.kind === "galaxy" ? <g transform="rotate(-28 32 32)"><ellipse cx={32} cy={32} rx={27} ry={11} fill={fill} /><ellipse cx={32} cy={32} rx={15} ry={5.5} /><circle cx={32} cy={32} r={2.5} fill="currentColor" /></g>
              : x.kind === "fuzzy" ? <><circle cx={32} cy={32} r={22} fill={fill} strokeDasharray="2 5" />{[[24, 28], [33, 22], [41, 30], [36, 38], [26, 40], [31, 31]].map(([a, b]) => <circle key={a} cx={a} cy={b} r={2.4} fill="currentColor" stroke="none" />)}</>
                : <path d={MOMENTS[x.id]} fill={x.id === "met" || x.id === "nlc" ? "none" : fill} />}
    </svg>
  );
}
