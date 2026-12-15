import type { ReactNode } from "react";
import { Button, Dialog, DialogActions } from "./ui";
import { fmtDay, workoutName } from "./bits";
import { stepsSummaryFor, stepsTextFor } from "./steps";
import { useFmt } from "./prefs";
import { ToWatch } from "./watch";
import { locale, t } from "./i18n";
import { KEY_TYPES, type Workout } from "@/shared/types";
import type { StepDef, StepItem, StepTarget } from "@/shared/steps";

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

export function WorkoutRead({ workout, date, sent, canLog, canSend, outcome, onLog, onEdit, onClose }: {
  workout: Workout; date: string; sent: boolean; canLog: boolean; /** Show "send to watch" (connected, within the push window). */ canSend: boolean; /** Where the session stands and the way on (the linked run, starting a gym session), shown above the buttons. */ outcome?: ReactNode; onLog: () => void; /** Without it there is no "Redigera" (Today leaves editing to Plan). */ onEdit?: () => void; onClose: () => void;
}) {
  const fmt = useFmt();
  const key = KEY_TYPES.includes(workout.type);
  const items = workout.steps?.items ?? [];
  const rows = items.map((i) => ({ i, text: stepsTextFor({ v: 1, items: [i] }, fmt.units), e: effort((i.kind === "step" ? i.step : i.work).target) }));
  const why = t(`session.why.${workout.type}`);
  const stat = (label: string, value: ReactNode) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-sans text-[22px] leading-7 font-bold tabular-nums">{value}</dd></div>;
  const title = [workoutName(workout), items.length ? rows.map((r) => r.text).join(", ") : null].filter(Boolean).join(" · ");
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
              <li key={n} className="grid grid-cols-[12px_1fr] items-center gap-3 px-4 py-3.5">
                <span aria-hidden className="size-3 rounded-full" style={{ background: r.e.color }} />
                <span className="text-[15px] font-semibold">{r.text}</span>
              </li>
            ))}
          </ol>
        )}
        <dl className="grid grid-cols-3 gap-2">
          {workout.distanceKm != null && stat(t("session.distanceShort"), <>{fmt.dist(workout.distanceKm)}</>)}
          {workout.durationMin != null && stat(t("session.duration"), <>{workout.durationMin.toLocaleString(locale)} <span className="text-[13px] font-medium text-muted-foreground">{t("today.minutes", { min: "" }).trim()}</span></>)}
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
