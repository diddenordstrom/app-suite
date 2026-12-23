import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { activityTypeName, fmtDay, sportSession, workoutName, workoutWhy } from "./bits";
import { locale, t } from "./i18n";
import { MarkIcon, markOf, SoFarBar } from "./progress";
import { useFmt } from "./prefs";
import { slotName } from "./slot";
import { SportIcon, sportColor, sportName, sportSoft } from "./sport";
import { ActivityLink } from "./transitions";
import { TypeIcon, workoutIconKey } from "./typeicon";
import { sessionTitle, sportWord, useRepsLine } from "./plansport";
import { Badge, InfoTip, Ring, Stat } from "./ui";
import { WorkoutRead } from "./workoutview";
import type { HomeData } from "./types";
import { weekNumber } from "@/shared/dates";
import { fmtHours, fmtPlanMin } from "@/shared/format";
import type { SportWeek, SportWeekRow } from "@/shared/sportweek";
import { dayHead, type DayHead, type DayPart, type DayRow, type HomeTri, type MixedDay, type MixedMonth, type WeekDay } from "@/shared/triday";
import { disciplineOf, isKeySession, workoutDiscipline } from "@/shared/sports";
import type { Discipline, Workout } from "@/shared/types";

/*
 * Home when the week holds rides or swims (docs/decisions/fartlek-triathlon.md): today's card, the week and the month in time, and
 * the latest session. A run-only week never comes here.
 */

type Fmt = ReturnType<typeof useFmt>;
/** `10 km`, `10,8 km`: three sports in one list have no use for a decimal that says nothing. */
const shortDist = (km: number, fmt: Fmt) => `${fmt.num(km)} ${fmt.unit}`;

/** The one amount a session is thought of in: a run's distance, a swim's metres, a ride's and everything else's time. */
function amount(d: Discipline | null, km: number | null, min: number | null, fmt: Fmt): string | null {
  const time = min != null ? fmtPlanMin(min) : null, far = !km ? null : d === "swim" ? fmt.metres(km * 1000) : shortDist(km, fmt);
  return d === "run" || d === "swim" ? far ?? time : time ?? far;
}
const amountOf = (w: Workout, fmt: Fmt) => amount(workoutDiscipline(w), w.distanceKm, w.durationMin, fmt);
/** A planned session with its amount: "Cykel lugnt · 60 min", "Tröskel · 10 km", "Gym · 45 min". */
export const mixedText = (w: Workout, fmt: Fmt) => [workoutName(w), amountOf(w, fmt)].filter(Boolean).join(" · ");

/* ---------- Today ---------- */

/** "en timme", "en och en halv timme", "75 min": how long the legs have been at it, in words where words are near enough. */
function roughly(secs: number): string {
  const min = Math.round(secs / 60), half = Math.round(min / 30);
  if (min < 53 || Math.abs(min - half * 30) > 7) return fmtPlanMin(Math.round(min / 5) * 5);
  return half === 2 ? t("tri.home.hour") : half === 3 ? t("tri.home.hourHalf") : half % 2 ? fmtPlanMin(half * 30) : t("tri.home.hours", { n: half / 2 });
}

function whyOf(w: Workout): string {
  const ride = sportSession(w);
  return ride ? t(`tri.home.why.${ride.sport}.${ride.effort}`) : w.treadmill ? t("next.focus.hillsTreadmill") : workoutWhy(w);
}

function headText({ next, brick, carry }: DayHead, fmt: Fmt, repsLine: (w: Workout) => string | null): { title: string; text: string } {
  const w = next!.workout!;
  if (brick) {
    const [a, b] = [next!, brick].map((r) => sportWord(workoutDiscipline(r.workout!)!));
    const part = (r: DayRow, word: string) => [amountOf(r.workout!, fmt), word].filter(Boolean).join(" ");
    const first = part(next!, a);
    return { title: t("tri.home.brickTitle", { first: a, second: b }), text: t("tri.home.brickText", { first: first.charAt(0).toLocaleUpperCase(locale) + first.slice(1), second: part(brick, b) }) };
  }
  const steps = repsLine(w), reps = w.steps?.items.some((i) => i.kind === "repeat");
  const tired = carry && t(carry.sport === "run" ? "tri.home.carry.run" : reps ? "tri.home.carry.bikeReps" : "tri.home.carry.bike", { time: roughly(carry.secs) });
  // What the morning did to it says more today than why such sessions exist; that is one tap away.
  return { title: sessionTitle(w), text: [steps && `${steps}.`, tired ?? whyOf(w)].filter(Boolean).join(" ") };
}

const Check = ({ label }: { label?: string }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-success"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

/** That a row opens. */
const Chevron = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-muted-foreground"><path d="M9 6l6 6-6 6" /></svg>;

/** What a row is called: its session, else what the watch called the activity. A done one has what was done, not what was planned. */
function rowText(r: DayRow, fmt: Fmt): string {
  const a = r.activity;
  if (!a) return mixedText(r.workout!, fmt);
  const name = r.workout ? workoutName(r.workout) : a.name || activityTypeName(a.typeKey);
  return [name, amount(disciplineOf(a.typeKey), a.distanceM / 1000, Math.round(a.durationS / 60), fmt)].filter(Boolean).join(" · ");
}

const rowClass = "flex min-h-16 w-full items-center gap-3 rounded-[18px] bg-muted px-4 py-3 text-left";

/** Today with a ride or a swim in it: what is next and what the day has done to it, then every session of the day and their sum. */
export function MixedDayCard({ data, day, children }: { data: HomeData; day: MixedDay; children?: ReactNode }) {
  const fmt = useFmt(), repsLine = useRepsLine();
  const [reading, setReading] = useState<{ workout: Workout; activityId?: string } | null>(null);
  const head = dayHead(day, data.today), done = day.rows.some((r) => r.state === "done");
  const { title, text } = head.next ? headText(head, fmt, repsLine) : { title: t(done ? "tri.home.done" : "tri.home.nothing"), text: done ? t("tri.home.noMore") : null };
  return (
    <div className="space-y-3.5">
      <p className="text-[13px] leading-[18px] font-semibold text-muted-foreground">{t("today.session")}</p>
      <div className="space-y-1">
        <p className="font-serif text-[26px] leading-8 font-medium text-balance">{title}</p>
        {text && <p className="text-[15px] leading-[22px] text-muted-foreground">{text}</p>}
      </div>
      <ul className="space-y-3.5">
        {day.rows.map((r) => {
          const w = r.workout, first = w?.brickOf != null ? data.week.sessions.find((s) => s.workout.id === w.brickOf)?.workout : null, after = first && workoutDiscipline(first);
          const inside = <>
            {w ? <TypeIcon icon={workoutIconKey(w)} className="size-5" /> : <SportIcon sport={r.sport} />}
            <span className="min-w-0 flex-1">
              <span className="block text-base leading-[22px] font-semibold">{rowText(r, fmt)}</span>
              <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums first-letter:uppercase">
                {[after ? t(`tri.home.after.${after}`) : w?.slot && slotName(w.slot), r.state === "planned" && w && isKeySession(w) && t("home.keySession"), r.state === "skipped" ? t("outcome.skipped") : t("slot.dayLoad", { load: r.load })].filter(Boolean).join(" · ")}
              </span>
            </span>
            {r.state === "done" ? <Check label={t("tri.home.doneRow")} /> : w?.type !== "strength" && <Chevron />}
          </>;
          const a = r.activity;
          return (
            <li key={w ? `w${w.id}` : a!.id}>
              {w?.type === "strength" && !a ? (
                <div className={rowClass}>{inside}{r.state === "planned" && <Link to={`/gym/session?date=${w.date}`} className="inline-flex h-11 shrink-0 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">{t("gym.openSession")}</Link>}</div>
              ) : a && !w?.steps ? (
                <ActivityLink id={a.id} hint={{ name: a.name, date: a.date, typeKey: a.typeKey }} className={`${rowClass} press hover:bg-accent`}>{inside}</ActivityLink>
              ) : (
                <button type="button" onClick={() => setReading({ workout: w!, activityId: a?.id })} className={`${rowClass} press hover:bg-accent`}>{inside}</button>
              )}
            </li>
          );
        })}
        {children}
      </ul>
      {day.rows.length > 1 && <p className="text-[13px] leading-[18px] text-muted-foreground tabular-nums">{t(day.estimated ? "tri.home.dayApprox" : "tri.home.day", { time: fmt.hours(day.secs), load: day.load })}</p>}
      {reading && <WorkoutRead workout={reading.workout} date={reading.workout.date} after={reading.workout.brickOf == null ? null : workoutDiscipline(day.rows.find((r) => r.workout?.id === reading.workout.brickOf)?.workout ?? { type: "rest", sport: null })} then={reading.workout.status === "planned" ? day.rows.find((r) => r.workout?.brickOf === reading.workout.id)?.workout : null} activityId={reading.activityId} sent={!!data.watch?.sent.includes(reading.workout.id)} canLog={false} canSend={!reading.activityId && !!data.watch && reading.workout.status === "planned" && !!reading.workout.steps} onLog={() => undefined} onClose={() => setReading(null)} />}
    </div>
  );
}

/* ---------- The week ---------- */

/** The week's hours against the plan so far, in the look of the km (Home.tsx `WeekFigure`). */
export function TimeFigure({ week }: { week: SportWeek }) {
  const fmt = useFmt();
  const big = "font-display text-[34px] leading-[38px] tabular-nums", small = "text-[15px] tabular-nums text-muted-foreground";
  if (!week.weekS) return <div className="flex items-baseline gap-1.5"><span className={big}>{fmtHours(week.doneS, false)}</span><span className={small}>h</span></div>;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-1.5"><span className={big}>{fmtHours(week.doneS, false)}</span><span className={small}>/ {fmt.hours(week.soFarS)}</span></div>
      <SoFarBar done={week.doneS} soFar={week.soFarS} total={week.weekS} />
      <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
        <MarkIcon mark={markOf(week.doneS, week.soFarS, false)} />{t("tri.home.ofWeek", { time: fmt.hours(week.weekS) })}
        {week.estimated && <InfoTip label={t("tri.home.estimatedLabel")}>{t("tri.home.estimated")}</InfoTip>}
      </span>
    </div>
  );
}

const BAR_H = 104, MIN_PART = 8;
/** The tallest day fills the height; in a week of short days an hour fills it, so ten minutes don't look like a long ride. */
export const partHeight = (secs: number, max: number) => Math.max(MIN_PART, Math.round((secs / Math.max(max, 3600)) * BAR_H));

const partStyle = (p: DayPart) => p.state === "done" ? { background: sportColor(p.sport) }
  : { border: `1.5px ${p.state === "missed" ? "dashed" : "solid"} ${sportColor(p.sport)}`, background: p.state === "missed" ? undefined : sportSoft(p.sport) };

/** One bar a day in time, one part per session, the day's first at the bottom: filled is done, soft with a line planned, dashed missed. */
export function TimeBars({ days, today }: { days: WeekDay[]; today: string }) {
  const fmt = useFmt();
  const max = Math.max(...days.map((d) => d.parts.reduce((a, p) => a + p.secs, 0)));
  const say = (p: DayPart) => {
    const session = p.workout ? workoutName(p.workout) : sportName(p.sport), state = t(p.state === "done" ? "outcome.done" : p.state === "missed" ? "tri.home.missed" : "outcome.upcoming");
    return p.secs ? t("tri.home.bar.part", { session, time: fmt.hours(p.secs), state }) : t("tri.home.bar.partNoTime", { session, state });
  };
  return (
    <ul aria-label={t("tri.home.bars")} className="grid grid-cols-7 items-end gap-2">
      {days.map((d) => {
        const day = fmtDay(d.date, { weekday: "long" }), text = d.parts.length ? t("tri.home.bar.day", { day, parts: d.parts.map(say).join("; ") }) : t("tri.home.bar.none", { day });
        return (
          <li key={d.date} title={text} className="flex flex-col items-center gap-1.5">
            <span className="sr-only">{text}</span>
            <div aria-hidden className="flex w-full flex-col-reverse gap-0.5">
              {d.parts.map((p, i) => (
                <div key={i} className={`box-border w-full rounded-[2px] ${i === 0 ? "rounded-b-[7px]" : ""} ${i === d.parts.length - 1 ? "rounded-t-[7px]" : ""}`} style={{ height: partHeight(p.secs, max), ...partStyle(p) }} />
              ))}
              {!d.parts.length && <div className="h-1.5 w-full rounded-full bg-border" />}
            </div>
            <span aria-hidden className={`text-xs ${d.date === today ? "font-bold text-signature-foreground" : "text-muted-foreground"}`}>{fmtDay(d.date, { weekday: "short" }).replace(".", "").slice(0, 2)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** A sport's sum in its own unit: "4 200 m", "2:19 h"; what was due as well once it is behind: "0 av 9 km". */
function sumOf(r: SportWeekRow, fmt: Fmt): string {
  const far = (r.sport === "swim" || r.sport === "run") && (r.doneM > 0 || (r.doneS === 0 && r.weekM > 0));
  const [done, due] = far ? [r.doneM, r.soFarM] : [r.doneS, r.soFarS];
  const text = (n: number, unit: boolean) => !far ? fmtHours(n, unit) : r.sport === "swim" ? (unit ? fmt.metres(n) : fmt.metres(n).replace(/\s*m$/, "")) : unit ? shortDist(n / 1000, fmt) : fmt.num(n / 1000);
  return markOf(done, due, false) === "low" ? t("tri.home.of", { done: text(done, false), due: text(due, true) }) : text(done, true);
}

/** The colours' names, with what each sport adds up to. */
export function SportLegend({ rows }: { rows: SportWeekRow[] }) {
  const fmt = useFmt();
  return (
    <ul className="grid grid-cols-[repeat(2,minmax(min-content,1fr))] gap-x-4 gap-y-1.5 text-[13px] leading-[18px]">
      {rows.map((r) => (
        <li key={r.sport} className="flex items-center gap-2 whitespace-nowrap">
          <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: sportColor(r.sport) }} />
          <span className="flex-1">{sportName(r.sport)}</span>
          <span className="shrink-0 text-muted-foreground tabular-nums">{sumOf(r, fmt)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- The month ---------- */

export function TimeMonth({ month, colors }: { month: MixedMonth; colors: string[] }) {
  const fmt = useFmt();
  const of = (done: number, week: number) => `${fmtHours(done, !week)}${week ? ` / ${fmt.hours(week)}` : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <Ring value={month.doneS} goal={month.weekS || null} size={116} segments={month.weeks.map((w, i) => ({ key: w.weekStart, value: w.doneS, color: colors[i % colors.length]! }))}>
        <div>
          <div className="font-display text-2xl leading-none font-medium tabular-nums">{fmtHours(month.doneS, false)}</div>
          <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">{month.weekS ? `/ ${fmt.hours(month.soFarS)}` : "h"}</div>
        </div>
      </Ring>
      <ul className="min-w-40 flex-1 space-y-1">
        {month.weeks.map((w, i) => (
          <li key={w.weekStart} className="flex items-center gap-2 text-sm">
            <span className="size-2 rounded-full" style={{ background: colors[i % colors.length] }} aria-hidden />
            <span className="w-10 font-medium">{t("plan.weekShort", { week: weekNumber(w.weekStart) })}</span>
            <span className="tabular-nums text-muted-foreground">{of(w.doneS, w.weekS)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The month's footer line: "17:20 av 41:05 h (42 %)". */
export const monthText = (m: MixedMonth) => t("tri.home.monthOf", { done: fmtHours(m.doneS, false), planned: fmtHours(m.weekS), pct: Math.round((m.doneS / m.weekS) * 100) });

/* ---------- The latest session ---------- */

/** The latest ride or swim, in the place and look of the latest run. Today's row can lead to the same page, and only one of the two may grow into its title. */
export function LastSession({ last: a }: { last: NonNullable<HomeTri["last"]> }) {
  const fmt = useFmt();
  const swim = disciplineOf(a.typeKey) === "swim";
  const unit = (n: string, u: string) => <>{n}<span className="text-sm font-normal text-muted-foreground"> {u}</span></>;
  const hr = <Stat label={t("stat.avgHr")} value={a.avgHr ? Math.round(a.avgHr) : "–"} />;
  return (
    <ActivityLink morph={false} id={a.id} hint={{ name: a.name, date: a.date, typeKey: a.typeKey }} className="block space-y-2 hover:opacity-80">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 font-medium"><SportIcon sport={swim ? "swim" : "bike"} /><span className="truncate">{a.name}</span></span>
        <span className="shrink-0 text-xs text-muted-foreground">{fmtDay(a.date)}</span>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {a.distanceM > 0 && <Stat label={t("stat.distance")} value={swim ? unit(fmt.metres(a.distanceM).replace(/\s*m$/, ""), "m") : unit(fmt.num(a.distanceM / 1000), fmt.unit)} />}
        <Stat label={t("stat.time")} value={fmtPlanMin(a.durationS / 60)} />
        {/* A swim's pace is of the time swum; without that the rests would be in it. */}
        {swim && a.swimS && a.distanceM > 0 ? <Stat label={t("stat.pace")} value={unit(fmt.pace100(a.swimS / (a.distanceM / 100)).split("/")[0]!, "/100 m")} />
          : !swim && a.avgPower ? <Stat label={t("tri.home.power")} value={unit(String(Math.round(a.avgPower)), "W")} /> : hr}
      </div>
      <Badge>{t("load.badge", { load: a.load })}</Badge>
    </ActivityLink>
  );
}
