import { Fragment, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useLegsText } from "../trirace";
import { Link } from "react-router-dom";
import { api, useAction, useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { BusyButton, Button, Card, ErrorText, Field, Input, Dialog, DialogActions, SegmentedControl, Select, Spinner, cn } from "../ui";
import { BLOCK_COLOR, OutcomeBadge, activityTypeName, blockName, fmtDay, skipReason, workoutName, workoutText } from "../bits";
import { BlockView } from "./Blocks";
import { TypeIcon, workoutIconKey } from "../typeicon";
import { blockOn } from "@/shared/blocks";
import { EASY_SHARE_FLAG, PAUSE_SKIPS, summarizeMonth } from "@/shared/compliance";
import type { PlanData, PlanWeek, SessionView, WeekSummary } from "../types";
import { addDays, addMonths, monthEnd, monthStart, todayIn, weekNumber, weekStartOf, weekday } from "@/shared/dates";
import { t, tm, tn, WEEKDAY_SHORT } from "../i18n";
import { CROSS_SPORTS, triSports, RUN_WORKOUT_TYPES, SKIP_REASONS, WORKOUT_TYPES, type Activity, type CrossSport, type Effort, type Race, type TriSport, type Workout, type WorkoutType } from "@/shared/types";
import { stepsSummaryFor, stepsTextFor, useParsedSteps } from "../steps";
import { SessionBuilder, TypeChips } from "../sessionbuilder";
import { fmtClock, fmtDuration } from "@/shared/format";
import { SuggestWeekDialog, type Applied } from "../suggestweek";
import { RepeatWeekDialog, type Repeated } from "../repeatweek";
import { ToWatch, WatchAddOnHint } from "../watch";
import { PUSH_DAYS } from "@/shared/intervalsdoc";
import { CreateBlockDialog, type BlockApplied } from "../suggestblock";
import { MoreMenu } from "../moremenu";
import { WeekWordText } from "../weekword";
import { MarkIcon, PlainStat, ProgressStat, VerdictCard, markOf } from "../progress";
import { PlanSkeleton } from "../skeletons";
import { ActivityLink, slide } from "../transitions";
import { AwayDialog, AwayMark, awayOn } from "../away";
import { ManualLogDialog } from "../manuallog";
import { WorkoutRead } from "../workoutview";
import { sessionWhy, type SessionWhy } from "@/shared/sessionwhy";
import { DaySum, SlotChips, slotName, useDayLoad, usePlanRefs } from "../slot";
import type { Slot } from "@/shared/slot";
import type { PlannedLoadInput } from "@/shared/load";
import { stridesOf } from "@/shared/steps";
import { disciplineOf, effortOf, isRunRace, workoutDiscipline } from "@/shared/sports";
import { mixedStatus } from "@/shared/triday";
import { kmIn, SportForm, type SessionDraft } from "../sportform";
import { courseDraft, courseOf } from "../courseform";
import { brickFirsts, brickGroups, brickOf, parts, passedBy, sportMonth, sumOf, type BrickPair } from "@/shared/plannerview";
import { afterText, planAmount, planText, resultText, sportLines, SportRows, SportSums, useRepsLine } from "../plansport";
import type { AwayPeriod } from "@/shared/away";
import { sportWeek, type SportWeek } from "@/shared/sportweek";

/** A brick a change took apart: the two as they were, and how the changed one goes back. */
interface Parted { pair: BrickPair; gone?: boolean; undo: () => Promise<unknown> }

type Dialog =
  | { kind: "workout"; workout: Workout | null; date: string; week: WeekSummary }
  | { kind: "clear" }
  | { kind: "copyWeek"; weekStart: string }
  | { kind: "target"; week: WeekSummary }
  | { kind: "suggest"; weekStart: string }
  | { kind: "repeat"; weekStart: string }
  | { kind: "suggestBlock" }
  | { kind: "away"; period: AwayPeriod | null; from: string };

export function Plan() {
  const { settings } = useSettings();
  const [view, setView] = useState<"week" | "month" | "block">(() => (window.innerWidth < 768 ? "week" : "month"));
  const [blockKey, setBlockKey] = useState(0);
  const [anchor, setAnchor] = useState(() => todayIn(settings.timezone));
  const ws = settings.weekStart;
  const from = view === "week" ? weekStartOf(anchor, ws) : weekStartOf(monthStart(anchor), ws);
  const to = view === "week" ? addDays(from, 6) : addDays(weekStartOf(monthEnd(anchor), ws), 6);
  const { data, error, reload, loading } = useApi<PlanData>(view === "block" ? null : `/plan?from=${from}&to=${to}`);
  const away = useApi<AwayPeriod[]>("/away");
  // From the start wizard: straight to "Skapa block" (docs/decisions/fartlek-light-mode.md).
  const [dialog, setDialog] = useState<Dialog | null>(() => (new URLSearchParams(location.search).get("create") ? { kind: "suggestBlock" } : null));
  const [dragError, setDragError] = useState<string | null>(null);
  const [applied, setApplied] = useState<(Applied & { weekStart: string }) | null>(null);
  const [blockApplied, setBlockApplied] = useState<BlockApplied | null>(null);
  const [selectBlock, setSelectBlock] = useState<number | null>(null);
  useEffect(() => {
    if (!blockApplied) return;
    const id = setTimeout(() => setBlockApplied(null), 10_000);
    return () => clearTimeout(id);
  }, [blockApplied]);
  const undoBlock = async () => {
    if (!blockApplied) return;
    const { id, blockIds, ids, removed, targetsBefore, planBefore } = blockApplied;
    setBlockApplied(null);
    try {
      await api("/plan/block-suggest/undo", { body: { id, blockIds, ids, restore: removed, targetsBefore, planBefore } });
    } catch (err) {
      setDragError((err as Error).message);
    }
    setSelectBlock(null);
    setBlockKey((k) => k + 1);
    void reload();
  };
  useEffect(() => {
    if (!applied) return;
    const id = setTimeout(() => setApplied(null), 10_000);
    return () => clearTimeout(id);
  }, [applied]);
  const undoApplied = async () => {
    if (!applied) return;
    const { ids, removed, weekStart } = applied;
    setApplied(null);
    try {
      await api("/plan/next-week/undo", { body: { weekStart, ids, restore: removed } });
    } catch (err) {
      setDragError((err as Error).message);
    }
    void reload();
  };

  // "Kopiera veckan" (docs/decisions/fartlek-repeat-week.md): the week and its target go back as they were.
  const [repeated, setRepeated] = useState<Repeated | null>(null);
  useEffect(() => {
    if (!repeated) return;
    const id = setTimeout(() => setRepeated(null), 10_000);
    return () => clearTimeout(id);
  }, [repeated]);
  const undoRepeated = async () => {
    if (!repeated) return;
    const { weekStart, ids, removed, targetBefore } = repeated;
    setRepeated(null);
    try {
      await api("/plan/repeat-week/undo", { body: { weekStart, ids, restore: removed, targetBefore } });
    } catch (err) {
      setDragError((err as Error).message);
    }
    void reload();
  };

  // A brick that came apart (docs/decisions/fartlek-triathlon.md): said once, with a way back.
  const [parted, setParted] = useState<Parted | null>(null);
  useEffect(() => {
    if (!parted) return;
    const id = setTimeout(() => setParted(null), 10_000);
    return () => clearTimeout(id);
  }, [parted]);
  const undoParted = async () => {
    if (!parted) return;
    setParted(null);
    try {
      await parted.undo();
      await api(`/workouts/${parted.pair.second.id}`, { method: "PATCH", body: { brickOf: parted.pair.first.id } });
    } catch (err) {
      setDragError((err as Error).message);
    }
    void reload();
  };
  const saved = (p?: Parted) => { setDialog(null); setParted(p ?? null); void reload(); };

  /** Step to another week or month; the weeks slide in from the side of travel (nothing slides when the period stays). */
  const goTo = (next: string) => {
    const start = (d: string) => (view === "week" ? weekStartOf(d, ws) : monthStart(d));
    if (start(next) === start(anchor)) { setAnchor(next); return; }
    slide(start(next) < start(anchor) ? "prev" : "next", () => setAnchor(next));
  };
  const move = (n: number) => goTo(view === "week" ? addDays(anchor, n * 7) : addMonths(anchor, n));
  const title = view === "week"
    ? `${fmtDay(from, { day: "numeric", month: "short" })} – ${fmtDay(to, { day: "numeric", month: "short", year: "numeric" })}`
    : fmtDay(monthStart(anchor), { month: "long", year: "numeric" });

  /** Drop moves a workout; holding Alt/Ctrl/⌘ copies it. Moving never "breaks" the plan (D11). */
  const onDrop = async (e: DragEvent, date: string) => {
    e.preventDefault();
    const id = Number(e.dataTransfer.getData("text/workout"));
    if (!id) return;
    const copy = e.altKey || e.ctrlKey || e.metaKey;
    try {
      if (copy) await api(`/workouts/${id}/copy`, { body: { date } });
      else {
        const day = data?.weeks.flatMap((w) => w.sessions).map((s) => s.workout) ?? [], pair = brickOf(day, id), from = day.find((w) => w.id === id);
        const moved = await api<Workout>(`/workouts/${id}`, { method: "PATCH", body: { date } });
        if (pair && from) setParted(parts(pair, moved) ? { pair, undo: () => api(`/workouts/${id}`, { method: "PATCH", body: { date: from.date } }) } : null);
      }
      setDragError(null);
      void reload();
    } catch (err) {
      setDragError((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* On a phone the title and the more-menu share a row, the view controls get their own below. */}
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex flex-1 items-center gap-2 sm:flex-none">
          <h1 className="text-2xl font-semibold">{t("nav.plan")}</h1>
          {loading && <Spinner className="text-muted-foreground" />}
        </div>
        <div className="order-last flex w-full flex-wrap items-center gap-2 sm:order-none sm:ml-auto sm:w-auto">
          <SegmentedControl value={view} onChange={setView} options={[{ value: "week", label: t("view.week") }, { value: "month", label: t("view.month") }, { value: "block", label: t("view.block") }]} />
          <Button className="h-8 gap-1 px-3" onClick={() => setDialog({ kind: "suggestBlock" })}>+ {t("be.title")}</Button>
        </div>
        <MoreMenu items={[
          { label: t("races.title"), to: "/plan/races" },
          { label: t("cmp.open"), to: "/plan/compare" },
          { label: `${t("away.mark")}…`, onClick: () => setDialog({ kind: "away", period: null, from: weekStartOf(addDays(todayIn(settings.timezone), 7), ws) }) },
          { label: `${t("plan.clear")}…`, onClick: () => setDialog({ kind: "clear" }) },
        ]} />
      </header>
      {view === "block" ? (
        <BlockView key={blockKey} initialSelected={selectBlock} onOpenWeek={(ws) => { setAnchor(ws); setView("week"); }} />
      ) : (<>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" className="h-8 px-2" aria-label={t("plan.previous")} onClick={() => move(-1)}>←</Button>
          <Button variant="ghost" className="h-8 px-2" onClick={() => goTo(todayIn(settings.timezone))}>{t("plan.today")}</Button>
          <Button variant="ghost" className="h-8 px-2" aria-label={t("plan.next")} onClick={() => move(1)}>→</Button>
        </div>
        <div className="text-sm font-medium" data-slide="title">{title}</div>
      </div>
      <DragHint />
      <ErrorText>{error ?? dragError}</ErrorText>

      {!data && !error && <PlanSkeleton weeks={view === "week" ? 1 : 5} />}
      {data && (
        <div className="space-y-3" data-slide="body">
          {view === "week" && data.weeks[0] && <WeekNumbers week={data.weeks[0]} today={data.today} />}
          {view === "month" && <MonthNumbers data={data} month={anchor.slice(0, 7)} onOpenWeek={(ws) => { setAnchor(ws); setView("week"); }} />}
          <div className={cn("hidden gap-1 px-1 text-xs font-medium text-muted-foreground", view === "month" && "md:grid md:grid-cols-[10rem_repeat(7,minmax(0,1fr))]")}>
            <div />
            {Array.from({ length: 7 }, (_, i) => <div key={i}>{WEEKDAY_SHORT[weekday(addDays(from, i))]}</div>)}
          </div>
          {data.weeks.map((w) => (
            <div key={w.weekStart} className={cn(view === "month" && "hidden md:block")}><WeekRow key={w.weekStart} week={w} data={data} away={away.data} onAway={(period, from) => setDialog({ kind: "away", period, from })} compact={view === "month"} month={view === "month" ? anchor.slice(0, 7) : null}
              onOpen={(workout, date) => setDialog({ kind: "workout", workout, date, week: w })}
              onDrop={onDrop}
              onCopy={() => setDialog({ kind: "copyWeek", weekStart: w.weekStart })}
              onTarget={() => setDialog({ kind: "target", week: w })}
              onRepeat={() => setDialog({ kind: "repeat", weekStart: w.weekStart })}
              onSuggest={() => setDialog({ kind: "suggest", weekStart: w.weekStart })} /></div>
          ))}
        </div>
      )}

      </>)}

      {dialog?.kind === "workout" && <WorkoutDialog {...dialog} onClose={() => setDialog(null)} onSaved={saved} />}
      {dialog?.kind === "away" && <AwayDialog period={dialog.period} from={dialog.from} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void away.reload(); void reload(); }} />}
      {dialog?.kind === "clear" && <ClearDialog from={from} to={to} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); setBlockKey((k) => k + 1); void reload(); }} />}
      {dialog?.kind === "copyWeek" && <CopyWeekDialog weekStart={dialog.weekStart} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void reload(); }} />}
      {dialog?.kind === "target" && <TargetDialog week={dialog.week} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void reload(); }} />}
      {dialog?.kind === "suggest" && (
        <SuggestWeekDialog weekStart={dialog.weekStart} onClose={() => setDialog(null)}
          onApplied={(a) => { setRepeated(null); setApplied({ ...a, weekStart: dialog.weekStart }); setDialog(null); void reload(); }} />
      )}
      {dialog?.kind === "repeat" && (
        <RepeatWeekDialog weekStart={dialog.weekStart} onClose={() => setDialog(null)} onApplied={(r) => { setApplied(null); setRepeated(r); setDialog(null); void reload(); }} />
      )}
      {dialog?.kind === "suggestBlock" && (
        <CreateBlockDialog onClose={() => setDialog(null)}
          onApplied={(a) => { setBlockApplied(a); setDialog(null); setSelectBlock(a.id); setView("block"); setBlockKey((k) => k + 1); void reload(); }}
          onCreated={(id) => { setDialog(null); setSelectBlock(id); setView("block"); setBlockKey((k) => k + 1); void reload(); }} />
      )}
      {blockApplied && <UndoToast onUndo={() => void undoBlock()}>{t("blk.applied", { from: weekNumber(blockApplied.from), to: weekNumber(addDays(blockApplied.to, -6)) })}</UndoToast>}
      {applied && <UndoToast onUndo={() => void undoApplied()}>{t("next.applied", { week: weekNumber(applied.weekStart) })}</UndoToast>}
      {repeated && <UndoToast onUndo={() => void undoRepeated()}>{t("next.applied", { week: weekNumber(repeated.weekStart) })}</UndoToast>}
      {parted && <UndoToast onUndo={() => void undoParted()}>{t(parted.gone ? "tri.planner.partedGone" : "tri.planner.parted", { first: workoutName(parted.pair.first), second: workoutName(parted.pair.second) })}</UndoToast>}
    </div>
  );
}

function UndoToast({ onUndo, children }: { onUndo: () => void; children: ReactNode }) {
  return (
    <div role="status" className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg bg-foreground px-4 py-3 text-sm text-background md:bottom-6">
      <span>{children}</span>
      <button type="button" className="font-semibold underline" onClick={onUndo}>{t("next.undo")}</button>
    </div>
  );
}

/** The week in numbers, by the shared rule: done against the plan so far, the whole week under it. */
function WeekNumbers({ week, today }: { week: WeekSummary; today: string }) {
  const fmt = useFmt();
  const finished = addDays(week.weekStart, 6) < today;
  const active = week.sessions.filter((s) => s.workout.status !== "dropped" && s.workout.type !== "rest");
  const due = active.filter((s) => s.workout.date < today || (s.workout.date === today && s.activity));
  const done = active.filter((s) => s.activity).length;
  const total = week.targetKm ?? week.plannedKm;
  if (!active.length && !total && !week.sportWeek) return null;
  // Three sports only add up in time; under it each has a row in its own unit (docs/decisions/fartlek-triathlon.md).
  if (week.sportWeek) {
    const sw = week.sportWeek;
    return (
      <div className="grid gap-2 lg:grid-cols-2">
        <dl className="grid grid-cols-2 gap-2">
          {sw.sessionsWeek > 0 && <ProgressStat label={t("plan.sessionsTile")} done={sw.sessionsDone} soFar={sw.sessionsSoFar} total={sw.sessionsWeek} finished={finished}
            totalText={t("plan.ofWeek", { n: sw.sessionsWeek })} />}
          <TimeStat time={sw} finished={finished} of={(n) => t("plan.ofWeek", { n })} />
        </dl>
        <SportRows finished={finished} of={(n) => t("tri.planner.of", { n })}
          lines={sportLines(sw.rows, fmt, { done: week.actualKm, soFar: week.soFarKm ?? 0, total })} />
      </div>
    );
  }
  return (
    <dl className="grid grid-cols-2 gap-2 md:max-w-xl">
      <ProgressStat label={t("plan.sessionsTile")} done={done} soFar={finished ? active.length : due.length} total={active.length} finished={finished}
        totalText={t("plan.ofWeek", { n: active.length })} />
      {total > 0 && (
        <ProgressStat label={t("plan.runTile")} done={week.actualKm} soFar={week.soFarKm ?? total} total={total} unit={fmt.unit} fmt={(n) => fmt.num(n)} finished={finished}
          totalText={t("plan.ofWeek", { n: `${fmt.num(total)} ${fmt.unit}` })} />
      )}
    </dl>
  );
}

/** Hours done against the plan so far, for a week or a month with more than running. */
function TimeStat({ time, finished, of }: { time: Pick<SportWeek, "doneS" | "soFarS" | "weekS" | "estimated">; finished: boolean; of: (n: string) => string }) {
  const fmt = useFmt();
  // Nothing planned with a length: what was done stands alone, and nothing at all has no tile.
  if (!time.weekS) return time.doneS ? <PlainStat label={t("tri.planner.time")} value={fmt.hours(time.doneS)} sub={t("tri.planner.beside")} /> : null;
  const total = of(fmt.hours(time.weekS));
  return (
    <ProgressStat label={t("tri.planner.time")} done={time.doneS} soFar={time.soFarS} total={time.weekS} unit="h" fmt={(n) => fmt.hours(n).replace(/\sh$/, "")} finished={finished}
      totalText={time.estimated ? <span title={t("tri.planner.estimated")}>{total}<span className="sr-only">. {t("tri.planner.estimated")}</span></span> : total} />
  );
}

/** The month: a verdict, volume and key sessions by the shared rule, and on a phone one row a week in place of the calendar. */
function MonthNumbers({ data, month, onOpenWeek }: { data: PlanData; month: string; onOpenWeek: (ws: string) => void }) {
  const fmt = useFmt();
  const finished = monthEnd(`${month}-01`) < data.today;
  const m = summarizeMonth(data.weeks, finished);
  const refs = usePlanRefs();
  // One week with a ride or a swim and the month is read in time, all of it: km and hours don't add up.
  const mixed = data.weeks.some((w) => w.sportWeek);
  if (mixed && !refs) return null;
  const tri = mixed && refs ? sportMonth(data.weeks, refs, data.today, finished) : null;
  if (tri ? !tri.status : m.status === "no_plan") return null;
  // A running month is judged on what was due so far, the same rule as the numbers; a finished one keeps its status.
  const status = tri?.status ?? (finished || m.status === "overreaching" ? m.status : markOf(m.actualKm, m.soFarKm, false) === "low" ? "behind" : "on_track");
  const tone = status === "on_track" ? "success" : "warning";
  const notes = tri ? tri.reasons : m.reasons.filter((r) => r.key !== "reason.kmOf");
  const times = tri && refs ? data.weeks.map((w) => w.sportWeek ?? sportWeek(w, refs, data.today)) : null;
  // A week's bar and numbers: hours in a mixed month, else km.
  const doneOf = (i: number) => times?.[i].doneS ?? data.weeks[i].actualKm, planOf = (i: number) => (times ? times[i].weekS || null : data.weeks[i].targetKm);
  const show = (n: number) => (times ? fmt.hours(n).replace(/\sh$/, "") : Math.round(fmt.distNum(n)));
  const max = Math.max(1, ...data.weeks.map((_, i) => Math.max(planOf(i) ?? 0, doneOf(i))));
  const behindBy = tri ? t("tri.planner.behindTime", { time: fmt.hours(tri.soFarS - tri.doneS) }) : t("plan.behindBy", { dist: fmt.dist(m.soFarKm - m.actualKm) });
  return (
    <div className="space-y-3">
      <div className={cn("grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]", tri && "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.6fr)]")}>
        <VerdictCard head={t(`status.${status}`)} tone={tone}>
          {(status === "behind" && !finished) || notes.length > 0 ? (
            <p>{[status === "behind" && !finished && behindBy, ...notes.map((r) => tm(r))].filter(Boolean).join(" ")}</p>
          ) : null}
        </VerdictCard>
        <dl className="grid grid-cols-2 gap-2">
          {tri ? <TimeStat time={tri} finished={finished} of={(n) => t("plan.ofMonth", { n })} />
            : <ProgressStat label={t("block.volumeTile")} done={m.actualKm} soFar={m.soFarKm} total={m.plannedKm} unit={fmt.unit} fmt={(n) => fmt.num(n)} finished={finished}
              totalText={t("plan.ofMonth", { n: fmt.num(m.plannedKm) })} />}
          {m.keyPlanned > 0 && (
            <ProgressStat label={t("block.key")} done={m.keyDone} soFar={m.keySoFar} total={m.keyPlanned} finished={finished}
              totalText={t("plan.ofMonth", { n: m.keyPlanned })} />
          )}
        </dl>
        {tri && <SportRows className="md:col-span-2 xl:col-span-1" finished={finished} of={(n) => t("tri.planner.of", { n })}
          lines={sportLines(tri.rows, fmt, { done: m.actualKm, soFar: m.soFarKm, total: m.plannedKm })} />}
      </div>
      <div className="md:hidden">
        <div className="overflow-hidden rounded-xl bg-card">
          {data.weeks.map((w, i) => {
            const end = addDays(w.weekStart, 6);
            const current = w.weekStart <= data.today && end >= data.today;
            const over = end < data.today;
            const block = blockOn(w.weekStart, data.blocks);
            const done = doneOf(i), plan = planOf(i);
            return (
              <button key={w.weekStart} type="button" onClick={() => onOpenWeek(w.weekStart)}
                className={cn("grid w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-accent", times ? "grid-cols-[4.25rem_minmax(0,1fr)_6.75rem_2.25rem_1rem]" : "grid-cols-[4.25rem_minmax(0,1fr)_auto_2.25rem_1rem]", i > 0 && "border-t border-border", current && "bg-signature-soft/40")}>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold tabular-nums">{t("block.weekShort", { n: weekNumber(w.weekStart) })}</span>
                  <span className={cn("block truncate text-xs", current ? "text-signature" : "text-muted-foreground")}>
                    {current ? t("block.now") : fmtDay(w.weekStart, { day: "numeric", month: "short" })}
                  </span>
                </span>
                <span aria-hidden className="relative h-2 rounded-full bg-muted">
                  {done > 0 && <span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${(done / max) * 100}%`, background: block ? BLOCK_COLOR[block.kind] : undefined }} />}
                  {plan != null && <span className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground" style={{ left: `${(plan / max) * 100}%` }} />}
                </span>
                <span className={cn("whitespace-nowrap text-right text-sm font-semibold tabular-nums", !over && !current && "text-muted-foreground")}>{over || current ? show(done) : "–"} / {plan != null ? show(plan) : "–"}{times && "\u00a0h"}</span>
                <span className="text-right text-sm text-muted-foreground tabular-nums">{over || current ? w.keyDone : "–"}/{w.keyPlanned}</span>
                <span className="text-center text-xs"><MarkIcon mark={over && plan ? markOf(done, plan, true) : null} /></span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 px-1 text-xs text-muted-foreground">{t("plan.openWeek")}</p>
      </div>
    </div>
  );
}

function DragHint() {
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem("fartlek.plan.dragHintSeen") === "1";
    } catch {
      return false;
    }
  });
  if (seen) return null;
  return (
    <div className="hidden items-center justify-between gap-3 text-xs text-muted-foreground md:flex">
      <p>{t("plan.dragHint")}</p>
      <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => {
        try {
          localStorage.setItem("fartlek.plan.dragHintSeen", "1");
        } catch {
          // Storage can be blocked (private window); the hint simply hides for this visit.
        }
        setSeen(true);
      }}>{t("common.done")}</Button>
    </div>
  );
}

/** A check mark; with a label it is an image for screen readers, without one it is decoration. */
function Check({ className, label }: { className: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function WeekRow({ week, data, away, onAway, compact, month, onOpen, onDrop, onCopy, onRepeat, onTarget, onSuggest }: {
  week: PlanWeek; data: PlanData; away: AwayPeriod[] | null | undefined; onAway: (period: AwayPeriod | null, from: string) => void; compact: boolean; month: string | null;
  onOpen: (w: Workout | null, date: string) => void; onDrop: (e: DragEvent, date: string) => void; onCopy: () => void; onRepeat: () => void; onTarget: () => void; onSuggest: () => void;
}) {
  // Any week that isn't over can be suggested (the running week from today on), its planned sessions replaced; race weeks are left alone (shared/nextweek.ts).
  const weekEnd = addDays(week.weekStart, 6);
  const canSuggest = weekEnd > data.today && !week.sessions.some((s) => s.workout.type === "race")
    && !data.races.some((r) => isRunRace(r) && r.date >= week.weekStart && r.date <= weekEnd);
  // A copy is a whole week, so it is offered until the week has started; an empty one asks for it (docs/decisions/fartlek-repeat-week.md).
  const canRepeat = week.weekStart >= data.today && !week.sessions.some((s) => s.workout.type === "race") && !data.races.some((r) => r.date >= week.weekStart && r.date <= weekEnd);
  const fmt = useFmt(), { settings } = useSettings();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.weekStart, i));
  const empty = canRepeat && !compact && !week.sessions.length && !week.extras.length && days.some((d) => !awayOn(away, d));
  const block = blockOn(week.weekStart, data.blocks);
  const activities: Activity[] = [...week.sessions.flatMap((s) => (s.activity ? [s.activity] : [])), ...week.extras];
  const linked = new Map(week.sessions.filter((s) => s.activity).map((s) => [s.activity!.id, s]));
  const met = !!week.targetKm && week.actualKm >= week.targetKm;
  // The week view is a list on every screen, one day a row; only the month view keeps the seven columns (compact).
  const list = !compact;
  // A week with a sport that is on is said in time and in each sport's own unit (docs/decisions/fartlek-triathlon.md).
  const time = week.sportWeek, mixed = !!time;
  const status = mixedStatus(week, data.today);

  return (
    <Card className="p-0">
      {/* No overflow-hidden: the week's ⋯ menu opens past the card's edge. Cells round their own corners instead. */}
      <div className="md:grid md:grid-cols-[10rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-1 border-b border-border px-3 py-2 text-xs text-muted-foreground md:border-b-0 md:border-r">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col">
              <span className="font-medium text-foreground">{t("plan.weekOf", { week: weekNumber(week.weekStart) })}</span>
              <span className="whitespace-nowrap">{fmtDay(week.weekStart, { day: "numeric", month: "short" })}–{fmtDay(addDays(week.weekStart, 6), { day: "numeric", month: "short" })}</span>
            </div>
            <MoreMenu className="h-6 w-6" label={t("plan.weekMenu")} items={[
              ...(canSuggest ? [{ label: t("next.button"), onClick: onSuggest }] : []),
              { label: t("plan.target"), onClick: onTarget },
              ...(canRepeat ? [{ label: t("repeat.menu"), onClick: onRepeat }] : []),
              { label: t("copyWeek.menu"), onClick: onCopy },
              { label: `${t("away.mark")}…`, onClick: () => onAway(null, week.weekStart) },
            ]} />
          </div>
          {/* The week view shows the km in its tiles above (WeekNumbers); the month calendar keeps them here. */}
          {compact && time && <>
            <div className="tabular-nums" title={time.estimated ? t("tri.planner.estimated") : undefined}>
              <b className="font-semibold text-foreground">{fmt.hours(time.doneS).replace(/\sh$/, "")}</b> / {fmt.hours(time.weekS)}
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-chart-1" style={{ width: `${Math.min(100, (time.doneS / Math.max(time.weekS, 1)) * 100)}%` }} />
            </div>
            <SportSums lines={sportLines(time.rows, fmt, { done: week.actualKm, soFar: 0, total: week.targetKm ?? 0 })} />
          </>}
          {/* With more sports on, an empty week isn't "0 km": nothing says it is a running week. */}
          {!mixed && (compact || !week.targetKm) && !(settings.sports.length > 0 && !week.targetKm && !week.actualKm) && <><div className="tabular-nums">
            <b className="font-semibold text-foreground">{fmt.num(week.actualKm)}</b>
            {week.targetKm ? ` / ${fmt.num(week.targetKm)}` : ""} {fmt.unit}
            {met && <Check className="ml-1 inline size-3.5 align-[-2px] text-success" label={t("plan.targetMet")} />}
          </div>
          {week.targetKm ? (
            <div className="h-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-chart-1" style={{ width: `${Math.min(100, (week.actualKm / week.targetKm) * 100)}%` }} />
            </div>
          ) : data.skeleton?.[week.weekStart] && (
            <span>{t("road.weekTarget", { km: fmt.dist(data.skeleton[week.weekStart].km, 0) })}</span>
          )}</>}
          {(block || data.blocks.length > 0 || week.backoff) && (
            <div className="flex flex-wrap items-center gap-x-1.5">
              {block ? (
                <span className="flex items-center gap-1.5">
                  <span className="size-[7px] shrink-0 rounded-full" style={{ background: BLOCK_COLOR[block.kind] }} />
                  {blockName(block)}
                </span>
              ) : data.blocks.length > 0 && <span>{t("plan.noBlock")}</span>}
              {week.backoff && <span>{block || data.blocks.length > 0 ? `· ${t("plan.backoff")}` : t("plan.backoff")}</span>}
            </div>
          )}
          <span className={cn(status === "behind" || status === "overreaching" ? "text-warning" : undefined)}>{t(`status.${status}`)}</span>
          {week.formPct != null && <WeekWordText formPct={week.formPct} />}
          {week.easyShare != null && week.easyShare < EASY_SHARE_FLAG && (
            <span className="text-warning">{t("plan.easyShare", { pct: Math.round(week.easyShare * 100) })}</span>
          )}
        </div>
      <div className={cn("grid", compact && "md:grid-cols-7")}>
        {empty && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted px-3 py-3 md:rounded-tr-[var(--radius-card)]">
            <span className="flex-1 basis-48 text-sm font-medium">{t("repeat.emptyWeek")}</span>
            <Button onClick={onRepeat}>{t("repeat.button")}</Button>
            {/* The engine suggests runs only, so with more sports it stays in the week's menu. */}
            {canSuggest && settings.sports.length === 0 && <Button variant="outline" onClick={onSuggest}>{t("next.button")}</Button>}
          </div>
        )}
        {days.map((d) => {
          const sessions = week.sessions.filter((s) => s.workout.date === d);
          const acts = activities.filter((a) => a.date === d);
          // A day still ahead with two sessions says what they add up to (docs/decisions/fartlek-two-sessions-a-day.md).
          const live = sessions.filter((s) => s.workout.status === "planned" && s.workout.type !== "rest").map((s) => s.workout);
          const triSum = mixed && list ? sumOf(sessions, d, data.today) : null;
          const sum = mixed ? !!triSum : list && d >= data.today && live.length > 1;
          const races = data.races.filter((r) => r.date === d);
          const chip = (s: SessionView) => (
            <SessionChip s={s} compact={compact} roomy={list} tourPick={s.workout.id === tourSessionId(data)} onOpen={() => onOpen(s.workout, d)}
              why={sessionWhy(s.workout, week.sessions.map((x) => x.workout))} mixed={mixed ? { today: data.today, first: sessions.find((x) => x.workout.id === s.workout.brickOf)?.workout } : null} />
          );
          const out = month && d.slice(0, 7) !== month;
          // Known absence (docs/decisions/fartlek-life-calendar.md): a tinted day, the period's text on its first day in the row.
          const gone = awayOn(away, d);
          const firstGone = !!gone && (d === days[0] || awayOn(away, addDays(d, -1)) !== gone);
          return (
            // A tap on the day's empty space adds a session, like its + (which stays for the keyboard).
            <div key={d} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, d)}
              onClick={(e) => { if (!(e.target as HTMLElement).closest("button, a, input, select, [role=button]")) onOpen(null, d); }}
              className={cn("group flex cursor-pointer min-h-12 gap-2 border-b border-border p-1.5 last:rounded-b-lg last:border-b-0",
                compact && "md:block md:min-h-28 md:border-b-0 md:last:rounded-bl-none md:last:rounded-tr-lg", list && "md:min-h-14 md:items-center md:gap-4 md:px-3 md:first:rounded-tr-lg md:last:rounded-bl-none",
                out && "bg-muted/40", gone && "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_5px,transparent_5px_10px)]", d === data.today && "bg-accent/45")}>
              <div className={cn("flex w-14 shrink-0 items-start justify-between", list && "max-md:flex-col max-md:justify-start max-md:gap-1", compact && "md:mb-1 md:w-auto", list && "md:w-24 md:items-center")}>
                <span className={cn("text-xs", d === data.today ? "-my-0.5 rounded-full bg-signature-soft px-1.5 py-0.5 font-semibold text-signature-foreground" : "text-muted-foreground")}
                  aria-current={d === data.today ? "date" : undefined}>
                  <span className={cn(compact && "md:hidden")}>{WEEKDAY_SHORT[weekday(d)]} </span>{Number(d.slice(8))}
                </span>
                {compact && <button onClick={() => onOpen(null, d)} aria-label={t("plan.addOn", { date: d })}
                  className="hidden rounded px-1 text-xs text-muted-foreground hover:bg-accent group-hover:inline md:inline md:opacity-0 md:group-hover:opacity-100">+</button>}
                {sum && <DaySum workouts={triSum ?? live} narrow mixed={mixed} />}
              </div>
              <div className={cn("min-w-0 flex-1 space-y-1", mixed && list && "@container")}>
                {gone && <AwayMark period={gone} first={firstGone} onOpen={() => onAway(gone, d)} />}
                {races.map((r) => <RaceChip key={r.id} race={r} />)}
                {mixed && list ? (
                  // Beside each other when two columns fit, else under each other; a brick's halves stay together.
                  <div className="flex flex-col gap-y-1 @[29rem]:flex-row @[29rem]:flex-wrap @[29rem]:gap-x-3">
                    {brickGroups(sessions).map((g) => (
                      <div key={g[0].workout.id} className="flex flex-col @[29rem]:flex-row @[29rem]:gap-x-3">
                        {g.map((s) => <div key={s.workout.id} className="relative @[29rem]:w-56 @[29rem]:shrink-0">{s !== g[0] && <BrickLine />}{chip(s)}</div>)}
                      </div>
                    ))}
                  </div>
                ) : sessions.map((s) => <Fragment key={s.workout.id}>{chip(s)}</Fragment>)}
                {acts.filter((a) => !linked.has(a.id)).map((a) => (
                  <ActivityLink key={a.id} id={a.id} hint={{ name: a.name, date: a.date, typeKey: a.typeKey }}
                    className="press block w-fit max-w-full truncate rounded pl-[1.125rem] pr-1 text-xs text-muted-foreground hover:bg-accent"
                    title={t("plan.extraActivity")}>
                    + {mixed ? `${a.isRun ? t("tri.sport.run") : activityTypeName(a.typeKey)} · ${resultText(a, fmt)}`
                      : <>{a.isRun ? fmt.dist(a.distanceM / 1000) : activityTypeName(a.typeKey)}{!compact && ` · ${fmtDuration(a.durationS)}`}</>}
                  </ActivityLink>
                ))}
                {!sessions.length && !acts.length && !races.length && !gone && (
                  <button onClick={() => onOpen(null, d)} className={cn("text-xs text-muted-foreground", compact && "md:hidden")}>+ {t("plan.add")}</button>
                )}
              </div>
              {sum && <DaySum workouts={triSum ?? live} mixed={mixed} />}
              {list && (sessions.length > 0 || acts.length > 0 || races.length > 0 || !!gone) && (
                <button onClick={() => onOpen(null, d)} aria-label={t("plan.addOn", { date: d })}
                  className="-my-1.5 -mr-1.5 flex w-11 shrink-0 items-center justify-center self-stretch text-base text-muted-foreground hover:bg-accent md:rounded-md">+</button>
              )}
            </div>
          );
        })}
      </div>
      </div>
    </Card>
  );
}

function RaceChip({ race }: { race: Race }) {
  const legsText = useLegsText();
  return (
    <Link to={`/plan/races?edit=${race.id}`} className="block truncate rounded bg-signature-soft px-1.5 py-0.5 text-xs font-medium text-signature-foreground hover:underline"
      title={[t("races.openEdit", { name: race.name }), race.legs && legsText(race.legs), race.legs && race.goalSeconds && t("races.goal", { time: fmtClock(race.goalSeconds) })].filter(Boolean).join(" · ")}>⚑ {race.name}</Link>
  );
}

/**
 * The session a "show me" tour points at: the next running workout still to do, one with steps
 * if there is one. Workouts are in date order across the loaded weeks.
 */
const tourPicks = new WeakMap<PlanData, number | null>();
function tourSessionId(data: PlanData): number | null {
  if (!tourPicks.has(data)) {
    const open = data.weeks.flatMap((w) => w.sessions)
      .filter((s) => (s.outcome === "to_do" || s.outcome === "upcoming") && RUN_WORKOUT_TYPES.includes(s.workout.type) && s.workout.type !== "race");
    tourPicks.set(data, (open.find((s) => s.workout.steps) ?? open[0])?.workout.id ?? null);
  }
  return tourPicks.get(data)!;
}

function SessionChip({ s, compact, roomy = false, tourPick, onOpen, why = null, mixed = null }: { s: SessionView; compact: boolean; roomy?: boolean; tourPick: boolean; onOpen: () => void; why?: SessionWhy | null;
  /** Set in a week with more than running: amounts and results in each sport's own numbers, and what a brick's second half follows. */ mixed?: { today: string; first?: Workout } | null }) {
  const fmt = useFmt(), repsLine = useRepsLine();
  const o = mixed && passedBy(s, mixed.today) ? "missed" : s.outcome;
  // An easy run with strides is named by the whole run: "Lugnt · 6 km +4S".
  const strides = stridesOf(s.workout.steps) ? stepsSummaryFor(s.workout.steps, fmt.units) : null;
  const inTitle = strides && !compact;
  const full = mixed ? planText(s.workout, fmt) : workoutText(s.workout, (km) => fmt.dist(km, km % 1 ? 1 : 0));
  // A month's cell is too narrow for "Cykel tröskel · 75 min": the icon says the sport, so the amount leads and the effort goes under it.
  // The gym and other sports keep their name, with the time under it.
  const effort = mixed && compact ? effortOf(s.workout) : null, run = mixed && compact && workoutDiscipline(s.workout) === "run", amount = (effort || run) && planAmount(s.workout, fmt);
  const timed = mixed && compact && !effort && (s.workout.type === "strength" || s.workout.type === "cross");
  const title = [amount || (timed ? workoutName(s.workout) : full), inTitle && strides].filter(Boolean).join(" ");
  const slot = s.workout.slot;
  // Not run: muted, never struck through (docs/decisions/fartlek-sick-mode.md). A pause's sessions read "Pausat · sjuk".
  const struck = o === "dropped" || o === "skipped" || o === "missed";
  const paused = o === "skipped" && PAUSE_SKIPS.includes(s.workout.skipReason ?? "");
  const check = o === "done" ? "text-success" : o === "short" ? "text-warning" : null;
  // The detail line: what the type colour does not say (short, missed or skipped and why, the linked run, the steps).
  const parts: string[] = [];
  if (amount) parts.push(effort ? t(`tri.effort.${effort}`) : workoutName(s.workout));
  if (timed) parts.push(planAmount(s.workout, fmt));
  if (slot && compact) parts.push(slotName(slot));
  if (o === "short") parts.push(t("outcome.short"));
  if (struck) parts.push(paused ? t("pause.outcome") : t(`outcome.${o}`));
  if (struck && s.workout.skipReason) parts.push(skipReason(s.workout.skipReason));
  if (mixed && !s.activity && !struck && mixed.first) parts.push(compact ? afterText(mixed.first) : t("tri.planner.brick", { after: afterText(mixed.first) }));
  if (mixed && s.activity) { if (!compact) parts.push(resultText(s.activity, fmt)); } else if (s.activity) {
    parts.push(s.activity.isRun ? fmt.dist(s.activity.distanceM / 1000) : activityTypeName(s.activity.typeKey));
    if (!compact) parts.push(fmtDuration(s.activity.durationS));
  }
  if (s.stepSummary && s.stepSummary.workJudged > 0) parts.push(t("pva.summary", { in: s.stepSummary.workIn, total: s.stepSummary.workTotal }));
  if (!s.activity && s.workout.steps && !inTitle) parts.push(repsLine(s.workout) ?? t("steps.label"));
  // Why it looks as it does (a VO2 session, a shakeout), while it is still ahead (docs/decisions/fartlek-vo2-intervals.md).
  if (why && !s.activity && !struck && !compact && !mixed?.first) parts.push(t(`plan.why.${why}`));
  if (!compact && s.workout.notes && parts.length === 0) parts.push(s.workout.notes);
  const detail = parts.filter(Boolean).join(" · ");
  return (
    <button draggable onDragStart={(e) => { e.dataTransfer.setData("text/workout", String(s.workout.id)); e.dataTransfer.effectAllowed = "copyMove"; }}
      onClick={onOpen}
      data-tour={tourPick ? "plan-session" : undefined}
      title={mixed && compact ? full : undefined} aria-label={amount ? [full, ...parts].join(", ") : undefined}
      className={cn("press -mx-1.5 grid w-full cursor-grab grid-cols-[1rem_minmax(0,1fr)] items-center gap-x-1.5 rounded px-1.5 py-1 text-left hover:bg-accent active:cursor-grabbing", roomy ? "text-sm" : "text-xs")}>
      <TypeIcon icon={workoutIconKey(s.workout)} className={cn("size-3.5 justify-self-center", mixed && !compact && "mt-[3px] self-start", struck && "opacity-50")} />
      <span className={cn("flex min-w-0 items-baseline gap-2 font-medium", mixed && !compact && "flex-wrap gap-y-0", struck && "text-muted-foreground")}><span className={mixed && !compact ? "min-w-0" : "truncate"}>
        {s.spike && <span className="mr-1 text-warning" title={t(s.spike.assumed ? "plan.spikeAssumed" : "plan.spike", { pct: Math.round(s.spike.pct * 100), ref: fmt.dist(s.spike.refKm) })} aria-label={t(s.spike.assumed ? "plan.spikeAssumed" : "plan.spike", { pct: Math.round(s.spike.pct * 100), ref: fmt.dist(s.spike.refKm) })}>▲</span>}
        {title}</span>
        {slot && !compact && <span className="shrink-0 text-xs font-normal text-muted-foreground">{slotName(slot)}</span>}
      </span>
      {(check || detail) && (<>
        {check ? <Check className={cn("size-3 justify-self-center", check)} label={t(`outcome.${o}`)} /> : <span />}
        {detail && <span className={cn("text-muted-foreground", !(mixed && !compact) && "truncate")}>{detail}</span>}
      </>)}
    </button>
  );
}

/** The line between a brick's two halves: down between the icons, or across when they stand beside each other. */
const BrickLine = () => <span aria-hidden className="pointer-events-none absolute -top-[5px] left-[7px] h-2.5 w-0.5 rounded-full bg-muted-foreground @[29rem]:top-[13px] @[29rem]:-left-[30px] @[29rem]:h-0.5 @[29rem]:w-[22px]" />;

function WorkoutDialog({ workout, date, week, onClose, onSaved }: { workout: Workout | null; date: string; week: WeekSummary; onClose: () => void; /** `parted`: the save took a brick apart. */ onSaved: (parted?: Parted) => void }) {
  const fmt = useFmt();
  const { settings } = useSettings();
  // With the bike or the pool on, the form starts with the sport (sportform.tsx). A ride or swim saved while its sport was on keeps it.
  const own_ = triSports(settings.sports), isSwimrunSession = workout?.type === "cross" && workout.sport === "swimrun";
  const tri = settings.sports.length > 0, had = isSwimrunSession ? "swimrun" as const : workout && effortOf(workout) ? workout.sport as TriSport : null;
  const ownOf = (w: Pick<Workout, "type" | "sport">): TriSport | null => {
    const d = tri ? workoutDiscipline(w) : null;
    return d && d !== "run" && (own_.includes(d) || had === d) ? d : null;
  };
  // The weekday's ride or swim from "Din vecka", unless the day already has one.
  const usual = (s: TriSport) => settings.crossDays.find((c) => c.day === weekday(date) && c.sport === s)?.min ?? null;
  const has = (s: TriSport) => week.sessions.some((x) => x.workout.date === date && x.workout.sport === s && x.workout.status !== "dropped") || week.extras.some((a) => a.date === date && disciplineOf(a.typeKey) === s);
  const habit = workout ? null : own_.find((s) => usual(s) != null && !has(s)) ?? null;
  const [type, setType] = useState<WorkoutType>(workout?.type ?? (habit ? "cross" : "easy"));
  const [dist, setDist] = useState(workout?.distanceKm == null ? "" : ownOf(workout) === "swim" ? String(Math.round(workout.distanceKm * 1000)) : String(fmt.distNum(workout.distanceKm)));
  const [dur, setDur] = useState(workout?.durationMin != null ? String(workout.durationMin) : habit ? String(usual(habit)) : "");
  const [zone2, setZone2] = useState(workout?.zone2 ?? false);
  const [sport, setSport] = useState<CrossSport | null>(workout?.sport ?? habit);
  const [effort, setEffort] = useState<Effort>(workout?.effort ?? "easy");
  const [brickId, setBrickId] = useState<number | null>(workout?.brickOf ?? null);
  const own = ownOf({ type, sport });
  const [course, setCourse] = useState(() => courseDraft(workout?.course, fmt));
  const swimrun = type === "cross" && sport === "swimrun", swimrunCourse = courseOf(course, fmt);
  const [notes, setNotes] = useState(workout?.notes ?? "");
  const [slot, setSlot] = useState<Slot | null>(workout?.slot ?? null);
  const dayLoad = useDayLoad();
  const [day, setDay] = useState(workout?.date ?? date);
  // Same weekday next week, since that is the usual target.
  const [copyTo, setCopyTo] = useState(workout ? addDays(workout.date, 7) : "");
  const [skipReason, setSkipReason] = useState(workout?.skipReason ?? "");
  const [logging, setLogging] = useState(false);
  // A saved session opens for reading; "Redigera" is the second step (a new one goes straight to the form).
  const [editing, setEditing] = useState(!workout);
  const initialSteps = stepsTextFor(workout?.steps ?? null, fmt.units, (workout && workoutDiscipline(workout)) ?? "run");
  const [stepsTxt, setStepsTxt] = useState(initialSteps);
  const parsedSteps = useParsedSteps(stepsTxt, own ?? "run");
  const canHaveSteps = own != null || (RUN_WORKOUT_TYPES.includes(type) && type !== "race");
  // The steps of a ride or swim whose sport is off: not shown, and left as they are.
  const heldSteps = !own && !!had && type === "cross" && sport === workout!.sport;
  const hasSteps = canHaveSteps && !!parsedSteps.steps;
  const session = workout ? week.sessions.find((s) => s.workout.id === workout.id) : undefined;
  // The intervals.icu add-on: a saved, unchanged upcoming workout with steps can be sent to the watch.
  // A new gym session starts at the runner's own length (Settings › gym), so its load is right; it can still be changed.
  const pickType = (v: WorkoutType) => {
    if (!workout && v === "strength" && !dur) setDur(String(settings.gymMin));
    if (!workout && type === "strength" && v !== "strength" && dur === String(settings.gymMin)) setDur("");
    setType(v);
  };
  const watch = useApi<{ connected: boolean; sentIds?: number[] }>("/intervals");
  const todayDate = todayIn(settings.timezone);
  const canSendToWatch = !!(watch.data?.connected && workout?.steps && workout.status === "planned" && canHaveSteps && (!own || effort === workout.effort)
    && workout.date >= todayDate && workout.date <= addDays(todayDate, PUSH_DAYS - 1)
    && stepsTxt === initialSteps && type === workout.type && day === workout.date && notes === (workout.notes ?? ""));
  const weekActs: Activity[] = [...week.sessions.flatMap((s) => (s.activity ? [s.activity] : [])), ...week.extras];

  const weekEnd = addDays(week.weekStart, 6);
  // Another week's day is read on its own, so what is on it shows there too.
  const away = useApi<PlanData>(tri && editing && day && (day < week.weekStart || day > weekEnd) ? `/plan?from=${day}&to=${day}` : null);
  const onDay = [...week.sessions, ...(away.data?.weeks.flatMap((w) => w.sessions) ?? [])].map((s) => s.workout).filter((w, i, all) => w.date === day && all.findIndex((x) => x.id === w.id) === i);
  const firsts = tri && (settings.sports.includes("tri") || workout?.brickOf != null) ? brickFirsts({ id: workout?.id ?? 0, date: day, type, sport, brickOf: workout?.brickOf }, onDay) : [];
  const brick = firsts.find((w) => w.id === brickId) ?? null;

  // A change that takes a brick apart says so on the way out, with what puts it back.
  const pair = workout ? brickOf(week.sessions.map((s) => s.workout), workout.id) : null;
  const apart = useRef<Parted | undefined>(undefined);
  const leave = () => onSaved(apart.current);
  const change = async (body: Record<string, unknown>) => {
    const after = await api<Workout>(`/workouts/${workout!.id}`, { method: "PATCH", body });
    if (!pair || !parts(pair, after)) return;
    const w = workout!;
    // Moved only: only the day goes back, so an amount set beside the steps stays as it was.
    apart.current = { pair, undo: () => api(`/workouts/${w.id}`, { method: "PATCH", body: Object.keys(body).join() === "date" ? { date: w.date } : {
      date: w.date, type: w.type, zone2: w.zone2, sport: w.sport, effort: w.effort ?? null, slot: w.slot ?? null, notes: w.notes, distanceKm: w.distanceKm, durationMin: w.durationMin,
      ...(body.stepsText !== undefined || body.type !== undefined ? { stepsText: initialSteps } : {}),
    } }) };
  };

  const save = useAction(async () => {
    const body: Record<string, unknown> = {
      date: day, type, zone2: type === "long" && zone2, sport: type === "cross" ? sport : null, slot: type === "rest" || brick ? null : slot, notes: notes || null,
      distanceKm: swimrun ? null : tri ? kmIn(dist, own, fmt.fromUser) : dist ? fmt.fromUser(Number(dist.replace(",", "."))) : null, durationMin: dur ? Number(dur) : null,
      ...(tri ? { effort: own || swimrun ? effort : null } : {}),
      // Only the form with the sports has the legs' fields; elsewhere the stored ones are left as they are.
      ...(tri && swimrun ? { course: swimrunCourse.course } : {}),
      // Only when it changed: a link that is hidden while the first half is skipped would be lost by an edit of something else.
      ...(tri && (brick?.id ?? null) !== (workout?.brickOf ?? null) ? { brickOf: brick?.id ?? null } : {}),
    };
    // The server derives the amount from the steps; only send them when they changed or must go.
    if (!heldSteps && (canHaveSteps ? stepsTxt !== initialSteps : !!workout?.steps)) body.stepsText = canHaveSteps ? stepsTxt : "";
    if (workout) await change(body);
    else await api("/workouts", { body });
  }, leave);
  const patch = useAction(change, leave);
  const del = useAction(async () => {
    await api(`/workouts/${workout!.id}`, { method: "DELETE" });
    // The undo of a suggested week puts a session back as it was, with its id.
    if (pair?.first.id === workout!.id) apart.current = { pair, gone: true, undo: () => api("/plan/next-week/undo", { body: { weekStart: week.weekStart, ids: [], restore: [workout] } }) };
  }, leave);
  const copy = useAction(() => api(`/workouts/${workout!.id}/copy`, { body: { date: copyTo } }), leave);
  const err = save.error ?? patch.error ?? del.error ?? copy.error;
  const tomorrow = addDays(date, 1);

  const canLog = !!workout && !!session && !session.activity && workout.type !== "rest" && workout.status === "planned" && workout.date <= todayDate;
  // Logging the session replaces this dialog rather than opening on top of it.
  if (logging && workout) return <ManualLogDialog workout={workout} onClose={() => setLogging(false)} onSaved={leave} />;

  if (workout && !editing) {
    return <WorkoutRead workout={workout} date={date} sent={!!watch.data?.sentIds?.includes(workout.id)} canLog={canLog} canSend={canSendToWatch} activityId={session?.activity?.id} after={pair?.second.id === workout.id ? workoutDiscipline(pair.first) : null} then={pair?.first.id === workout.id ? pair.second : null} outcome={session && (session.activity || (workout.type === "strength" && workout.status === "planned")) ? (
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        {session.activity ? <><OutcomeBadge outcome={session.outcome} /><ActivityLink id={session.activity.id} hint={{ name: session.activity.name, date: session.activity.date, typeKey: session.activity.typeKey }} className="whitespace-nowrap text-primary hover:underline">{t("session.openActivity")} →</ActivityLink></>
          : <Link to={workout.date === todayDate ? `/gym/session?date=${workout.date}` : "/gym/session"} className="inline-flex h-11 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground">{t("gym.start")}</Link>}
      </div>) : undefined} onLog={() => setLogging(true)} onEdit={() => setEditing(true)} onClose={onClose} />;
  }

  // What else is on the day, and what this session does to its load, before it is saved.
  const others = onDay.filter((w) => w.id !== workout?.id && w.status === "planned" && w.type !== "rest");
  const kmTyped = dist ? fmt.fromUser(Number(dist.replace(",", "."))) || null : null, minTyped = Number(dur) || null;
  const mine: PlannedLoadInput = { type, status: "planned", sport, steps: hasSteps ? parsedSteps.steps : null, distanceKm: kmTyped, durationMin: minTyped };
  const what = (w: Workout) => workoutText(w, (km) => fmt.dist(km, km % 1 ? 1 : 0)) + (w.slot ? ` (${slotName(w.slot).toLowerCase()})` : "");
  const slotHint = !others.length ? t("slot.hint") : [
    t("slot.sameDay", { sessions: others.map(what).join(", ") }),
    dayLoad && (hasSteps || kmTyped || minTyped) ? t("slot.loadChange", { from: dayLoad(others), to: dayLoad([...others, mine]) }) : null,
  ].filter(Boolean).join(" ");

  const setDraft = (x: Partial<SessionDraft>) => {
    if (x.type !== undefined) setType(x.type);
    if (x.sport !== undefined) setSport(x.sport);
    if (x.effort !== undefined) setEffort(x.effort);
    if (x.slot !== undefined) setSlot(x.slot);
    if (x.brickId !== undefined) setBrickId(x.brickId);
    if (x.dist !== undefined) setDist(x.dist);
    if (x.dur !== undefined) setDur(x.dur);
    if (x.steps !== undefined) setStepsTxt(x.steps);
    if (x.course !== undefined) setCourse(x.course);
  };
  const dayField = (
    <Field label={t("session.day")} hint={t("session.dayHint")}>
      <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
    </Field>
  );
  const zone2Field = type === "long" && (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={zone2} onChange={(e) => setZone2(e.target.checked)} /> {t("session.zone2")}</label>
  );
  return (
    <Dialog open onClose={onClose} title={workout ? t("session.title") : t("session.new", { date: fmtDay(date) })} className="sm:max-w-2xl">
      <div className="space-y-4">
        {/* Without a watch the run is ticked off by hand, so that comes first (docs/decisions/fartlek-light-mode.md). */}
        {canLog && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
            <span className="text-sm text-muted-foreground">{t("manual.registerHint")}</span>
            <Button className="h-10" onClick={() => setLogging(true)}>{t("manual.register")}</Button>
          </div>
        )}
        {tri ? <>
          {workout && dayField}
          <SportForm draft={{ type, sport, effort, slot, brickId, dist, dur, steps: stepsTxt, course }} set={setDraft} own={own} on={settings.sports} had={had} watch={!!watch.data?.connected} date={day} parsed={parsedSteps}
            others={others} firsts={firsts} brick={brick} gymMin={settings.gymMin} isNew={!workout} usual={usual}>{zone2Field}</SportForm>
          {!workout && dayField}
        </> : <>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-end">
          <Field label={t("session.type")}>
            <TypeChips value={type} types={[...WORKOUT_TYPES]} onChange={pickType} />
            {type === "fartlek" && <p className="text-xs text-muted-foreground">{t("workout.fartlekHint")}</p>}
          </Field>
          {dayField}
        </div>
        {type !== "rest" && <Field label={t("slot.label")} hint={slotHint}><SlotChips value={slot} onChange={setSlot} /></Field>}
        {!hasSteps && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("session.distance", { unit: fmt.unit })}>
              <Input inputMode="decimal" value={dist} onChange={(e) => setDist(e.target.value)} placeholder="10" />
            </Field>
            <Field label={t("session.duration")}>
              <Input inputMode="numeric" value={dur} onChange={(e) => setDur(e.target.value)} placeholder={t("common.optional").toLowerCase()} />
            </Field>
          </div>
        )}
        {canHaveSteps && (
          <div data-tour="session-steps">
            <SessionBuilder text={stepsTxt} onText={setStepsTxt} date={day} type={type}
              onType={setType} runKm={dist ? fmt.fromUser(Number(dist.replace(",", "."))) || null : null} />
          </div>
        )}
        {type === "cross" && (
          <Field label={t("sport.label")} hint={sport === "yoga" ? t("sport.yogaHint") : undefined}>
            <SportChips value={sport} onChange={setSport} />
          </Field>
        )}
        {zone2Field}
        </>}
        <Field label={t("session.notes")} hint={swimrun ? undefined : t(tri ? "tri.planner.notesHint" : "session.notesHint")}>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>

        {workout && session && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="flex items-center gap-2 text-sm">
              <OutcomeBadge outcome={session.outcome} />
              {session.activity
                ? <>
                  <span className="text-muted-foreground">{t("session.counts", { name: session.activity.name, dist: session.activity.isRun ? fmt.dist(session.activity.distanceM / 1000) : fmtDuration(session.activity.durationS), how: t(`matchedBy.${session.match!.matchedBy}`) })}</span>
                  <ActivityLink id={session.activity.id} hint={{ name: session.activity.name, date: session.activity.date, typeKey: session.activity.typeKey }} className="whitespace-nowrap text-primary hover:underline">{t("session.openActivity")} →</ActivityLink>
                </>
                : <span className="text-muted-foreground">{t(tri ? "tri.planner.noneLinked" : "session.noRunLinked")}</span>}
            </div>
            {workout.type === "strength" && workout.status === "planned" && !session.activity && (
              <Link to={workout.date === todayDate ? `/gym/session?date=${workout.date}` : "/gym/session"} className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">{t("gym.start")}</Link>
            )}

            <div className="flex flex-wrap gap-2">
              {workout.status === "planned" ? (
                <>
                  {tomorrow <= weekEnd && !session.activity && (
                    <Button variant="outline" className="h-8 text-xs" onClick={() => patch.run({ date: tomorrow })}>{t("session.moveTomorrow")}</Button>
                  )}
                  <Button variant="outline" className="h-8 text-xs" onClick={() => patch.run({ status: "dropped" })}>{t("session.drop")}</Button>
                  {watch.data && !watch.data.connected && workout.steps && canHaveSteps && workout.date >= todayDate && <WatchAddOnHint className="self-center" />}
                  {canSendToWatch && <ToWatch key={String(watch.data?.sentIds?.includes(workout.id))} inline id={workout.id} sent={!!watch.data?.sentIds?.includes(workout.id)} />}
                </>
              ) : (
                <Button variant="outline" className="h-8 text-xs" onClick={() => patch.run({ status: "planned" })}>{t("session.restore")}</Button>
              )}
            </div>

            {(session.outcome === "missed" || workout.status === "skipped") && (
              <div className="flex items-end gap-2">
                <Field label={t("session.skipReason")} className="flex-1">
                  <Select value={skipReason} onChange={(e) => setSkipReason(e.target.value)}>
                    <option value="">–</option>
                    {SKIP_REASONS.map((r) => <option key={r} value={r}>{t(`skip.${r}`)}</option>)}
                  </Select>
                </Field>
                <Button variant="outline" className="h-10" onClick={() => patch.run(skipReason ? { status: "skipped", skipReason } : { status: "planned" })}>{t("session.saveReason")}</Button>
              </div>
            )}

            {weekActs.length > 0 && (
              <Field label={t(tri ? "tri.planner.which" : "session.whichRun")} hint={t("session.whichRunHint")}>
                <Select
                  value={workout.manualUnlinked ? "__none" : workout.manualActivityId ?? "__auto"}
                  onChange={(e) => {
                    const v = e.target.value;
                    void patch.run(v === "__auto" ? { manualActivityId: null, manualUnlinked: false } : v === "__none" ? { manualUnlinked: true } : { manualActivityId: v });
                  }}>
                  <option value="__auto">{t("session.auto")}</option>
                  <option value="__none">{t("session.none")}</option>
                  {weekActs.map((a) => <option key={a.id} value={a.id}>{fmtDay(a.date)} · {a.name} · {a.isRun ? fmt.dist(a.distanceM / 1000) : activityTypeName(a.typeKey)}</option>)}
                </Select>
              </Field>
            )}

            <div className="flex items-end gap-2">
              <Field label={t("session.copyTo")} className="flex-1"><Input type="date" value={copyTo} onChange={(e) => setCopyTo(e.target.value)} /></Field>
              <BusyButton variant="outline" busy={copy.busy} disabled={!copyTo} onClick={() => copy.run()}>{t("common.copy")}</BusyButton>
            </div>
            <BusyButton variant="danger" className="h-8 text-xs" busy={del.busy} onClick={() => del.run()}>{t("session.delete")}</BusyButton>
          </div>
        )}
        <ErrorText>{err}</ErrorText>
      </div>
      {/* Save stays pinned to the bottom while the sheet scrolls; the session's other actions are above it. */}
      <DialogActions className="justify-start">
        <BusyButton busy={save.busy} disabled={(canHaveSteps && parsedSteps.errors.length > 0) || (tri && swimrun && swimrunCourse.errors.length > 0)} onClick={() => save.run()}>{workout ? t("common.save") : t("session.add")}</BusyButton>
        <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
      </DialogActions>
    </Dialog>
  );
}

function CopyWeekDialog({ weekStart, onClose, onSaved }: { weekStart: string; onClose: () => void; onSaved: () => void }) {
  const [to, setTo] = useState(addDays(weekStart, 7));
  const [count, setCount] = useState("1");
  const save = useAction(() => api("/weeks/copy", { body: { from: weekStart, to, count: Number(count) } }), onSaved);
  return (
    <Dialog open onClose={onClose} title={t("copyWeek.title", { week: weekNumber(weekStart) })}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("copyWeek.count")}><Input type="number" min={1} max={12} value={count} onChange={(e) => setCount(e.target.value)} /></Field>
          <Field label={t("copyWeek.to")}><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <p className="text-xs text-muted-foreground">{t("copyWeek.hint")}</p>
        <div className="flex gap-2">
          <BusyButton busy={save.busy} onClick={() => save.run()}>{t("common.copy")}</BusyButton>
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        </div>
        <ErrorText>{save.error}</ErrorText>
      </div>
    </Dialog>
  );
}

function TargetDialog({ week, onClose, onSaved }: { week: WeekSummary; onClose: () => void; onSaved: () => void }) {
  const fmt = useFmt();
  const [km, setKm] = useState("");
  const [note, setNote] = useState(week.backoff ? "backoff" : "");
  const save = useAction(() => api(`/targets/${week.weekStart}`, { method: "PUT", body: { km: km ? Number(km.replace(",", ".")) : null, note: note || null } }), onSaved);
  return (
    <Dialog open onClose={onClose} title={`${t("plan.target")} · ${t("plan.weekOf", { week: weekNumber(week.weekStart) }).toLowerCase()}`}>
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("target.hint", { dist: fmt.dist(week.plannedKm) })}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("target.weekly", { unit: fmt.unit })}><Input inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} placeholder={String(fmt.distNum(week.targetKm ?? week.plannedKm))} /></Field>
          <Field label={t("target.note")} hint={t("target.noteHint")}><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        <div className="flex gap-2">
          <BusyButton busy={save.busy} onClick={() => save.run()}>{t("common.save")}</BusyButton>
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        </div>
        <ErrorText>{save.error}</ErrorText>
      </div>
    </Dialog>
  );
}

function ClearDialog({ from: f, to: toDate, onClose, onSaved }: { from: string; to: string; onClose: () => void; onSaved: () => void }) {
  const [from, setFrom] = useState(f);
  const [to, setTo] = useState(toDate);
  const [targets, setTargets] = useState(true);
  const [result, setResult] = useState<{ deleted: number; targets: number } | null>(null);
  const clear = useAction(async () => setResult(await api<{ deleted: number; targets: number }>("/plan/clear", { body: { from, to, targets } })));
  return (
    <Dialog open onClose={result ? onSaved : onClose} title={t("clear.title")}>
      {result ? (
        <div className="space-y-3">
          <p className="text-sm">{tn("clear.deleted", result.deleted)}{result.targets ? ` ${tn("clear.andTargets", result.targets)}` : ""}.</p>
          <Button onClick={onSaved}>{t("common.done")}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t("clear.hint")}</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("common.from")}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label={t("common.to")}><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={targets} onChange={(e) => setTargets(e.target.checked)} /> {t("clear.targets")}</label>
          <div className="flex gap-2">
            <BusyButton variant="danger" busy={clear.busy} disabled={!from || !to} onClick={() => clear.run()}>{t("clear.delete")}</BusyButton>
            <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          </div>
          <ErrorText>{clear.error}</ErrorText>
        </div>
      )}
    </Dialog>
  );
}

/** What a cross session is (docs/decisions/fartlek-cross-sports.md); tapping the chosen one again clears it. */
function SportChips({ value, onChange }: { value: CrossSport | null; onChange: (s: CrossSport | null) => void }) {
  const { settings } = useSettings();
  return (
    <div role="radiogroup" aria-label={t("sport.label")} className="flex flex-wrap gap-1.5">
      {CROSS_SPORTS.filter((x) => x !== "swimrun" || value === x || settings.sports.includes(x)).map((x) => (
        <button key={x} type="button" role="radio" aria-checked={value === x} onClick={() => onChange(value === x ? null : x)}
          className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring",
            value === x ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent")}>
          <TypeIcon icon={x} className="size-4" />
          {t(`sport.${x}`)}
        </button>
      ))}
    </div>
  );
}
