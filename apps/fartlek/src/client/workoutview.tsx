import type { ReactNode } from "react";
import { courseSumText } from "./courseform";
import { courseText } from "@/shared/swimrun";
import { Button, Dialog, DialogActions } from "./ui";
import { fmtDay, sportSession, workoutName, workoutWhy } from "./bits";
import { BAND_COLOR, stepRowText, stepsSummaryFor, stepsTextFor } from "./steps";
import { slotName, useDayLoad } from "./slot";
import { useFmt, useSettings } from "./prefs";
import { ToWatch } from "./watch";
import { locale, t, lang } from "./i18n";
import type { Discipline, Workout } from "@/shared/types";
import { isKeySession, workoutDiscipline } from "@/shared/sports";
import { stepRows } from "@/shared/steprows";
import type { ActivityLoad } from "@/shared/load";
import { bandOf } from "@/shared/stepedit";
import { sportIntensity, sportStepS } from "@/shared/sportsteps";
import { flattenSteps, resolveTarget, stridesOf, type StepDef, type StepItem, type StepRefs, type StepTarget } from "@/shared/steps";
import { fmtPlanMin } from "@/shared/format";
import { activityLoad, plannedLoad } from "@/shared/load";
import { statusesOf, verdictOf, type StepMatchResult, type StepResult, type StepStatus } from "@/shared/stepmatch";
import type { Activity } from "@/shared/types";
import { stepName } from "./stepresults";
import { planText, resultText, sessionTitle } from "./plansport";
import { ActivityLink } from "./transitions";
import { useApi } from "./http";

/*
 * A planned session in reading mode (the sheet a session opens in; "Redigera" is the second step):
 * why it is there, its profile, its steps and its numbers. Effort colours are the chart roles from
 * docs/decisions/fartlek-chart-roles.md; coral stays "now/you" and is not used here.
 */

/** How hard a step is, for its bar and dot: 0 easy, 1 steady, 2 hard. */
function effort(target: StepTarget | null): { level: 0 | 1 | 2; color: string } {
  switch (target?.kind) {
    case "threshold": case "pct": case "pace": case "hr": return { level: 2, color: "var(--type-threshold)" };
    case "sub": return { level: 1, color: "var(--type-steady)" };
    case "zone": return target.zone >= 4 ? { level: 2, color: "var(--type-threshold)" } : target.zone === 3 ? { level: 1, color: "var(--type-long)" } : { level: 0, color: "var(--type-easy)" };
    default: return { level: 0, color: "var(--type-easy)" };
  }
}

/** The profile's bars: one per step, a repeat as its work and rest steps in turn; width follows the time or distance. */
export function bars(items: StepItem[]): { w: number; h: number; color: string }[] {
  const one = (s: StepDef) => { const e = effort(s.target); return { w: Math.max(s.min ?? (s.km ?? 1) * 6, 1.5), h: [14, 26, 40][e.level], color: e.color }; };
  return items.flatMap((i) => i.kind === "step" ? [one(i.step)] : Array.from({ length: i.times }, () => [one(i.work), ...(i.rest ? [one(i.rest)] : [])]).flat().slice(0, i.rest ? i.times * 2 - 1 : i.times));
}

type OwnRefs = StepRefs & { sport: "bike" | "swim" };
/** A ride's or a swim's bars: hard is what is hard against FTP or CSS, and standing still is low and grey. */
export function sportBars(items: StepItem[], refs: OwnRefs): { w: number; h: number; color: string }[] {
  const H = { jog: 8, easy: 14, steady: 26, hard: 40, fast: 48 };
  return flattenSteps({ v: 1, items }).map(({ def }) => {
    const band = bandOf(sportIntensity(def.target, refs, refs.sport), def.target, refs.sport);
    return { w: Math.max(sportStepS(def, refs, refs.sport) / 60, 0.5), h: H[band], color: BAND_COLOR[band] };
  });
}

/** Planned load in three words. The cut-offs are planned TSS: an easy hour is under 50, a threshold session about 60, a long run 90+. */
export const LOAD_CUTS = { medium: 50, high: 90 } as const;
export const loadLevel = (load: number): "low" | "medium" | "high" => load >= LOAD_CUTS.high ? "high" : load >= LOAD_CUTS.medium ? "medium" : "low";

type Judged = { status: StepStatus; delta: number | null };

/** One measured value with its mark: a green check in range, a grey arrow near it (still fine), a yellow arrow outside. ↑ is harder than planned. */
function Mark({ v, j, harder, what }: { v: string; j: Judged; harder: boolean; what: string }) {
  const icon = j.status === "in" ? "✓" : j.status === "near" || j.status === "off" ? (harder ? "↑" : "↓") : "";
  const tone = j.status === "in" ? "text-success" : j.status === "off" ? "text-warning" : "text-muted-foreground";
  const word = j.status === "unjudged" ? "" : `, ${t(`session.st.${j.status}`)}${j.status === "near" || j.status === "off" ? `, ${t(harder ? "session.st.harder" : "session.st.easier")}` : ""}`;
  return <span aria-label={`${what} ${v}${word}`} className="justify-self-end font-sans text-[15px] font-semibold tabular-nums whitespace-nowrap">{v}{icon && <span aria-hidden className={`ml-1 text-xs ${tone}`}>{icon}</span>}</span>;
}

export function WorkoutRead({ workout, date, sent, canLog, canSend, outcome, activityId, after, then, onLog, onEdit, onClose }: {
  workout: Workout; date: string; sent: boolean; canLog: boolean; /** Show "send to watch" (connected, within the push window). */ canSend: boolean; /** Where the session stands and the way on (the linked run, starting a gym session), shown above the buttons. */ outcome?: ReactNode; /** The run this session counts for: the sheet then shows how it went against the plan. */ activityId?: string; /** What a brick's second half goes straight after. */ after?: Discipline | null; /** What follows straight on a brick's first half. */ then?: Workout | null; onLog: () => void; /** Without it there is no "Redigera" (Today leaves editing to Plan). */ onEdit?: () => void; onClose: () => void;
}) {
  const fmt = useFmt();
  const key = isKeySession(workout);
  // Beside other sports a run is named as one, and its load is the number the others have.
  const more = useSettings().settings.sports.length > 0, name = more ? sessionTitle(workout) : workoutName(workout);
  const loadText = (n: number) => (more ? String(n) : t(`session.load.${loadLevel(n)}`));
  const items = workout.steps?.items ?? [];
  // A ride or a swim is read against its own FTP or CSS, in watts and per 100 m (docs/decisions/fartlek-triathlon.md).
  const own = sportSession(workout);
  const swimrun = workout.type === "cross" && workout.sport === "swimrun";
  const { data: refs } = useApi<StepRefs>(`/workouts/step-refs?date=${date}${own ? `&sport=${own.sport}` : ""}`);
  const ownRefs: OwnRefs | null = own && refs ? { ...refs, sport: own.sport } : null;
  const text = (i: StepItem) => stepsTextFor({ v: 1, items: [i] }, fmt.units);
  const flat = workout.steps ? flattenSteps(workout.steps) : [];
  // The number a step is run to: its pace window, else its heart-rate band, else nothing to hold ("fritt").
  const goal = (def: StepDef) => {
    if (!refs) return null;
    const r = resolveTarget(def, refs);
    if (r.pace && def.target?.kind !== "easy") return `${fmt.pace(r.pace[0]).split("/")[0]}–${fmt.pace(r.pace[1]).split("/")[0]}`;
    if (r.hr) return t("session.bpm", { hr: r.hrCeiling ? `≤ ${r.hr[1]}` : `${r.hr[0]}–${r.hr[1]}` });
    return t("session.free");
  };
  type Row = { title: string; sub: string | null; goal: string | null; e: ReturnType<typeof effort> };
  const rows: Row[] = own ? (ownRefs && workout.steps ? stepRows(workout.steps, ownRefs, own.sport).map((x) => {
    const { left, right } = stepRowText(x, fmt);
    return { title: left, sub: null, goal: right, e: { level: 0, color: BAND_COLOR[x.band] } };
  }) : []) : items.flatMap((i, n): Row[] => {
    if (i.kind === "step") {
      const role = flat.find((f) => f.item === n)?.role;
      const named = role === "warmup" || role === "cooldown";
      return [{ title: named ? t(`steps.role.${role}`) : text(i), sub: named ? text(i) : null, goal: goal(i.step), e: effort(i.step.target) }];
    }
    const work: Row = { title: text({ ...i, rest: null }), sub: null, goal: goal(i.work), e: effort(i.work.target) };
    return i.rest ? [work, { title: t("session.restBetween"), sub: text({ kind: "step", step: i.rest }), goal: goal(i.rest), e: effort(i.rest.target) }] : [work];
  });
  const { data: done } = useApi<{ activity: Activity; metrics: { load: ActivityLoad }; planned: { match: StepMatchResult | null } | null }>(activityId ? `/activities/${activityId}` : null);
  const match = done?.planned?.match?.ok ? done.planned.match : null;
  const mainCol = own ? (own.sport === "bike" ? `${t("tri.planner.power")} (W)` : `${t("tri.planner.pace")}/100\u00a0m`) : t("session.col.pace");
  const range = (r: StepResult) => [
    r.target.watts && `${r.target.hrCeiling ? "≤ " : `${r.target.watts[0]}–`}${fmt.watts(r.target.watts[1])}`,
    r.target.pace100 && (r.target.hrCeiling ? `≥ ${fmt.pace100(r.target.pace100[0])}` : `${fmt.pace100(r.target.pace100[0]).split("/")[0]}–${fmt.pace100(r.target.pace100[1])}`),
    r.target.pace && `${fmt.pace(r.target.pace[0]).split("/")[0]}–${fmt.pace(r.target.pace[1]).split("/")[0]}`,
    r.target.hr && t("session.hrRange", { r: r.target.hrCeiling ? `≤ ${r.target.hr[1]}` : `${r.target.hr[0]}–${r.target.hr[1]}` }),
  ].filter(Boolean).join(" · ");
  const marks = (r: StepResult) => {
    const s = statusesOf(r), paceV = r.gapPace ?? r.pace;
    if (own) {
      const main = own.sport === "bike" ? s.power ?? s.pace : s.pace, v = own.sport === "bike" ? (r.watts != null ? String(Math.round(r.watts)) : null) : r.pace100 != null ? fmt.pace100(r.pace100).split("/")[0] : null;
      return <>
        <Mark what={mainCol} v={v ?? "–"} j={main} harder={own.sport === "bike" ? (main.delta ?? 0) > 0 : (main.delta ?? 0) < 0} />
        <Mark what={t("session.col.hr")} v={r.hr != null ? String(Math.round(r.hr)) : "–"} j={s.hr} harder={(s.hr.delta ?? 0) > 0} />
      </>;
    }
    return <>
      <Mark what={t("session.col.pace")} v={paceV != null ? fmt.pace(paceV).split("/")[0] : "–"} j={s.pace} harder={(s.pace.delta ?? 0) < 0} />
      <Mark what={t("session.col.hr")} v={r.hr != null ? String(Math.round(r.hr)) : "–"} j={s.hr} harder={(s.hr.delta ?? 0) > 0} />
    </>;
  };
  const grid = "grid grid-cols-[12px_1fr_72px_56px] items-center gap-3 px-4";
  // The colour of an item's own row, for its dot among the results.
  const colorAt = (item: number) => { const x = ownRefs && workout.steps ? stepRows(workout.steps, ownRefs, ownRefs.sport).find((r) => r.item === item) : null; return x ? BAND_COLOR[x.band] : "var(--type-easy)"; };
  const verdict = match ? verdictOf(match) : null;
  const workSteps = match?.steps.filter((r) => r.flat.role === "work") ?? [];
  const dayLoad = useDayLoad();
  const load = swimrun ? dayLoad?.([workout]) ?? 0 : refs && own ? plannedLoad(workout, null, { [own.sport]: { ftp: refs.ftp ?? null, css: refs.css ?? null, hr: refs.thresholdHr } }) : refs && workout.type !== "rest" ? plannedLoad(workout, { id: 0, effectiveDate: date, paceSecPerKm: refs.thresholdPace, hr: refs.thresholdHr }) : 0;
  const why = own ? t(`tri.home.why.${own.sport}.${own.effort}`) : swimrun ? t("swimrun.why") : workoutWhy(workout);
  const stat = (label: string, value: ReactNode) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-sans text-[22px] leading-7 font-bold tabular-nums">{value}</dd></div>;
  const title = [workoutName(workout), items.length ? rows.map((r) => [r.title, r.sub].filter(Boolean).join(" ")).join(", ") : null].filter(Boolean).join(" · ");
  return (
    <Dialog open onClose={onClose} title={<span className="font-serif text-[26px] leading-8 font-medium">{name}</span>} className="sm:max-w-2xl">
      <div className="space-y-4">
        <p className="text-[13px] text-muted-foreground first-letter:uppercase">{fmtDay(date, { weekday: "long", day: "numeric", month: "long" })}{workout.slot && ` · ${slotName(workout.slot).toLowerCase()}`}{after && ` · ${t("tri.planner.brick", { after: t(`tri.planner.after.${after}`) })}`}{key && ` · ${t("home.keySession")}`}</p>
        {verdict ? (
          <section aria-labelledby="why" className="rounded-inset bg-muted px-4 py-3.5">
            <h3 id="why" className={`mb-1 text-[13px] font-semibold ${verdict === "ok" ? "text-success" : verdict === "short" ? "text-muted-foreground" : "text-warning"}`}>{t(`session.verdict.${verdict}.head`, { done: workSteps.filter((r) => r.status !== "missing").length, total: workSteps.length })}</h3>
            <p className="text-[15px] leading-[22px]">{t(own ? `tri.planner.verdict.${verdict}` : `session.verdict.${verdict}.body`)}</p>
          </section>
        ) : (
          <section aria-labelledby="why" className="rounded-inset bg-muted px-4 py-3.5">
            <h3 id="why" className="mb-1 text-[13px] font-semibold text-muted-foreground">{t("session.whyTitle")}</h3>
            <p className="text-[15px] leading-[22px]">{why}</p>
            {after && <p className="mt-2 text-[15px] leading-[22px]">{t(after === "bike" && workoutDiscipline(workout) === "run" ? "tri.planner.brickRun" : "tri.planner.brickOther")}</p>}
            {then && <p className="mt-2 text-[15px] leading-[22px]">{t("tri.planner.then", { session: planText(then, fmt) })}</p>}
          </section>
        )}
        {workout.course && (
          <div>
            <h3 className="mb-1 text-[13px] font-semibold text-muted-foreground">{t("swimrun.legs")}</h3>
            <p className="text-[15px] font-semibold tabular-nums">{courseSumText(workout.course, fmt)}</p>
            {!workout.course.totals && <p className="text-sm tabular-nums text-muted-foreground">{courseText(workout.course, fmt.units, lang === "sv" ? "sv" : "en")}</p>}
          </div>
        )}
        {items.length > 0 && (!own || ownRefs) && (
          <div>
            <div role="img" aria-label={`${t("session.profile")}: ${title}`} className="flex h-14 items-end gap-[3px]">
              {(ownRefs ? sportBars(items, ownRefs) : bars(items)).map((b, n) => {
                if (!match || own) return <div key={n} className="rounded" style={{ flex: b.w, height: b.h, background: b.color }} />;
                // The plan as an outline, what was run as the fill: gone when the step wasn't run, taller when faster, lower when slower.
                const r = match.steps[n], s = r ? statusesOf(r) : null, d = s?.pace.delta ?? 0;
                const h = !r || r.status === "missing" ? 0 : s && s.pace.status === "off" ? (d < 0 ? Math.min(b.h + 8, 56) : Math.max(b.h - 8, 6)) : b.h;
                return <div key={n} className="relative rounded ring-[1.5px] ring-border ring-inset" style={{ flex: b.w, height: b.h }}><div className="absolute inset-x-0 bottom-0 rounded" style={{ height: h, background: b.color }} /></div>;
              })}
            </div>
            {match && !own && match.steps.some((r) => r.status === "missing" || statusesOf(r).pace.status === "off") && (
              <p className="mt-1.5 flex gap-3.5 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: "var(--type-threshold)" }} />{t("session.outcome")}</span>
                <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm ring-[1.5px] ring-border ring-inset" />{t("session.plan")}</span>
              </p>
            )}
          </div>
        )}
        {match && (
          <div>
            <div aria-hidden className={`${grid} pb-1.5 text-xs text-muted-foreground`}><span /><span /><span className={own ? "whitespace-nowrap text-right" : "text-right"}>{mainCol}</span><span className="text-right">{t("session.col.hr")}</span></div>
            <div className="divide-y divide-border overflow-hidden rounded-inset bg-muted">
              {items.map((it, n) => {
                const steps = match.steps.filter((r) => r.flat.item === n && r.flat.role !== "recovery");
                if (!steps.length) return null;
                if (it.kind === "repeat") {
                  const e = own ? { color: colorAt(n) } : effort(it.work.target);
                  return (
                    <section key={n} aria-label={text({ ...it, rest: null })} className="py-2.5">
                      <div className={`${grid} pb-1`}>
                        <span aria-hidden className="size-3 rounded-full" style={{ background: e.color }} />
                        <span className="col-span-3"><span className="block text-[15px] font-semibold">{text({ ...it, rest: null })}</span><span className="block font-sans text-[13px] text-muted-foreground tabular-nums">{[range(steps[0]!), it.rest && `${text({ kind: "step", step: it.rest })} ${t("session.restBetween").toLowerCase()}`].filter(Boolean).join(" · ")}</span></span>
                      </div>
                      {steps.map((r, k) => (
                        <div key={k} className={`${grid} py-1.5`}>
                          <span aria-hidden className="size-1.5 justify-self-center rounded-full bg-border" />
                          <span className="text-[15px] font-medium">{stepName(r)}</span>
                          {marks(r)}
                        </div>
                      ))}
                    </section>
                  );
                }
                const r = steps[0]!;
                return (
                  <div key={n} className={`${grid} py-3`}>
                    <span aria-hidden className="size-3 rounded-full" style={{ background: own ? colorAt(n) : effort(r.flat.def.target).color }} />
                    <span><span className="block text-[15px] font-semibold">{stepName(r)}</span><span className="block font-sans text-[13px] text-muted-foreground tabular-nums">{[text(it), range(r)].filter(Boolean).join(" · ")}</span></span>
                    {marks(r)}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {!match && rows.length > 0 && (
          <ol className="divide-y divide-border overflow-hidden rounded-inset bg-muted">
            {rows.map((r, n) => (
              <li key={n} className="grid grid-cols-[12px_1fr_auto] items-center gap-3 px-4 py-3.5">
                <span aria-hidden className="size-3 rounded-full" style={{ background: r.e.color }} />
                <span><span className="block text-[15px] font-semibold">{r.title}</span>{r.sub && <span className="block text-[13px] text-muted-foreground">{r.sub}</span>}</span>
                {r.goal && <span className="text-right font-sans text-[15px] font-semibold tabular-nums">{r.goal}</span>}
              </li>
            ))}
          </ol>
        )}
        {own ? <OwnStats workout={workout} sport={own.sport} done={done} load={load} stat={stat} /> : done && match ? (() => {
          const a = done.activity;
          const actualLoad = activityLoad(a, refs ? { id: 0, effectiveDate: date, paceSecPerKm: refs.thresholdPace, hr: refs.thresholdHr } : null).load;
          const plan = (v: ReactNode) => <span className="block text-xs font-medium text-muted-foreground">{t("session.planned", { v: v as string })}</span>;
          return (
            <dl className="grid grid-cols-3 gap-2">
              {stat(t("session.distanceShort"), <>{fmt.dist(a.distanceM / 1000)}{workout.distanceKm != null && plan(fmt.dist(workout.distanceKm))}</>)}
              {stat(t("session.duration"), <>{Math.round(a.durationS / 60).toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span>{workout.durationMin != null && plan(workout.durationMin.toLocaleString(locale))}</>)}
              {stat(t("load.title"), <>{loadText(actualLoad)}{load > 0 && plan(loadText(load))}</>)}
            </dl>
          );
        })() : (
          <dl className="grid grid-cols-3 gap-2">
            {workout.distanceKm != null && stat(t("session.distanceShort"), <>{fmt.dist(workout.distanceKm)}</>)}
            {workout.durationMin != null && stat(t("session.duration"), <>{workout.durationMin.toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span></>)}
            {load > 0 && stat(t("load.title"), more ? t("tri.planner.about", { n: load }) : loadText(load))}
          </dl>
        )}
        {workout.notes && <p className="text-sm text-muted-foreground">{workout.notes}</p>}
      </div>
      {done && match ? (
        <ActivityLink id={done.activity.id} hint={{ name: done.activity.name, date: done.activity.date, typeKey: done.activity.typeKey }} className="mt-4 grid grid-cols-[1fr_auto] items-center gap-3 rounded-inset bg-muted px-4 py-3 hover:bg-accent">
          <span><span className="block text-[13px] text-muted-foreground">{t("session.countsAs")}</span><span className="block font-sans text-[15px] font-semibold tabular-nums">{done.activity.name} · {own ? resultText(done.activity, fmt) : fmt.dist(done.activity.distanceM / 1000)}</span></span>
          <span aria-hidden className="text-xl text-muted-foreground">›</span>
        </ActivityLink>
      ) : outcome}
      <DialogActions className="justify-start">
        {done && match ? <>
          <ActivityLink id={done.activity.id} hint={{ name: done.activity.name, date: done.activity.date, typeKey: done.activity.typeKey }} className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground sm:flex-none">{t("session.openActivity")}</ActivityLink>
          {onEdit && <Button variant="outline" className="h-11 px-5" onClick={onEdit}>{t("session.changeRun")}</Button>}
        </> : <>
        {canLog
          ? <Button onClick={onLog}>{t("manual.register")}</Button>
          : canSend ? <ToWatch key={String(sent)} id={workout.id} sent={sent} inline large /> : null}
        {onEdit && <Button variant="outline" className="h-11 px-5" onClick={onEdit}>{t("common.edit")}</Button>}
        </>}
      </DialogActions>
    </Dialog>
  );
}

/** A ride's or a swim's numbers in its own units: the plan, or what was done with the plan under it. */
function OwnStats({ workout: w, sport, done, load, stat }: {
  workout: Workout; sport: "bike" | "swim"; done: { activity: Activity; metrics: { load: ActivityLoad } } | null; load: number; stat: (label: string, value: ReactNode) => ReactNode;
}) {
  const fmt = useFmt();
  const plan = (v: string | null) => v && <span className="block text-xs font-medium text-muted-foreground">{t("session.planned", { v })}</span>;
  const far = (m: number) => (sport === "swim" ? fmt.metres(m) : fmt.dist(m / 1000));
  const a = done?.activity, time = w.durationMin != null ? fmtPlanMin(w.durationMin) : null, dist = w.distanceKm != null ? far(w.distanceKm * 1000) : null;
  const main = !a ? null : sport === "bike" ? (a.avgPower ? stat(t("tri.planner.power"), fmt.watts(a.avgPower)) : null) : a.distanceM > 0 ? stat(t("tri.planner.pace"), fmt.pace100((a.swimS || a.durationS) / (a.distanceM / 100))) : null;
  const distance = (a ? a.distanceM > 0 : dist) && stat(t("session.distanceShort"), a ? <>{far(a.distanceM)}{plan(dist)}</> : dist);
  const duration = (a || time) && stat(t("tri.planner.time"), a ? <>{fmtPlanMin(a.durationS / 60)}{plan(time)}</> : time);
  return (
    <dl className="grid grid-cols-2 gap-x-2 gap-y-3 sm:grid-cols-4">
      {sport === "swim" ? <>{distance}{duration}</> : <>{duration}{distance}</>}
      {main}
      {(a || load > 0) && stat(t("load.title"), a ? <>{done!.metrics.load.load}{load > 0 && plan(String(load))}</> : t("tri.planner.about", { n: load }))}
    </dl>
  );
}

/** Today's session on the Idag card: what it is and why, its profile and numbers, and the way into reading mode. */
export function TodaySession({ workout, sent, onOpen }: { workout: Workout; sent: boolean; onOpen: () => void }) {
  const fmt = useFmt();
  const key = isKeySession(workout);
  const items = workout.steps?.items ?? [];
  const own = sportSession(workout);
  const { data: got } = useApi<StepRefs>(own && items.length ? `/workouts/step-refs?date=${workout.date}&sport=${own.sport}` : null);
  const profile = !own ? bars(items) : got ? sportBars(items, { ...got, sport: own.sport }) : [];
  const summary = stepsSummaryFor(workout.steps, fmt.units);
  // The distance is one of the figures below, so a plain run is named by its type alone.
  const headline = [workoutName(workout), summary].filter(Boolean).join(stridesOf(workout.steps) ? " " : ", ");
  const stat = (label: string, value: ReactNode) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-display text-2xl leading-7 font-bold tabular-nums">{value}</dd></div>;
  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
        <span className="text-muted-foreground">{t("today.session")}{workout.slot && ` · ${slotName(workout.slot).toLowerCase()}`}</span>
        {key && <span className="text-signature-foreground">{t("home.keySession")}</span>}
      </div>
      <div className="space-y-1.5">
        <p className="font-serif text-[28px] leading-8 font-medium text-balance">{headline}</p>
        <p className="text-sm leading-5 text-muted-foreground">{workout.treadmill ? t("next.focus.hillsTreadmill") : own ? t(`tri.home.why.${own.sport}.${own.effort}`) : workoutWhy(workout)}</p>
      </div>
      {profile.length > 0 && (
        <div role="img" aria-label={t("session.profile")} className="flex h-11 items-end gap-[3px]">
          {profile.map((b, n) => <div key={n} className="rounded" style={{ flex: b.w, height: Math.round(b.h * 0.8), background: b.color }} />)}
        </div>
      )}
      <dl className="grid grid-cols-3 gap-2">
        {workout.distanceKm != null && stat(t("session.distanceShort"), <>{own?.sport === "swim" ? fmt.metres(workout.distanceKm * 1000) : fmt.dist(workout.distanceKm)}</>)}
        {workout.durationMin != null && stat(t("session.duration"), <>{workout.durationMin.toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span></>)}
      </dl>
      {/* A plain run has nothing more to show in the sheet, so the button comes only with steps. */}
      {items.length > 0 && <Button className="h-12 w-full" onClick={onOpen}>{t("today.viewSession")}</Button>}
      {sent && <p className="text-center text-[13px] text-success">✓ {t("today.onWatch")}</p>}
    </div>
  );
}
