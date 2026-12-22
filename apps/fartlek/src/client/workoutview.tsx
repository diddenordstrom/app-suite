import type { ReactNode } from "react";
import { Button, Dialog, DialogActions } from "./ui";
import { fmtDay, workoutName, workoutWhy } from "./bits";
import { stepsSummaryFor, stepsTextFor } from "./steps";
import { slotName } from "./slot";
import { useFmt } from "./prefs";
import { ToWatch } from "./watch";
import { locale, t } from "./i18n";
import { KEY_TYPES, type Workout } from "@/shared/types";
import { flattenSteps, resolveTarget, stridesOf, type StepDef, type StepItem, type StepRefs, type StepTarget } from "@/shared/steps";
import { activityLoad, plannedLoad } from "@/shared/load";
import { statusesOf, verdictOf, type StepMatchResult, type StepResult, type StepStatus } from "@/shared/stepmatch";
import type { Activity } from "@/shared/types";
import { stepName } from "./stepresults";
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

export function WorkoutRead({ workout, date, sent, canLog, canSend, outcome, activityId, onLog, onEdit, onClose }: {
  workout: Workout; date: string; sent: boolean; canLog: boolean; /** Show "send to watch" (connected, within the push window). */ canSend: boolean; /** Where the session stands and the way on (the linked run, starting a gym session), shown above the buttons. */ outcome?: ReactNode; /** The run this session counts for: the sheet then shows how it went against the plan. */ activityId?: string; onLog: () => void; /** Without it there is no "Redigera" (Today leaves editing to Plan). */ onEdit?: () => void; onClose: () => void;
}) {
  const fmt = useFmt();
  const key = KEY_TYPES.includes(workout.type);
  const items = workout.steps?.items ?? [];
  const { data: refs } = useApi<StepRefs>(`/workouts/step-refs?date=${date}`);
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
  const rows: Row[] = items.flatMap((i, n): Row[] => {
    if (i.kind === "step") {
      const role = flat.find((f) => f.item === n)?.role;
      const named = role === "warmup" || role === "cooldown";
      return [{ title: named ? t(`steps.role.${role}`) : text(i), sub: named ? text(i) : null, goal: goal(i.step), e: effort(i.step.target) }];
    }
    const work: Row = { title: text({ ...i, rest: null }), sub: null, goal: goal(i.work), e: effort(i.work.target) };
    return i.rest ? [work, { title: t("session.restBetween"), sub: text({ kind: "step", step: i.rest }), goal: goal(i.rest), e: effort(i.rest.target) }] : [work];
  });
  const { data: done } = useApi<{ activity: Activity; planned: { match: StepMatchResult | null } | null }>(activityId ? `/activities/${activityId}` : null);
  const match = done?.planned?.match?.ok ? done.planned.match : null;
  const range = (r: StepResult) => [
    r.target.pace && `${fmt.pace(r.target.pace[0]).split("/")[0]}–${fmt.pace(r.target.pace[1]).split("/")[0]}`,
    r.target.hr && t("session.hrRange", { r: r.target.hrCeiling ? `≤ ${r.target.hr[1]}` : `${r.target.hr[0]}–${r.target.hr[1]}` }),
  ].filter(Boolean).join(" · ");
  const marks = (r: StepResult) => {
    const s = statusesOf(r), paceV = r.gapPace ?? r.pace;
    return <>
      <Mark what={t("session.col.pace")} v={paceV != null ? fmt.pace(paceV).split("/")[0] : "–"} j={s.pace} harder={(s.pace.delta ?? 0) < 0} />
      <Mark what={t("session.col.hr")} v={r.hr != null ? String(Math.round(r.hr)) : "–"} j={s.hr} harder={(s.hr.delta ?? 0) > 0} />
    </>;
  };
  const grid = "grid grid-cols-[12px_1fr_72px_56px] items-center gap-3 px-4";
  const verdict = match ? verdictOf(match) : null;
  const workSteps = match?.steps.filter((r) => r.flat.role === "work") ?? [];
  const load = refs && workout.type !== "rest" ? plannedLoad(workout, { id: 0, effectiveDate: date, paceSecPerKm: refs.thresholdPace, hr: refs.thresholdHr }) : 0;
  const why = workoutWhy(workout);
  const stat = (label: string, value: ReactNode) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-sans text-[22px] leading-7 font-bold tabular-nums">{value}</dd></div>;
  const title = [workoutName(workout), items.length ? rows.map((r) => [r.title, r.sub].filter(Boolean).join(" ")).join(", ") : null].filter(Boolean).join(" · ");
  return (
    <Dialog open onClose={onClose} title={<span className="font-serif text-[26px] leading-8 font-medium">{workoutName(workout)}</span>} className="sm:max-w-2xl">
      <div className="space-y-4">
        <p className="text-[13px] text-muted-foreground first-letter:uppercase">{fmtDay(date, { weekday: "long", day: "numeric", month: "long" })}{workout.slot && ` · ${slotName(workout.slot).toLowerCase()}`}{key && ` · ${t("home.keySession")}`}</p>
        {verdict ? (
          <section aria-labelledby="why" className="rounded-inset bg-muted px-4 py-3.5">
            <h3 id="why" className={`mb-1 text-[13px] font-semibold ${verdict === "ok" ? "text-success" : verdict === "short" ? "text-muted-foreground" : "text-warning"}`}>{t(`session.verdict.${verdict}.head`, { done: workSteps.filter((r) => r.status !== "missing").length, total: workSteps.length })}</h3>
            <p className="text-[15px] leading-[22px]">{t(`session.verdict.${verdict}.body`)}</p>
          </section>
        ) : (
          <section aria-labelledby="why" className="rounded-inset bg-muted px-4 py-3.5">
            <h3 id="why" className="mb-1 text-[13px] font-semibold text-muted-foreground">{t("session.whyTitle")}</h3>
            <p className="text-[15px] leading-[22px]">{why}</p>
          </section>
        )}
        {items.length > 0 && (
          <div>
            <div role="img" aria-label={`${t("session.profile")}: ${title}`} className="flex h-14 items-end gap-[3px]">
              {bars(items).map((b, n) => {
                if (!match) return <div key={n} className="rounded" style={{ flex: b.w, height: b.h, background: b.color }} />;
                // The plan as an outline, what was run as the fill: gone when the step wasn't run, taller when faster, lower when slower.
                const r = match.steps[n], s = r ? statusesOf(r) : null, d = s?.pace.delta ?? 0;
                const h = !r || r.status === "missing" ? 0 : s && s.pace.status === "off" ? (d < 0 ? Math.min(b.h + 8, 56) : Math.max(b.h - 8, 6)) : b.h;
                return <div key={n} className="relative rounded ring-[1.5px] ring-border ring-inset" style={{ flex: b.w, height: b.h }}><div className="absolute inset-x-0 bottom-0 rounded" style={{ height: h, background: b.color }} /></div>;
              })}
            </div>
            {match && match.steps.some((r) => r.status === "missing" || statusesOf(r).pace.status === "off") && (
              <p className="mt-1.5 flex gap-3.5 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: "var(--type-threshold)" }} />{t("session.outcome")}</span>
                <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm ring-[1.5px] ring-border ring-inset" />{t("session.plan")}</span>
              </p>
            )}
          </div>
        )}
        {match && (
          <div>
            <div aria-hidden className={`${grid} pb-1.5 text-xs text-muted-foreground`}><span /><span /><span className="text-right">{t("session.col.pace")}</span><span className="text-right">{t("session.col.hr")}</span></div>
            <div className="divide-y divide-border overflow-hidden rounded-inset bg-muted">
              {items.map((it, n) => {
                const steps = match.steps.filter((r) => r.flat.item === n && r.flat.role !== "recovery");
                if (!steps.length) return null;
                if (it.kind === "repeat") {
                  const e = effort(it.work.target);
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
                    <span aria-hidden className="size-3 rounded-full" style={{ background: effort(r.flat.def.target).color }} />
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
        {done && match ? (() => {
          const a = done.activity;
          const actualLoad = activityLoad(a, refs ? { id: 0, effectiveDate: date, paceSecPerKm: refs.thresholdPace, hr: refs.thresholdHr } : null).load;
          const plan = (v: ReactNode) => <span className="block text-xs font-medium text-muted-foreground">{t("session.planned", { v: v as string })}</span>;
          return (
            <dl className="grid grid-cols-3 gap-2">
              {stat(t("session.distanceShort"), <>{fmt.dist(a.distanceM / 1000)}{workout.distanceKm != null && plan(fmt.dist(workout.distanceKm))}</>)}
              {stat(t("session.duration"), <>{Math.round(a.durationS / 60).toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span>{workout.durationMin != null && plan(workout.durationMin.toLocaleString(locale))}</>)}
              {stat(t("load.title"), <>{t(`session.load.${loadLevel(actualLoad)}`)}{load > 0 && plan(t(`session.load.${loadLevel(load)}`))}</>)}
            </dl>
          );
        })() : (
          <dl className="grid grid-cols-3 gap-2">
            {workout.distanceKm != null && stat(t("session.distanceShort"), <>{fmt.dist(workout.distanceKm)}</>)}
            {workout.durationMin != null && stat(t("session.duration"), <>{workout.durationMin.toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span></>)}
            {load > 0 && stat(t("load.title"), t(`session.load.${loadLevel(load)}`))}
          </dl>
        )}
        {workout.notes && <p className="text-sm text-muted-foreground">{workout.notes}</p>}
      </div>
      {done && match ? (
        <ActivityLink id={done.activity.id} hint={{ name: done.activity.name, date: done.activity.date, typeKey: done.activity.typeKey }} className="mt-4 grid grid-cols-[1fr_auto] items-center gap-3 rounded-inset bg-muted px-4 py-3 hover:bg-accent">
          <span><span className="block text-[13px] text-muted-foreground">{t("session.countsAs")}</span><span className="block font-sans text-[15px] font-semibold tabular-nums">{done.activity.name} · {fmt.dist(done.activity.distanceM / 1000)}</span></span>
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

/** Today's session on the Idag card: what it is and why, its profile and numbers, and the way into reading mode. */
export function TodaySession({ workout, sent, onOpen }: { workout: Workout; sent: boolean; onOpen: () => void }) {
  const fmt = useFmt();
  const key = KEY_TYPES.includes(workout.type);
  const items = workout.steps?.items ?? [];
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
        <p className="text-sm leading-5 text-muted-foreground">{workout.treadmill ? t("next.focus.hillsTreadmill") : workoutWhy(workout)}</p>
      </div>
      {items.length > 0 && (
        <div role="img" aria-label={t("session.profile")} className="flex h-11 items-end gap-[3px]">
          {bars(items).map((b, n) => <div key={n} className="rounded" style={{ flex: b.w, height: Math.round(b.h * 0.8), background: b.color }} />)}
        </div>
      )}
      <dl className="grid grid-cols-3 gap-2">
        {workout.distanceKm != null && stat(t("session.distanceShort"), <>{fmt.dist(workout.distanceKm)}</>)}
        {workout.durationMin != null && stat(t("session.duration"), <>{workout.durationMin.toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span></>)}
      </dl>
      {/* A plain run has nothing more to show in the sheet, so the button comes only with steps. */}
      {items.length > 0 && <Button className="h-12 w-full" onClick={onOpen}>{t("today.viewSession")}</Button>}
      {sent && <p className="text-center text-[13px] text-success">✓ {t("today.onWatch")}</p>}
    </div>
  );
}
