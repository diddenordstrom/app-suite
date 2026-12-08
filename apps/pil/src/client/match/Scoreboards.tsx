import { useEffect, useRef } from "react";
import { CRICKET_TARGETS } from "@/shared/cricket";
import { locale, t } from "../i18n";
import { formatDecimal, markSymbol } from "./format";

/** `ghost` is what the ghost throws at, its 3-dart average (X01) or MPR (Cricket): its card or column is dashed and says so. */
export interface Seat { name: string; guest: boolean; ghost?: number }

const targetLabel = (n: number) => (n === 25 ? t("match.bull") : String(n));

/** One card per player; with three or more the row scrolls so the current card is centred. */
export function X01Cards({ seats, remaining, average, legsWon, showLegs, current }: {
  seats: Seat[]; remaining: number[]; average: number[]; legsWon: number[]; showLegs: boolean; current: number | null;
}) {
  const row = useRef<HTMLDivElement>(null);
  const many = seats.length >= 3;
  useEffect(() => {
    if (!many || current === null) return;
    row.current?.children[current]?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [many, current]);

  return (
    <div ref={row} className="flex gap-2 overflow-x-auto px-3 py-1 [scrollbar-width:none]" style={many ? { paddingInline: "calc(50% - 58px)" } : undefined}>
      {seats.map((s, i) => (
        <div key={i} aria-current={current === i} className={`rounded-[14px] border ${s.ghost !== undefined ? "border-dashed" : ""} px-2.5 py-2 ${many ? "w-[116px] shrink-0" : "min-w-[100px] flex-1"} ${current === i ? "border-signature bg-signature-soft text-signature-foreground" : "border-card-edge bg-card"}`}>
          <div className="flex items-center justify-between gap-1 text-[13px] font-extrabold">
            <span className="flex min-w-0 items-center gap-1"><span className="truncate">{s.name}</span>{s.guest && <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10px] font-extrabold text-muted-foreground">{t("newMatch.guest")}</span>}</span>
            {showLegs && <span className="shrink-0">{t("match.legsShort", { count: legsWon[i] })}</span>}
          </div>
          <div className="text-[34px] leading-10 font-black tabular-nums">{remaining[i]}</div>
          <div className="text-xs opacity-80">{s.ghost !== undefined ? t("match.ghost.throws", { value: formatDecimal(s.ghost, true, locale) }) : t("match.average", { value: formatDecimal(average[i], average[i] > 0, locale) })}</div>
        </div>
      ))}
    </div>
  );
}

/** Marks per target and player, points and MPR; targets everyone has closed are struck through. */
export function CricketTable({ seats, marks, points, mpr, legsWon, showLegs, closedByAll, current }: {
  seats: Seat[]; marks: Record<number, number>[]; points: number[]; mpr: number[]; legsWon: number[]; showLegs: boolean; closedByAll: number[]; current: number | null;
}) {
  const col = (i: number) => `${current === i ? "bg-signature-soft text-signature-foreground" : ""} ${seats[i].ghost !== undefined ? "border-x border-dashed border-card-edge" : ""}`;
  return (
    <div className="px-3 py-1">
      <div className="grid overflow-hidden rounded-[14px] border border-card-edge bg-card text-center tabular-nums" style={{ gridTemplateColumns: `44px repeat(${seats.length}, minmax(0, 1fr))` }}>
        <div />
        {seats.map((s, i) => (
          <div key={i} aria-current={current === i} className={`truncate px-1 pt-1.5 text-[13px] font-extrabold ${col(i)}`}>{s.name}{showLegs && <span className="ml-1 font-bold opacity-80">{t("match.legsShort", { count: legsWon[i] })}</span>}{s.ghost !== undefined && <div className="truncate text-[10px] leading-3 font-bold opacity-80">{t("match.ghost.throwsMpr", { value: formatDecimal(s.ghost, true, locale) })}</div>}</div>
        ))}
        <div className="self-center px-1 pb-1.5 text-left text-[11px] text-muted-foreground">{t("match.points")}</div>
        {points.map((p, i) => <div key={i} className={`px-0.5 pb-0.5 text-xl font-black ${col(i)}`}>{p}</div>)}
        <div className="self-center border-b border-border px-1 pb-1.5 text-left text-[11px] text-muted-foreground">MPR</div>
        {mpr.map((m, i) => <div key={i} className={`border-b border-border px-0.5 pb-1.5 text-[11px] text-muted-foreground ${col(i)}`}>{formatDecimal(m, m > 0, locale)}</div>)}
        {CRICKET_TARGETS.map((target) => {
          const closed = closedByAll.includes(target);
          return [
            <div key={`l${target}`} className={`py-1 text-[13px] text-muted-foreground ${closed ? "line-through" : ""}`}>{targetLabel(target)}</div>,
            ...marks.map((m, i) => <div key={`${target}-${i}`} className={`py-1 text-base leading-[18px] font-black ${col(i)} ${closed ? "opacity-35" : ""}`}>{markSymbol(m[target])}</div>),
          ];
        })}
      </div>
    </div>
  );
}
