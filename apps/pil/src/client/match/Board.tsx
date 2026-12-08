import { useRef, useState } from "react";
import {
  BANDS, DOUBLE_RING, INNER_BULL, NUMBERS_RING, OUTER_BULL, SEGMENT_ANGLE, SEGMENT_ORDER, hitTest, polar,
} from "@/shared/board";
import { CRICKET_TARGETS } from "@/shared/cricket";
import { dartLabel, dartScore, type Dart } from "@/shared/dart";
import { t } from "../i18n";

/** SVG units per board radius: the viewBox is a little wider than the board for the numbers ring. */
const U = 100;
const VIEW = 120;

const pt = (r: number, deg: number) => { const p = polar(r * U, deg); return `${p.x.toFixed(2)},${p.y.toFixed(2)}`; };
const sector = (r0: number, r1: number, a0: number, a1: number) =>
  `M${pt(r1, a0)} A${r1 * U} ${r1 * U} 0 0 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0 * U} ${r0 * U} 0 0 0 ${pt(r0, a0)} Z`;

const SEGMENTS = SEGMENT_ORDER.flatMap((n, i) =>
  BANDS.map(([r0, r1, mult]) => ({
    n, mult, d: sector(r0, r1, i * SEGMENT_ANGLE - SEGMENT_ANGLE / 2, i * SEGMENT_ANGLE + SEGMENT_ANGLE / 2),
    fill: mult > 1 ? (i % 2 ? "var(--board-green)" : "var(--board-red)") : i % 2 ? "var(--board-light)" : "var(--board-dark)",
  })),
);

const counts = (segment: number, cricket: boolean) => !cricket || (CRICKET_TARGETS as readonly number[]).includes(segment);

/** The highlight shape for a hit: a circle for the bulls, the ring segment otherwise. */
function highlight(d: Dart) {
  if (d.segment === 25) return <circle r={(d.multiplier === 2 ? INNER_BULL : OUTER_BULL) * U} />;
  if (d.segment === 0) return null;
  const i = SEGMENT_ORDER.indexOf(d.segment as (typeof SEGMENT_ORDER)[number]);
  const [r0, r1] = BANDS.find((b) => b[2] === d.multiplier)!;
  return <path d={sector(r0, r1, i * SEGMENT_ANGLE - SEGMENT_ANGLE / 2, i * SEGMENT_ANGLE + SEGMENT_ANGLE / 2)} />;
}

/** Training: the target to aim at. `multiplier` left out means any ring of the number; `dim` fades everything else. */
export interface BoardHighlight { segment: number; multiplier?: 1 | 2 | 3; dim?: boolean }

const isLit = (h: BoardHighlight | null | undefined, segment: number, multiplier: number) =>
  !h?.dim || (h.segment === segment && (h.multiplier === undefined || h.multiplier === multiplier));

/** The gold outline around the target. */
function outline(h: BoardHighlight) {
  if (h.segment === 25) return <circle r={(h.multiplier === 2 ? INNER_BULL : OUTER_BULL) * U} />;
  const i = SEGMENT_ORDER.indexOf(h.segment as (typeof SEGMENT_ORDER)[number]);
  const [r0, r1] = h.multiplier ? BANDS.find((b) => b[2] === h.multiplier)! : [OUTER_BULL, DOUBLE_RING];
  return <path d={sector(r0, r1, i * SEGMENT_ANGLE - SEGMENT_ANGLE / 2, i * SEGMENT_ANGLE + SEGMENT_ANGLE / 2)} />;
}

function pressLabel(d: Dart, cricket: boolean): string {
  if (d.multiplier === 0) return t("match.miss");
  if (!cricket) return `${dartLabel(d)} · ${dartScore(d)}`;
  return counts(d.segment, true) ? `${dartLabel(d)} · ${t("match.marksShort", { count: d.multiplier })}` : dartLabel(d);
}

/**
 * Board input: press shows the segment under the finger and a label above the board, drag to correct,
 * release records the dart. The drawing is built from the same constants as hitTest.
 */
export function Board({ cricket, disabled, turnDarts, onDart, highlight: target }: { cricket: boolean; disabled?: boolean; turnDarts: Dart[]; onDart: (d: Dart) => void; highlight?: BoardHighlight | null }) {
  const [press, setPress] = useState<Dart | null>(null);
  const ref = useRef<SVGSVGElement>(null);

  const hitAt = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return hitTest(((e.clientX - r.left) / r.width * 2 * VIEW - VIEW) / U, ((e.clientY - r.top) / r.height * 2 * VIEW - VIEW) / U);
  };
  const down = (e: React.PointerEvent) => {
    if (disabled || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setPress(hitAt(e));
  };
  const move = (e: React.PointerEvent) => { if (press) setPress(hitAt(e)); };
  const up = (e: React.PointerEvent) => {
    if (!press) return;
    setPress(null);
    onDart(hitAt(e));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 px-3 py-1">
      <div className="flex h-[34px] shrink-0 items-center justify-center" aria-live="off">
        {press
          ? <span className="rounded-full bg-signature-soft px-3.5 text-[22px] leading-[34px] font-black text-signature-foreground">{pressLabel(press, cricket)}</span>
          : <span className="text-[13px] text-muted-foreground">{t("match.boardHint")}</span>}
      </div>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">
        <svg
          ref={ref} viewBox={`${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}`} role="img" aria-label={t("match.boardLabel")}
          style={{ width: "min(100cqw, 100cqh)", height: "min(100cqw, 100cqh)", touchAction: "none" }}
          className="block shrink-0 select-none"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setPress(null)}
        >
          <circle r={VIEW - 1} fill="var(--board-rim)" stroke="var(--border)" strokeWidth={1} />
          {SEGMENTS.map((s, k) => (
            <path key={k} d={s.d} fill={s.fill} stroke="var(--board-wire)" strokeWidth={0.5} opacity={(counts(s.n, cricket) ? 1 : 0.3) * (isLit(target, s.n, s.mult) ? 1 : 0.28)} />
          ))}
          <circle r={OUTER_BULL * U} fill="var(--board-green)" stroke="var(--board-wire)" strokeWidth={0.5} opacity={isLit(target, 25, 1) ? 1 : 0.28} />
          <circle r={INNER_BULL * U} fill="var(--board-red)" stroke="var(--board-wire)" strokeWidth={0.5} opacity={isLit(target, 25, 2) ? 1 : 0.28} />
          {SEGMENT_ORDER.map((n, i) => {
            const p = polar(NUMBERS_RING * U, i * SEGMENT_ANGLE);
            return (
              <text key={n} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontWeight={800} fill={target?.dim && target.segment === n ? "var(--board-highlight)" : "var(--board-number)"} fontSize={target?.dim && target.segment === n ? 15 : 11} opacity={(counts(n, cricket) ? 1 : 0.4) * (!target?.dim || target.segment === n ? 1 : 0.5)}>{n}</text>
            );
          })}
          {target && <g fill="none" stroke="var(--board-highlight)" strokeWidth={2.5} strokeLinejoin="round" pointerEvents="none">{outline(target)}</g>}
          {press && press.multiplier > 0 && (
            <g fill="var(--board-highlight)" fillOpacity={0.85} stroke="#fff" strokeWidth={1.5}>{highlight(press)}</g>
          )}
          {turnDarts.map((d, i) => d.x === undefined || d.y === undefined ? null : (
            <g key={i}>
              <circle cx={d.x * U} cy={d.y * U} r={5} fill="var(--board-mark)" stroke="var(--board-rim)" strokeWidth={1.6} />
              <text x={d.x * U} y={d.y * U} textAnchor="middle" dominantBaseline="central" fontSize={6.5} fontWeight={900} fill="var(--board-rim)">{i + 1}</text>
            </g>
          ))}
          {press && <circle cx={press.x! * U} cy={press.y! * U} r={3} fill="none" stroke="#fff" strokeWidth={1.2} />}
        </svg>
      </div>
    </div>
  );
}

