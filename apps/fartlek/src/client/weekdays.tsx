import { useId, useState, type ReactNode } from "react";
import { t, WEEKDAY_LONG, WEEKDAY_SHORT } from "./i18n";
import { Input, Select, cn } from "./ui";
import { GYM_MINS, type CrossDay, type GymMin, type Settings } from "@/shared/types";

/*
 * The runner's week in one place (docs/decisions/fartlek-gym-cross-days.md): each weekday is a rest day, a run day, the
 * long-run day, a gym day or a cross-training day with its minutes. Asked as three questions (run days, long run, other training). Used by Skapa block's second step and the settings
 * page; it edits the settings that hold it (runDays, longRunDay, qualityDay, gymDays, crossDays).
 */

export type WeekDays = Pick<Settings, "runDays" | "longRunDay" | "qualityDay" | "gymDays" | "crossDays" | "gymMin" | "doubles">;
type Role = "rest" | "run" | "long" | "gym" | "cross";
const CROSS_MIN = 45;

/** The weekdays in the runner's week order, 0 = Sunday. */
export const weekOrder = (start: Settings["weekStart"]) => (start === "sunday" ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0]);

export function roleOf(v: WeekDays, d: number): Role {
  if (d === v.longRunDay) return "long";
  if (v.gymDays.includes(d)) return "gym";
  if (v.crossDays.some((c) => c.day === d)) return "cross";
  return v.runDays.includes(d) ? "run" : "rest";
}

/**
 * The week with day `d` set to `role`. There is always one long-run day: picking it on another day makes the old one a
 * run day, and giving the long-run day another role moves the long run to the last run day of the week (refused without one).
 */
export function withRole(v: WeekDays, d: number, role: Role, order: number[]): WeekDays | null {
  const roles = new Map(order.map((x) => [x, roleOf(v, x)]));
  const mins = new Map(v.crossDays.map((c) => [c.day, c.min]));
  if (role === "long") { roles.set(v.longRunDay, "run"); roles.set(d, "long"); }
  else {
    roles.set(d, role);
    if (d === v.longRunDay) {
      const to = [...order].reverse().find((x) => roles.get(x) === "run");
      if (to == null) return null;
      roles.set(to, "long");
    }
  }
  const is = (r: Role) => order.filter((x) => roles.get(x) === r);
  const long = is("long")[0];
  return {
    doubles: v.doubles, gymMin: v.gymMin,
    runDays: [...is("run"), ...is("long")].sort(),
    longRunDay: long,
    // The quality day stays only while it is a run day other than the long run's; else Fartlek picks again.
    qualityDay: v.qualityDay != null && roles.get(v.qualityDay) === "run" ? v.qualityDay : null,
    gymDays: is("gym").sort(),
    crossDays: is("cross").sort((a, b) => a - b).map((x): CrossDay => ({ day: x, min: mins.get(x) ?? CROSS_MIN })),
  };
}

/**
 * Day `d` turned on or off for `role` ("run" covers the long-run day too). Off makes the day a rest day; turning off
 * the long-run day moves the long run to the last run day left (null without one). A day that already holds another
 * role can't be picked: the week asks for each day once (docs/decisions/fartlek-gym-cross-days.md).
 */
export function toggleDay(v: WeekDays, d: number, role: "run" | "gym" | "cross", order: number[]): WeekDays | null {
  const now = roleOf(v, d);
  const has = role === "run" ? now === "run" || now === "long" : now === role;
  if (has) return withRole(v, d, "rest", order);
  return now === "rest" ? withRole(v, d, role, order) : null;
}

function DayChip({ d, on, next, onChange, label, title }: { d: number; on: boolean; next: WeekDays | null; onChange: (v: WeekDays) => void; label: string; title?: string }) {
  return (
    <button type="button" aria-pressed={on} aria-label={`${label}: ${WEEKDAY_LONG[d]}`} disabled={!next} title={title} onClick={() => next && onChange(next)}
      className={cn("flex aspect-square w-full max-w-11 items-center justify-center rounded-full text-sm font-semibold capitalize transition-colors",
        on ? "bg-primary text-primary-foreground" : "border border-border text-foreground hover:bg-muted",
        !next && !on && "cursor-not-allowed border-dashed text-muted-foreground opacity-50")}>
      {WEEKDAY_SHORT[d].replace(".", "").slice(0, 3)}
    </button>
  );
}

/**
 * The week as short questions (decided 2026-12-15): which days you run and gym and cross-training days, then which run
 * day is the long run, on a screen of its own where the week is asked in steps. Each day is picked once; a day taken by one question shows dashed in the others.
 */
/**
 * `part`: the whole week (settings: one row per question with its answer, one open at a time), or one screen of it, the days or the long run (Skapa block, the start wizard). `quality`: ask for the
 * quality day beside the long run (off in the start wizard, which asks as little as it can; Fartlek picks there).
 */
export function WeekDaysEditor({ value, onChange, weekStart, part = "all", quality = true }: { value: WeekDays; onChange: (v: WeekDays) => void; weekStart: Settings["weekStart"]; part?: "all" | "days" | "long"; quality?: boolean }) {
  const order = weekOrder(weekStart);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const uid = useId();
  const fold = (key: string, title: string, answer: string, body: ReactNode, keep = false) => (
    <Fold id={`${uid}-${key}`} title={title} value={answer} open={keep || openRow === key} onToggle={() => setOpenRow(openRow === key ? null : key)}>{body}</Fold>
  );
  const setMin = (d: number, min: number) => onChange({ ...value, crossDays: value.crossDays.map((c) => (c.day === d ? { ...c, min } : c)) });
  const taken = (d: number) => { const r = roleOf(value, d); return r === "rest" ? undefined : t("wd.taken", { role: t(`wd.${r}`).toLowerCase() }); };
  const row = (role: "run" | "gym" | "cross", label: string) => (
    <div className="grid max-w-[22rem] grid-cols-7 gap-1 sm:gap-2">
      {order.map((d) => {
        const r = roleOf(value, d);
        const on = role === "run" ? r === "run" || r === "long" : r === role;
        const next = toggleDay(value, d, role, order);
        return <DayChip key={d} d={d} on={on} next={next} onChange={onChange} label={label}
          title={on ? (next ? undefined : t("wd.needRun")) : next ? undefined : taken(d)} />;
      })}
    </div>
  );
  const runs = order.filter((d) => value.runDays.includes(d));
  // Each question's controls, without its heading: under headings here, under rows on the settings page.
  const runDays = <>{row("run", t("wd.run"))}<p className="text-xs text-muted-foreground">{t("wd.runCount", { n: runs.length })}</p></>;
  const long = (
    <div role="radiogroup" aria-label={t("wd.long")} className="flex flex-wrap gap-1.5 sm:gap-2">
      {runs.map((d) => <Pill key={d} on={d === value.longRunDay} onPick={() => onChange(withRole(value, d, "long", order)!)}>{dayShort(d)}</Pill>)}
    </div>
  );
  // The quality day (docs/decisions/fartlek-block-planner.md): beside the long-run day, a run day other than it, or Fartlek picks.
  const qualityDay = quality && runs.length > 1 && (
    <>
      <div role="radiogroup" aria-label={t("wd.quality")} className="flex flex-wrap gap-1.5 sm:gap-2">
        {[...runs.filter((d) => d !== value.longRunDay), null].map((d) => (
          <Pill key={d ?? "auto"} on={d === value.qualityDay} onPick={() => onChange({ ...value, qualityDay: d })}>{d == null ? t("wd.qualityAuto") : dayShort(d)}</Pill>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("wd.qualityHint")}</p>
    </>
  );
  const gym = <>{row("gym", t("wd.gym"))}{value.gymDays.length > 0 && <GymMinPicker value={value.gymMin} onChange={(gymMin) => onChange({ ...value, gymMin })} />}</>;
  const crossDays = order.flatMap((d) => value.crossDays.filter((c) => c.day === d));
  const cross = (
    <>
      {row("cross", t("wd.crossLong"))}
      {crossDays.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
          {crossDays.map((c) => (
            <label key={c.day} className="flex items-center gap-2 text-sm">
              <span className="capitalize">{dayShort(c.day)}</span>
              <Input type="number" inputMode="numeric" min={5} max={600} step={15} className="h-9 w-20" aria-label={t("wd.min", { day: WEEKDAY_LONG[c.day].toLowerCase() })}
                value={Number.isFinite(c.min) ? c.min : ""} onChange={(e) => setMin(c.day, e.target.value === "" ? NaN : Math.round(Number(e.target.value)))} />
              <span className="text-muted-foreground">min</span>
            </label>
          ))}
        </div>
      )}
    </>
  );
  const otherHint = <p className="text-xs text-muted-foreground">{t("wd.otherHint")}</p>;
  // Doubles only make sense with a gym day (docs/decisions/fartlek-gym-cross-days.md).
  const doubles = value.gymDays.length > 0 && (
    <>
      <Select className="h-9 w-full min-w-0 max-w-full" aria-label={t("wd.doubles")} value={value.doubles} onChange={(e) => onChange({ ...value, doubles: e.target.value as WeekDays["doubles"] })}>
        {(["off", "gym", ...(value.crossDays.length ? ["all"] : []), "runs"] as WeekDays["doubles"][]).map((m) => <option key={m} value={m}>{t(`wd.doubles.${m}`)}</option>)}
      </Select>
      <p className="text-xs text-muted-foreground">{t("wd.doublesHint")}</p>
    </>
  );

  if (part === "all") {
    const days = (ds: number[]) => ds.map(dayShort).join(" ") || t("wd.none");
    const gyms = order.filter((d) => value.gymDays.includes(d));
    return (
      <div className="divide-y divide-border rounded-md border border-border">
        {fold("run", t("wd.runDays"), days(runs), runDays)}
        {fold("long", t("wd.long"), dayShort(value.longRunDay), long)}
        {qualityDay && fold("quality", t("wd.quality"), value.qualityDay == null ? t("wd.qualityAuto") : dayShort(value.qualityDay), qualityDay)}
        {fold("gym", t("wd.gym"), gyms.length ? `${days(gyms)} · ${value.gymMin} min` : t("wd.none"), <>{gym}{otherHint}</>)}
        {/* Minutes that can't be saved keep their row open, so the greyed-out Save has its reason on screen. */}
        {fold("cross", t("wd.crossRow"), crossDays.length ? `${crossDays.map((c) => `${dayShort(c.day)} ${Number.isFinite(c.min) ? c.min : "–"}`).join(", ")}\u00a0min` : t("wd.none"), <>{cross}{otherHint}</>, !weekDaysValid(value))}
        {doubles && fold("doubles", t("wd.doublesRow"), t(`wd.doublesShort.${value.doubles}`), <><p className="text-sm">{t("wd.doubles")}</p>{doubles}</>)}
      </div>
    );
  }
  const heading = "text-sm font-semibold";
  return (
    <div className="space-y-5" role="group" aria-label={t("wd.title")}>
      {part === "days" && <>
        <fieldset className="space-y-2"><legend className={heading}>{t("wd.runDays")}</legend>{runDays}</fieldset>
        <fieldset className="space-y-3">
          <legend className={heading}>{t("wd.other")}</legend>
          <div className="space-y-2"><p className="text-sm">{t("wd.gym")}</p>{gym}</div>
          <div className="space-y-2"><p className="text-sm">{t("wd.crossLong")}</p>{cross}</div>
          {otherHint}
        </fieldset>
        {doubles && <div className="space-y-1 text-sm"><p className="font-medium">{t("wd.doubles")}</p>{doubles}</div>}
      </>}
      {part === "long" && <>
        <fieldset><legend className="sr-only">{t("wd.long")}</legend>{long}</fieldset>
        {qualityDay && <fieldset className="space-y-2"><legend className={heading}>{t("wd.quality")}</legend>{qualityDay}</fieldset>}
      </>}
    </div>
  );
}

const dayShort = (d: number) => { const s = WEEKDAY_SHORT[d].replace(".", "").slice(0, 3); return s.charAt(0).toUpperCase() + s.slice(1); };

function Pill({ on, onPick, children }: { on: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={() => !on && onPick()}
      className={cn("h-11 rounded-full px-4 text-sm font-semibold transition-colors", on ? "bg-primary text-primary-foreground" : "border border-border text-foreground hover:bg-muted")}>
      {children}
    </button>
  );
}

/** A question folded to its answer; a tap opens its controls. */
function Fold({ id, title, value, open, onToggle, children }: { id: string; title: string; value: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onToggle} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-accent">
        <span className="shrink-0 font-medium">{title}</span>
        <span className="min-w-0 flex-1 text-right text-muted-foreground">{value}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-4.5 shrink-0 text-muted-foreground"><path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></svg>
      </button>
      {open && <div id={id} role="group" aria-label={title} className="space-y-2 px-3 pt-1 pb-4">{children}</div>}
    </div>
  );
}

/** How long the runner's gym sessions are: the planner's gym sessions get it, and their load follows. */
export function GymMinPicker({ value, onChange }: { value: GymMin; onChange: (m: GymMin) => void }) {
  return (
    <div className="space-y-1.5 pt-1">
      <p className="text-sm" id="gym-min">{t("wd.gymMin")}</p>
      <div role="radiogroup" aria-labelledby="gym-min" className="flex flex-wrap gap-1.5 sm:gap-2">
        {GYM_MINS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === value} onClick={() => m !== value && onChange(m)}
            className={cn("h-11 rounded-full px-4 text-sm font-semibold transition-colors", m === value ? "bg-primary text-primary-foreground" : "border border-border text-foreground hover:bg-muted")}>{m} min</button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("wd.gymMinHint")}</p>
    </div>
  );
}

/** Minutes are whole numbers from 5 to 600. */
export const weekDaysValid = (v: WeekDays) => v.crossDays.every((c) => Number.isInteger(c.min) && c.min >= 5 && c.min <= 600);

/** A gym day right before the long run, for a note (the long run stays where it is). */
export const gymBeforeLong = (v: WeekDays) => v.gymDays.find((d) => (d + 1) % 7 === v.longRunDay);
