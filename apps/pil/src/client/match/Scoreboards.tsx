import { useEffect, useRef } from "react";
import { CRICKET_TARGETS } from "@/shared/cricket";
import { locale, t } from "../i18n";
import { closedTargets, formatDecimal, markSymbol } from "./format";
import { PhoneIcon } from "../components/icons";

/**
 * `ghost` is what the ghost throws at, its 3-dart average (X01) or MPR (Cricket): its card or column is dashed and says so.
 * `online`: the player follows the match on their own phone right now (a small green phone by the name).
 */
export interface Seat { name: string; guest: boolean; ghost?: number; online?: boolean }

const OnPhone = () => <span className="inline-flex shrink-0 text-success" title={t("match.live.onPhone")}><PhoneIcon /><span className="sr-only">{t("match.live.onPhone")}</span></span>;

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
            <span className="flex min-w-0 items-center gap-1"><span className="truncate">{s.name}</span>{s.online && <OnPhone />}{s.guest && <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10px] font-extrabold text-muted-foreground">{t("newMatch.guest")}</span>}</span>
            {showLegs && <span className="shrink-0">{t("match.legsShort", { count: legsWon[i] })}</span>}
          </div>
          <div className="text-[34px] leading-10 font-black tabular-nums">{remaining[i]}</div>
          <div className="text-xs opacity-80">{s.ghost !== undefined ? t("match.ghost.throws", { value: formatDecimal(s.ghost, true, locale) }) : t("match.average", { value: formatDecimal(average[i], average[i] > 0, locale) })}</div>
        </div>
      ))}
    </div>
  );
}

const markCell = (m: number, closedAll: boolean) =>
  `${closedAll ? "line-through opacity-35" : m >= 3 ? "font-black" : m > 0 ? "font-bold opacity-70" : "opacity-30"}`;

/**
 * Cricket scoreboard in little height: the player to throw in full (marks per number in one row, points, MPR),
 * the others as a row of small cards that scrolls sideways when it does not fit. Numbers everyone has closed
 * are struck through. `focus` is the player shown in full; `current` the one whose turn it is (null between legs).
 */
export function CricketScore({ seats, marks, points, mpr, legsWon, showLegs, closedByAll, focus, current }: {
  seats: Seat[]; marks: Record<number, number>[]; points: number[]; mpr: number[]; legsWon: number[]; showLegs: boolean; closedByAll: number[]; focus: number; current: number | null;
}) {
  const tone = (i: number) => `${seats[i].ghost !== undefined ? "border-dashed" : ""} ${current === i ? "border-signature bg-signature-soft text-signature-foreground" : "border-card-edge bg-card"}`;
  const nameOf = (i: number) => (
    <span className="flex min-w-0 items-center gap-1">
      <span className="truncate">{seats[i].name}</span>
      {seats[i].online && <OnPhone />}
      {seats[i].guest && <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10px] font-extrabold text-muted-foreground">{t("newMatch.guest")}</span>}
      {showLegs && <span className="shrink-0 font-bold opacity-80">{t("match.legsShort", { count: legsWon[i] })}</span>}
    </span>
  );
  const others = seats.map((_, i) => i).filter((i) => i !== focus);
  return (
    <div className="flex flex-col gap-1.5 px-3 py-1">
      <div aria-current={current === focus} className={`rounded-[14px] border px-2.5 py-1.5 tabular-nums ${tone(focus)}`}>
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 text-[15px] font-extrabold">{nameOf(focus)}</span>
          {seats[focus].ghost !== undefined && <span className="truncate text-[10px] font-bold opacity-80">{t("match.ghost.throwsMpr", { value: formatDecimal(seats[focus].ghost!, true, locale) })}</span>}
          <span className="text-[11px] opacity-80">MPR {formatDecimal(mpr[focus], mpr[focus] > 0, locale)}</span>
          <span className="text-2xl leading-7 font-black">{points[focus]}</span>
          <span className="sr-only">{t("match.points")}</span>
        </div>
        <div className="grid grid-cols-7 text-center">
          {CRICKET_TARGETS.map((target) => {
            const closed = closedByAll.includes(target);
            return (
              <div key={target} className={closed ? "opacity-35" : ""}>
                <div className={`text-xs opacity-80 ${closed ? "line-through" : ""}`}>{targetLabel(target)}</div>
                <div className="h-7 text-xl leading-7 font-black">{markSymbol(marks[focus][target])}</div>
              </div>
            );
          })}
        </div>
      </div>
      {others.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {others.map((i) => (
            <div key={i} aria-current={current === i} title={t("match.closedList", { numbers: closedTargets(marks[i]).map(targetLabel).join(", ") || "–" })} className={`min-w-[104px] flex-1 rounded-xl border px-2 py-1 tabular-nums ${tone(i)}`}>
              <div className="flex items-baseline justify-between gap-1 text-xs font-extrabold">{nameOf(i)}<span className="text-base leading-5 font-black">{points[i]}</span></div>
              <div className="grid grid-cols-7 text-center text-[10px] leading-4 tracking-tighter">
                {CRICKET_TARGETS.map((target) => (
                  <span key={target} className={markCell(marks[i][target], closedByAll.includes(target))}>{target === 25 ? "B" : target}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
