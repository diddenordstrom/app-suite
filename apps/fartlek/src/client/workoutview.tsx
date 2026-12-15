import type { ReactNode } from "react";
import { Button, Dialog, DialogActions } from "./ui";
import { fmtDay, workoutName } from "./bits";
import { stepsSummaryFor, stepsTextFor } from "./steps";
import { useFmt } from "./prefs";
import { ToWatch } from "./watch";
import { locale, t } from "./i18n";
import { KEY_TYPES, type Workout } from "@/shared/types";
import { flattenSteps, resolveTarget, type StepDef, type StepItem, type StepRefs, type StepTarget } from "@/shared/steps";
import { plannedLoad } from "@/shared/load";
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

export function WorkoutRead({ workout, date, sent, canLog, canSend, outcome, onLog, onEdit, onClose }: {
  workout: Workout; date: string; sent: boolean; canLog: boolean; /** Show "send to watch" (connected, within the push window). */ canSend: boolean; /** Where the session stands and the way on (the linked run, starting a gym session), shown above the buttons. */ outcome?: ReactNode; onLog: () => void; /** Without it there is no "Redigera" (Today leaves editing to Plan). */ onEdit?: () => void; onClose: () => void;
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
  const load = refs && workout.type !== "rest" ? plannedLoad(workout, { id: 0, effectiveDate: date, paceSecPerKm: refs.thresholdPace, hr: refs.thresholdHr }) : 0;
  const why = t(`session.why.${workout.type}`);
  const stat = (label: string, value: ReactNode) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-sans text-[22px] leading-7 font-bold tabular-nums">{value}</dd></div>;
  const title = [workoutName(workout), items.length ? rows.map((r) => [r.title, r.sub].filter(Boolean).join(" ")).join(", ") : null].filter(Boolean).join(" · ");
  return (
    <Dialog open onClose={onClose} title={<span className="font-serif text-[26px] leading-8 font-medium">{workoutName(workout)}</span>} className="sm:max-w-2xl">
      <div className="space-y-4">
        <p className="text-[13px] text-muted-foreground first-letter:uppercase">{fmtDay(date, { weekday: "long", day: "numeric", month: "long" })}{key && ` · ${t("home.keySession")}`}</p>
        <section aria-labelledby="why" className="rounded-inset bg-muted px-4 py-3.5">
          <h3 id="why" className="mb-1 text-[13px] font-semibold text-muted-foreground">{t("session.whyTitle")}</h3>
          <p className="text-[15px] leading-[22px]">{why}</p>
        </section>
        {items.length > 0 && (
          <div role="img" aria-label={`${t("session.profile")}: ${title}`} className="flex h-14 items-end gap-[3px]">
            {bars(items).map((b, n) => <div key={n} className="rounded" style={{ flex: b.w, height: b.h, background: b.color }} />)}
          </div>
        )}
        {rows.length > 0 && (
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
        <dl className="grid grid-cols-3 gap-2">
          {workout.distanceKm != null && stat(t("session.distanceShort"), <>{fmt.dist(workout.distanceKm)}</>)}
          {workout.durationMin != null && stat(t("session.duration"), <>{workout.durationMin.toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span></>)}
          {load > 0 && stat(t("load.title"), t(`session.load.${loadLevel(load)}`))}
        </dl>
        {workout.notes && <p className="text-sm text-muted-foreground">{workout.notes}</p>}
      </div>
      {outcome}
      <DialogActions className="justify-start">
        {canLog
          ? <Button onClick={onLog}>{t("manual.register")}</Button>
          : canSend ? <ToWatch key={String(sent)} id={workout.id} sent={sent} inline large /> : null}
        {onEdit && <Button variant="outline" className="h-11 px-5" onClick={onEdit}>{t("common.edit")}</Button>}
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
  const headline = [workoutName(workout), summary].filter(Boolean).join(", ");
  const stat = (label: string, value: ReactNode) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-display text-2xl leading-7 font-bold tabular-nums">{value}</dd></div>;
  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
        <span className="text-muted-foreground">{t("today.session")}</span>
        {key && <span className="text-signature-foreground">{t("home.keySession")}</span>}
      </div>
      <div className="space-y-1.5">
        <p className="font-serif text-[28px] leading-8 font-medium text-balance">{headline}</p>
        <p className="text-sm leading-5 text-muted-foreground">{t(`session.why.${workout.type}`)}</p>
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
