import { useState, type ReactNode } from "react";
import { CourseFields, courseDraft, courseOf, courseSumText, type CourseDraft } from "./courseform";
import { usePlanThresholds } from "./slot";
import { plannedSwimrunLoad } from "@/shared/load";
import { refsThreshold } from "@/shared/stepedit";
import { Button, Field, FieldGroup, Input, cn } from "./ui";
import { TypeIcon, type IconKey } from "./typeicon";
import { sportName } from "./sport";
import { Note, planText } from "./plansport";
import { SlotChips, slotName, useDayLoad, usePlanRefs } from "./slot";
import { SessionBuilder } from "./sessionbuilder";
import { SportStepRows } from "./steps";
import { api, useApi } from "./http";
import { useFmt } from "./prefs";
import { t } from "./i18n";
import { loadStory } from "@/shared/plannerview";
import { plannedLoad, type PlannedLoadInput } from "@/shared/load";
import { workoutDiscipline } from "@/shared/sports";
import { plannedSecs } from "@/shared/sportweek";
import { plannedFromSteps, stepTotals, type StepRefs } from "@/shared/steps";
import type { ParsedSteps } from "@/shared/steps";
import { CROSS_SPORTS, EFFORTS, TRI_SPORTS, type CrossSport, type Discipline, type Effort, type SportChoice, type TriSport, type Workout, type WorkoutType, type Course } from "@/shared/types";
import type { Slot } from "@/shared/slot";

/*
 * The session form when the bike or the pool is on (docs/decisions/fartlek-triathlon.md): the sport first, then what kind of session,
 * its amount in the sport's own unit, and steps when wanted. Without other sports on, the plan's dialog is the one it always was.
 */

/** What the runner is planning; amounts are the text in the fields. */
export interface SessionDraft { type: WorkoutType; sport: CrossSport | null; effort: Effort; slot: Slot | null; brickId: number | null; dist: string; dur: string; steps: string; course: CourseDraft }

type Choice = Discipline | "swimrun" | "other";
/** Fartlek and a race last: the first four are what every sport has. */
const RUN_TYPES: WorkoutType[] = ["easy", "long", "threshold", "intervals", "fartlek", "race"];
const isEffort = (x: string): x is Effort => (EFFORTS as readonly string[]).includes(x);
const SPORT_CHIP: Record<Choice, IconKey | null> = { run: "run", bike: "ride", swim: "pool", swimrun: "swimrun", other: null };

interface Option { key: string; label: string; icon: IconKey | null }
/** One choice of several. 36 px to look at, 44 to hit. */
function Chips({ label, options, value, onChange }: { label: string; options: Option[]; value: string; onChange: (key: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-x-1.5 gap-y-2 py-0.5">
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={value === o.key} onClick={() => onChange(o.key)}
          className={cn("relative inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:outline-2 focus-visible:outline-ring",
            value === o.key ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent")}>
          {o.icon && <TypeIcon icon={o.icon} className="size-4" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", ".")) || null;
/** The distance in the field as km: a swim's is metres. */
export const kmIn = (dist: string, own: TriSport | null, fromUser: (n: number) => number): number | null => {
  const n = num(dist);
  return n == null ? null : own === "swim" ? n / 1000 : fromUser(n);
};

export function SportForm({ draft: d, set, own, on, had, watch, date, parsed, others, firsts, brick, gymMin, isNew, usual, children }: {
  draft: SessionDraft; set: (x: Partial<SessionDraft>) => void;
  /** The ride's or the swim's sport, when that is what the session is. */ own: TriSport | null;
  /** Sports picked, and the one the session was saved with: it stays a choice when its sport is off. */ on: SportChoice[]; had: TriSport | "swimrun" | null;
  /** A watch can be sent to, so a swimrun says why it isn't. */ watch: boolean;
  date: string; parsed: ParsedSteps; /** The day's other sessions. */ others: Workout[]; /** The ones this can go straight after. */ firsts: Workout[]; brick: Workout | null;
  gymMin: number; isNew: boolean; /** Minutes of the weekday's ride or swim in "Din vecka". */ usual: (s: TriSport) => number | null; /** What every session has after its amounts (a long run's zone 2). */ children?: ReactNode;
}) {
  const fmt = useFmt();
  const dayLoad = useDayLoad(), planRefs = usePlanRefs();
  const swimrun = d.type === "cross" && d.sport === "swimrun";
  const choice: Choice = swimrun ? "swimrun" : own ?? (workoutDiscipline(d) === "run" ? "run" : "other");
  const { data: got } = useApi<StepRefs>(own ? `/workouts/step-refs?date=${date}&sport=${own}` : null);
  const refs = got?.sport === own ? got : null;
  const canSteps = !!own || (choice === "run" && d.type !== "race");
  const hasSteps = canSteps && !!parsed.steps;
  // A run's steps have no short list, so its builder stands open as soon as there are any.
  const [building, setBuilding] = useState(parsed.errors.length > 0);
  const open = building || parsed.errors.length > 0 || (hasSteps && !own);
  // Each sport keeps what was written for it, so a look at another one costs nothing.
  const [kept, setKept] = useState<Partial<Record<Choice, Pick<SessionDraft, "dist" | "steps">>>>({});

  const sports: Choice[] = ["run", ...(["bike", "swim", "swimrun"] as const).filter((x) => on.includes(x) || had === x), "other"];
  // A new ride or swim starts at an amount that can be saved as it is: the day's own from "Din vecka", else an ordinary one.
  const start = (x: TriSport): { dur?: string; dist?: string } => (usual(x) != null ? { dur: String(usual(x)) } : x === "swim" ? { dist: "2000" } : { dur: "60" });
  const pickSport = (next: Choice) => {
    if (next === choice) return;
    setKept({ ...kept, [choice]: { dist: d.dist, steps: d.steps } });
    setBuilding(false);
    const back = { dist: "", steps: "", ...kept[next] }, kind: Effort = own || swimrun ? d.effort : isEffort(d.type) ? d.type : "easy";
    // A length that came from the steps or the gym's own goes with them.
    const gymLength = d.steps || (d.type === "strength" && d.dur === String(gymMin)) || (isNew && own && d.dur === start(own).dur) ? { dur: "" } : {};
    if (next === "run") set({ ...back, ...gymLength, type: kind, sport: null });
    else if (next === "swimrun") set({ ...gymLength, dist: "", steps: "", type: "cross", sport: next, effort: kind });
    else if (next === "other") set({ ...back, ...gymLength, type: "cross", sport: "other" });
    else set({ ...back, ...gymLength, ...(isNew && !back.dist && !back.steps && (!d.dur || gymLength.dur === "") ? start(next) : {}), type: "cross", sport: next, effort: kind });
  };

  const crossOff = CROSS_SPORTS.filter((x) => x !== "swimrun" && (!(TRI_SPORTS as readonly string[]).includes(x) || !(sports as string[]).includes(x)));
  const types: Option[] = own || swimrun ? EFFORTS.map((x) => ({ key: x, label: t(`tri.effort.${x}`), icon: x }))
    : choice === "run" ? RUN_TYPES.map((x) => ({ key: x, label: t(`workout.${x}`), icon: x as IconKey }))
    : [{ key: "strength", label: t("workout.strength"), icon: "strength" }, ...crossOff.map((x): Option => ({ key: x, label: x === "other" ? t("workout.cross") : t(`sport.${x}`), icon: x })), { key: "rest", label: t("workout.rest"), icon: "rest" }];
  const pickType = (key: string) => {
    if (own || swimrun) { set({ effort: key as Effort }); return; }
    if (choice === "run") { set({ type: key as WorkoutType }); return; }
    const gymLength = isNew && d.type === "strength" && key !== "strength" && d.dur === String(gymMin) ? { dur: "" } : {};
    if (key === "strength") set({ type: "strength", sport: null, ...(isNew && !d.dur ? { dur: String(gymMin) } : {}) });
    else if (key === "rest") set({ type: "rest", sport: null, ...gymLength });
    else set({ type: "cross", sport: key as CrossSport, ...gymLength });
  };

  const km = kmIn(d.dist, own, fmt.fromUser), min = num(d.dur);
  const mine: PlannedLoadInput = { type: d.type, status: "planned", sport: d.sport, effort: own ? d.effort : undefined, steps: hasSteps ? parsed.steps : null, distanceKm: km, durationMin: min,
    ...(own && hasSteps && refs ? plannedFromSteps(parsed.steps!, refs, own) : {}) };
  const amount = hasSteps || !!km || !!min;
  const hint = !others.length ? t("tri.planner.optional") : [
    t("slot.sameDay", { sessions: others.map((w) => planText(w, fmt) + (w.slot ? ` (${slotName(w.slot).toLowerCase()})` : "")).join(", ") }),
    dayLoad && amount ? t("tri.planner.loadChange", { from: dayLoad(others), to: dayLoad([...others, mine]) }) : null,
  ].filter(Boolean).join(" ");

  // The time a distance would take, where the time is left out.
  const guess = !min && km && planRefs && d.type !== "strength" ? plannedSecs({ type: d.type, sport: d.sport, effort: own ? d.effort : undefined, distanceKm: km, durationMin: null }, planRefs) : null;
  const optional = t("common.optional").toLowerCase();
  const distance = (first: boolean) => (
    <Field label={own === "swim" ? t("tri.planner.metres") : t("session.distance", { unit: fmt.unit })}>
      <Input inputMode="decimal" value={d.dist} onChange={(e) => set({ dist: e.target.value })} placeholder={first ? (own === "swim" ? "2000" : "10") : optional} />
    </Field>
  );
  const time = (first: boolean) => (
    <Field label={t("session.duration")}>
      <Input inputMode="numeric" value={d.dur} onChange={(e) => set({ dur: e.target.value })} placeholder={guess?.s ? t("tri.planner.about", { n: Math.round(guess.s / 60) }) : first ? "60" : optional} />
    </Field>
  );

  return (
    <>
      <FieldGroup label={t("sport.label")}>
        <Chips label={t("sport.label")} value={choice} onChange={(x) => pickSport(x as Choice)} options={sports.map((x) => ({ key: x, label: sportName(x), icon: SPORT_CHIP[x] }))} />
      </FieldGroup>
      <FieldGroup label={t("session.type")} hint={d.type === "fartlek" ? t("workout.fartlekHint") : d.sport === "yoga" ? t("sport.yogaHint") : undefined}>
        <Chips label={t("session.type")} value={own || swimrun ? d.effort : choice === "run" ? d.type : d.type === "cross" ? d.sport ?? "other" : d.type} onChange={pickType} options={types} />
      </FieldGroup>
      {d.type !== "rest" && (
        <FieldGroup label={t("slot.label")} hint={hint}>
          <SlotChips value={brick ? null : d.slot} onChange={(slot) => set({ slot, brickId: null })}
            after={firsts.map((w) => ({ id: w.id, label: t(`tri.planner.straight.${workoutDiscipline(w) ?? "run"}`) }))} afterId={brick?.id ?? null} onAfter={(brickId) => set({ brickId, slot: null })} />
        </FieldGroup>
      )}
      {swimrun && <Swimrun d={d} set={set} watch={watch} />}
      {d.type !== "rest" && !swimrun && (!hasSteps
        ? <div className="grid grid-cols-2 gap-3">{choice === "run" || own === "swim" ? <>{distance(true)}{time(false)}</> : <>{time(true)}{distance(false)}</>}</div>
        : own && refs && <FromSteps steps={parsed.steps!} refs={refs} sport={own} />)}
      {canSteps && (open ? (
        <div data-tour="session-steps" className="space-y-3">
          <SessionBuilder key={choice} text={d.steps} onText={(steps) => set({ steps })} date={date} type={d.type} onType={(type) => set({ type })} runKm={choice === "run" ? km : null}
            {...(own ? { sport: own, onEffort: (effort: Effort) => set({ effort }) } : {})} />
          {(own || !hasSteps) && <Button variant="outline" className="min-h-11" disabled={parsed.errors.length > 0} onClick={() => setBuilding(false)}>{t("tri.planner.stepsDone")}</Button>}
        </div>
      ) : (
        <FieldGroup label={t("tri.planner.steps")}>
          {own && hasSteps && refs && <SportStepRows steps={parsed.steps!} refs={refs} sport={own} />}
          <Button variant="outline" className="mt-1 min-h-11" onClick={() => setBuilding(true)}>{t(hasSteps ? "tri.planner.editSteps" : "tri.planner.addSteps")}</Button>
        </FieldGroup>
      ))}
      {children}
      {own && refs && amount && <LoadNote mine={mine} own={own} refs={refs} />}
      {brick && <Note>{t(choice === "run" && workoutDiscipline(brick) === "bike" ? "tri.planner.brickRun" : "tri.planner.brickOther")}</Note>}
    </>
  );
}

/** A swimrun's legs, its time, what they come to and what it costs (docs/decisions/fartlek-swimrun.md). */
function Swimrun({ d, set, watch }: { d: SessionDraft; set: (x: Partial<SessionDraft>) => void; watch: boolean }) {
  const fmt = useFmt();
  const { run, sports } = usePlanThresholds(), planRefs = usePlanRefs();
  const { course } = courseOf(d.course, fmt), min = num(d.dur);
  const mine: PlannedLoadInput = { type: "cross", status: "planned", steps: null, sport: "swimrun", effort: d.effort, distanceKm: null, durationMin: min, course, split: true };
  const parts = run && sports && course ? plannedSwimrunLoad(mine, refsThreshold(run), sports) : null;
  const whole = run && sports && !course && min ? plannedLoad(mine, refsThreshold(run), sports) : null;
  const guess = !min && course && planRefs ? plannedSecs(mine as Parameters<typeof plannedSecs>[0], planRefs).s : null;
  const lib = useApi<Template[]>("/templates"), mine_ = (lib.data ?? []).filter((x) => x.sport === "swimrun");
  const [naming, setNaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = (p: Promise<unknown>) => p.then(() => { setNaming(null); setError(null); lib.reload(); }).catch((e: Error) => setError(e.message));
  return (
    <div className="space-y-3">
      {mine_.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("builder.templates")}>
          {mine_.map((x) => (
            <span key={x.id} className="inline-flex items-center rounded-full border border-border bg-card text-sm">
              <button type="button" className="min-h-11 rounded-l-full px-3 font-medium hover:bg-accent" onClick={() => set({ course: courseDraft(x.course, fmt), ...(x.effort ? { effort: x.effort } : {}) })}>{x.name}</button>
              <button type="button" className="min-h-11 min-w-11 rounded-r-full text-muted-foreground hover:bg-accent" aria-label={`${t("common.delete")} ${x.name}`} onClick={() => void act(api(`/templates/${x.id}`, { method: "DELETE" }))}>×</button>
            </span>
          ))}
        </div>
      )}
      <CourseFields draft={d.course} onChange={(course) => set({ course })} />
      <p className="text-xs text-muted-foreground">{t("swimrun.optional")}</p>
      <Field label={t("session.duration")}>
        <Input inputMode="numeric" value={d.dur} onChange={(e) => set({ dur: e.target.value })} placeholder={guess ? t("tri.planner.about", { n: Math.round(guess / 60) }) : t("common.optional").toLowerCase()} />
      </Field>
      {parts && <Note>{t("swimrun.load", { load: parts.run + parts.swim, run: parts.run, swim: parts.swim })}</Note>}
      {whole != null && <Note>{t("swimrun.loadWhole", { load: whole })}</Note>}
      {course && (naming == null
        ? <Button variant="outline" className="min-h-11" onClick={() => setNaming(courseSumText(course, fmt))}>{t("swimrun.save")}</Button>
        : <div className="flex flex-wrap items-end gap-2">
            <Field label={t("swimrun.saveName")} className="min-w-0 flex-1"><Input autoFocus value={naming} maxLength={40} onChange={(e) => setNaming(e.target.value)} /></Field>
            <Button className="h-11" disabled={!naming.trim()} onClick={() => void act(api("/templates", { body: { name: naming.trim(), type: "cross", sport: "swimrun", effort: d.effort, course } }))}>{t("common.save")}</Button>
          </div>)}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {watch && <p className="text-xs text-muted-foreground">{t("swimrun.noWatch")}</p>}
    </div>
  );
}
interface Template { id: number; name: string; sport?: string; effort?: Effort | null; course?: Course }

/** The amount the steps come to: it follows them, so it is read here and changed there. */
function FromSteps({ steps, refs, sport }: { steps: NonNullable<ParsedSteps["steps"]>; refs: StepRefs; sport: TriSport }) {
  const fmt = useFmt();
  const plan = plannedFromSteps(steps, refs, sport), min = Math.round(stepTotals(steps, refs).min);
  const time = <Field label={t("session.duration")} hint={t("tri.planner.fromSteps")}><Input readOnly value={plan.durationMin != null ? String(min) : t("tri.planner.about", { n: min })} /></Field>;
  if (plan.distanceKm == null) return <div className="grid grid-cols-2 gap-3">{time}</div>;
  const far = sport === "swim"
    ? <Field label={t("tri.planner.metres")}><Input readOnly value={fmt.metres(plan.distanceKm * 1000).replace(/\sm$/, "")} /></Field>
    : <Field label={t("session.distance", { unit: fmt.unit })}><Input readOnly value={fmt.num(plan.distanceKm)} /></Field>;
  return <div className="grid grid-cols-2 gap-3">{sport === "swim" ? <>{far}{time}</> : <>{time}{far}</>}</div>;
}

/** What the session costs, and what in it does the work when one part of it does. */
function LoadNote({ mine, own, refs }: { mine: PlannedLoadInput; own: TriSport; refs: StepRefs }) {
  const ref = { ftp: refs.ftp ?? null, css: refs.css ?? null, hr: refs.thresholdHr }, name = own === "bike" ? "FTP" : "CSS";
  const load = plannedLoad(mine, null, { [own]: ref });
  if (!load) return null;
  const known = own === "bike" ? ref.ftp : ref.css;
  const story = known && mine.steps ? loadStory(mine.steps, own, refs, ref) : null;
  const why = !known ? t("tri.planner.loadByTime", { ref: name }) : story ? t(`tri.planner.story.${story.at}`, { min: story.min, ref: name }) : t("tri.planner.loadHour");
  return <Note>{t("tri.planner.load", { load })} {why}</Note>;
}
