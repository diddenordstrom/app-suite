import { useState } from "react";
import { api, useAction, useFreshApi } from "./http";
import { t, tn, WEEKDAY_SHORT } from "./i18n";
import { useFmt } from "./prefs";
import { workoutName } from "./bits";
import { TypeIcon, workoutIconKey } from "./typeicon";
import { afterText, planAmount, useRepsLine } from "./plansport";
import { SportIcon, sportName } from "./sport";
import { slotName } from "./slot";
import { signedInt } from "./suggestweek";
import { BusyButton, Button, Dialog, ErrorText, Spinner, cn } from "./ui";
import { addDays, weekNumber, weekday, type ISODate } from "@/shared/dates";
import { REPEAT_PICKS, type RepeatItem, type RepeatOption, type RepeatPick, type RepeatWeek, type RepeatWeekRes } from "@/shared/repeatweek";
import { workoutDiscipline } from "@/shared/sports";
import type { SportWeekRow } from "@/shared/sportweek";
import type { WeekTarget } from "@/shared/compliance";
import type { Workout } from "@/shared/types";

/*
 * "Kopiera veckan" (docs/decisions/fartlek-repeat-week.md): the week before again, as it was, as a build week or as a lighter
 * week. Shown before → after, written only on "Lägg in veckan", and edited afterwards in the plan like any other week.
 */

/** What the copy wrote and what it replaced, for undo. */
export interface Repeated { weekStart: ISODate; ids: number[]; removed: Workout[]; targetBefore: WeekTarget | null }

export function RepeatWeekDialog({ weekStart, onClose, onApplied }: { weekStart: ISODate; onClose: () => void; onApplied: (r: Repeated) => void }) {
  const { data, error, loading } = useFreshApi<RepeatWeekRes>(`/plan/repeat-week?weekStart=${weekStart}`);
  const ready = data && !loading;
  return (
    <Dialog open onClose={onClose} title={t("repeat.title", { week: weekNumber(weekStart) })} className="sm:max-w-5xl">
      <ErrorText>{error}</ErrorText>
      {!ready && !error && <Spinner className="text-muted-foreground" />}
      {ready && !data.ok && <p className="text-sm text-muted-foreground">{t(`repeat.none.${data.reason}`, { week: weekNumber(addDays(weekStart, -7)) })}</p>}
      {ready && data.ok && <Choose data={data} onClose={onClose} onApplied={onApplied} />}
    </Dialog>
  );
}

const rowOf = (o: RepeatOption["after"], sport: SportWeekRow["sport"]) => o.rows.find((r) => r.sport === sport);
const pct = (from: number, to: number) => (from ? `${signedInt((to / from - 1) * 100)} %` : "");

function Choose({ data, onClose, onApplied }: { data: RepeatWeek; onClose: () => void; onApplied: (r: Repeated) => void }) {
  const fmt = useFmt();
  const [pick, setPick] = useState<RepeatPick>("same");
  const o = data.options[pick], last = weekNumber(addDays(data.weekStart, -7));
  const save = useAction(async () => {
    const r = await api<Omit<Repeated, "weekStart">>("/plan/repeat-week", { body: { weekStart: data.weekStart, pick, stamp: o.stamp, replace: data.replaces.map((w) => w.id) } });
    onApplied({ ...r, weekStart: data.weekStart });
  });

  // A run week is said in km, unless its runs only have a time; a week with more sports only adds up in time.
  const inTime = data.mixed || REPEAT_PICKS.some((p) => !rowOf(data.options[p].after, "run")?.weekM);
  const size = (w: RepeatOption["after"]) => (inTime ? w.weekS : rowOf(w, "run")!.weekM);
  const text = (w: RepeatOption["after"]) => (inTime ? fmt.hours(w.weekS) : fmt.dist(rowOf(w, "run")!.weekM / 1000));
  return (
    <div className="space-y-4">
      <div role="group" aria-label={t("repeat.choose")} className="grid gap-2 sm:grid-cols-3">
        {REPEAT_PICKS.map((p) => {
          const x = data.options[p], on = p === pick, source = weekNumber(x.source);
          return (
            <button key={p} type="button" aria-pressed={on} onClick={() => setPick(p)}
              className={cn("press flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius-inset)] border-2 px-4 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring sm:flex-col sm:items-start sm:gap-1 sm:py-3",
                on ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent/50")}>
              <span className="text-sm font-semibold">{t(`repeat.pick.${p}`)}</span>
              <span className="flex flex-wrap items-baseline justify-end gap-x-2">
                <span className="text-lg font-bold tabular-nums sm:text-2xl">{text(x.after)}</span>
                <span className="text-xs text-muted-foreground">{p === "same" ? t("repeat.as", { week: source }) : t("repeat.against", { pct: pct(size(x.before), size(x.after)), week: source })}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-1" aria-live="polite">
        <p className="font-display text-lg italic">{t(`repeat.why.${pick}`)}</p>
        <p className="text-sm text-muted-foreground">
          {pick !== "same" && data.passed ? t(`repeat.from.${data.passed}`, { week: weekNumber(o.source), last }) : t("repeat.from.week", { week: weekNumber(o.source) })}
        </p>
      </div>

      <div className="hidden gap-2 md:grid md:grid-cols-7">
        {Array.from({ length: 7 }, (_, i) => addDays(data.weekStart, i)).map((d) => <Day key={d} date={d} items={o.items.filter((w) => w.date === d)} all={o.items} pick={pick} />)}
      </div>
      <Sums o={o} pick={pick} longCapKm={data.mixed ? null : data.longCapKm} />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="min-w-0 basis-full text-xs sm:flex-1 sm:basis-60 text-muted-foreground">
          {data.replaces.length > 0 && <>{tn("next.replaces", data.replaces.length)} </>}{t("repeat.free")}
        </p>
        <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
        <BusyButton busy={save.busy} onClick={() => save.run()}>{t("repeat.apply")}</BusyButton>
      </div>
      <ErrorText>{save.error}</ErrorText>
    </div>
  );
}

function Day({ date, items, all, pick }: { date: ISODate; items: RepeatItem[]; all: RepeatItem[]; pick: RepeatPick }) {
  const fmt = useFmt(), repsLine = useRepsLine();
  return (
    <div className={cn("min-h-28 min-w-0 space-y-3 rounded-[var(--radius-inset)] p-2.5", items.length ? "bg-card shadow-sm" : "bg-muted")}>
      <div className="text-xs text-muted-foreground">{WEEKDAY_SHORT[weekday(date)]} {Number(date.slice(8))}</div>
      {items.map((w) => {
        const now = planAmount(w, fmt), was = planAmount({ ...w, ...w.from }, fmt), first = w.brickOf != null ? all.find((x) => x.id === w.brickOf) : null;
        const reps = repsLine(w);
        return (
          <div key={w.id} className="text-xs leading-[1.125rem]">
            <div className="flex items-start gap-1.5 font-medium"><TypeIcon icon={workoutIconKey(w)} className="mt-0.5 size-3.5 shrink-0" /><span className="min-w-0">{workoutName(w)}</span></div>
            {now && <div className="text-base font-bold tabular-nums">{now}</div>}
            {pick !== "same" && now && (now === was ? <div className="text-muted-foreground">{t("repeat.unchanged")}</div> : <div className="font-semibold text-accent-foreground">{t("repeat.was", { amount: was })}</div>)}
            {reps && <div className="text-muted-foreground">{reps}</div>}
            {first ? <div className="text-muted-foreground">{afterText(first)}</div> : w.slot && <div className="text-muted-foreground">{slotName(w.slot)}</div>}
          </div>
        );
      })}
    </div>
  );
}

/** What the week adds up to per sport, before → after; a run week also says its longest run. */
function Sums({ o, pick, longCapKm }: { o: RepeatOption; pick: RepeatPick; longCapKm: number | null }) {
  const fmt = useFmt();
  const line = (sport: SportWeekRow["sport"]) => {
    const a = rowOf(o.before, sport), b = rowOf(o.after, sport);
    if (!a || !b) return null;
    // A ride is said in time, a swim in metres and a run in km, as in the planner.
    const metres = sport !== "bike" && b.weekM > 0, text = (r: SportWeekRow) => (!metres ? fmt.hours(r.weekS) : sport === "swim" ? fmt.metres(r.weekM) : fmt.dist(r.weekM / 1000));
    return { key: sport, icon: <SportIcon sport={sport} className="size-4 shrink-0" />, name: sportName(sport), was: text(a), now: text(b), note: metres ? pct(a.weekM, b.weekM) : pct(a.weekS, b.weekS) };
  };
  const long = (of: (w: RepeatItem) => number | null) => Math.max(0, ...o.items.filter((w) => workoutDiscipline(w) === "run").map((w) => of(w) ?? 0));
  const longNow = long((w) => w.distanceKm);
  const lines = [...(["swim", "bike", "run"] as const).map(line).filter((x) => x != null),
    ...(longCapKm != null && longNow > 0 ? [{ key: "long", icon: <TypeIcon icon="long" className="size-4 shrink-0" />, name: t("repeat.longest"), was: fmt.dist(long((w) => w.from.distanceKm)), now: fmt.dist(longNow), note: pick === "build" ? t("repeat.cap", { dist: fmt.dist(longCapKm) }) : "" }] : [])];
  return (
    <ul className="space-y-2 text-sm md:flex md:flex-wrap md:gap-x-8 md:space-y-0">
      {lines.map((l) => (
        <li key={l.key} className="flex flex-wrap items-center gap-x-2">
          {l.icon}<span className="flex-1 text-muted-foreground md:flex-none">{l.name}</span>
          <span className="tabular-nums">{pick !== "same" && l.was !== l.now && <span className="text-muted-foreground">{l.was} → </span>}<b className="font-semibold">{l.now}</b></span>
          {pick !== "same" && l.note && <span className="text-xs text-muted-foreground">{l.note}</span>}
        </li>
      ))}
    </ul>
  );
}
