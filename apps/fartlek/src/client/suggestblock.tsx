import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PhaseWarningsNote, RacePaceCard, RacePaceNote } from "./racepace";
import { phaseWarnings, type RacePaceView } from "@/shared/racephase";
import { api, useApi, useFreshApi } from "./http";
import type { BlocksData } from "./types";
import { lastByHand } from "@/shared/blocktime";
import { ReplacedBricks } from "./plansport";
import { t, tn, WEEKDAY_LONG } from "./i18n";
import { useFmt, useSettings } from "./prefs";
import { Badge, Button, Dialog, DialogActions, ErrorText, Field, Input, SegmentedControl, Select, Spinner, cn } from "./ui";
import { blockName, fmtDay } from "./bits";
import { MoreDays, PILL, signed, signedInt, SimLines, skipVerdict, type Line, type Tone } from "./suggestweek";
import { HandBlockForm } from "./blocktime";
import { BlockWarnings, useBlockWeeks, WeekEditor } from "./blockeditor";
import { CapRow, RaceRoad } from "./raceroad";
import type { PhaseLengths, PlanPhase, RaceRoad as Road } from "@/shared/raceplan";
import { addDays, toDate, weekNumber, weekday, type ISODate } from "@/shared/dates";
import { BLOCK, evaluateBlock, weekKm, type BlockEval, type BlockSeed, type BlockSuggestion, type BlockTry, type RaceChunk, type WeekRole } from "@/shared/blockplan";
import { diffPlans, workoutWeeks, type DayChange, type PlanDiff } from "@/shared/planrange";
import { COACH } from "@/shared/coach";
import { FORM, formPct } from "@/shared/load";
import type { DaysAdvice, SuggestItem } from "@/shared/nextweek";
import type { Block, BlockKind, Settings, StyleId, Workout } from "@/shared/types";
import { styleById } from "@/shared/style";
import { gymBeforeLong, WeekDaysEditor, weekDaysValid, type WeekDays } from "./weekdays";

/*
 * "Skapa block" and "Räkna om resten" (docs/decisions/fartlek-block-goals.md, docs/decisions/fartlek-skapa-block.md).
 * Creating takes two steps: where the runner stands (form, volume, races), the block's name, start and rhythm, and
 * whether the coach suggests the weeks or the runner builds them; then one editor for both, the weeks as columns with
 * the numbers beside them. Every edit re-evaluates the block in a chain from the seed; nothing blocks "Use", the
 * numbers only colour.
 */

type Race = { name: string; date: ISODate };
type SugBase = { startWeek: ISODate; defaultStart: ISODate; earliest: ISODate; today: ISODate; weeks: number };
/** A race ahead that decides the weeks (docs/decisions/fartlek-race-blocks.md): its blocks counted back, and how many are planned now. */
type RacePlan = { race: Race & { priority: "A" | "B" }; weeksToRace: number; chunks: (RaceChunk & { blockKind?: BlockKind })[]; now: number };
type SugOk = SugBase & { ok: true; seed: BlockSeed;
  /** The rhythms to offer, as build weeks before the lighter one (4:1 only at a steady, high volume); absent from an older server. */
  rhythms?: number[]; suggestion: BlockSuggestion; replaces: Workout[]; /** The runner's own rides and swims, which stay. */ kept?: Workout[]; race: Race | null; advice: DaysAdvice | null; racePlan: RacePlan | null;
  /** Days before `today` in a block that starts in the running week are over: locked, with the km run. */
  doneDays: Record<ISODate, number>; racePace: RacePaceView | null;
  /** The race the goal step offers, also while "no race" is chosen. */
  goalRace?: { name: string; date: ISODate; priority: "A" | "B" | "C" } | null;
  /** The race the first weeks recover from (docs/decisions/fartlek-post-race-recovery.md); null without recovery weeks. */
  recovery: { name: string; date: ISODate; distanceKm: number; priority: "A" | "B"; weeks: number } | null;
  /** The road to an A marathon or half (docs/decisions/fartlek-race-plan-skeleton.md), a break before the block, and a plan race beyond its window. */
  road: Road | null; back: { days: number; km: number } | null; farRace: { name: string; date: ISODate; weeksToRace: number; planFrom: ISODate } | null;
  /** An A race whose plan window holds the block: the race, the plan's week and phase (docs/decisions/fartlek-phased-road.md); absent from an older server. */
  toward?: Toward | null };
type Toward = { name: string; date: ISODate; week: number; of: number; weeksToRace: number; phase: PlanPhase; lengths: PhaseLengths };
type SugRes = SugBase & (
  | { ok: false; reason: "block"; block: Block }
  | Omit<SugOk, keyof SugBase>);

/** What "Använd blocket" wrote and what it replaced, for undo. */
export interface BlockApplied { id: number; blockIds?: number[]; ids: number[]; removed: Workout[]; targetsBefore: unknown[]; planBefore?: unknown[]; from: ISODate; to: ISODate }

const growthPct = Math.round((COACH.weekGrowth - 1) * 100);
const pctText = (g: number | null) => (g == null ? "" : `${signedInt(g * 100)} %`);
const lastWeekOf = (seed: Pick<BlockSeed, "startWeek" | "weeks">) => addDays(seed.startWeek, (seed.weeks - 1) * 7);

/** The rhythm of a block: build weeks, then one lighter week. */
type Rhythm = "2:1" | "3:1" | "4:1" | "form";
/** A block with no fixed rhythm (a style that rests by form, docs/decisions/fartlek-training-styles.md) is this many weeks. */
const FORM_BLOCK_WEEKS = 4;
/** The rhythms the runner's training style offers (shared/style.ts), as build weeks before the lighter one. */
const rhythmsOf = (style: StyleId): { r: Rhythm; build: number }[] => styleById(style).rhythm.options.map((build) => ({ r: build === 0 ? "form" : `${build}:1` as Rhythm, build }));
/** Build weeks before the lighter one; "form" counts as a block of `FORM_BLOCK_WEEKS`, its lighter weeks wherever form puts them. */
const buildOf = (r: Rhythm) => (r === "form" ? FORM_BLOCK_WEEKS - 1 : Number(r.split(":")[0]));
type Mode = "suggest" | "own";

export function CreateBlockDialog({ onClose, onApplied, onCreated }: { onClose: () => void; onApplied: (a: BlockApplied) => void; /** A block planned by hand: no sessions, so nothing to undo. */ onCreated: (id: number) => void }) {
  // A careful runner (the start wizard's profile) starts from 2:1.
  const { settings: prefs } = useSettings();
  const [rhythm, setRhythm] = useState<Rhythm>(styleById(prefs.style).rhythm.buildWeeks === 0 ? "form" : prefs.approach !== "normal" ? "2:1" : "3:1");
  // Weeks added by the tired-start prompt: a lighter week first, then the rhythm in full.
  const [extra, setExtra] = useState(0);
  const [start, setStart] = useState<ISODate | null>(null);
  const [mode, setMode] = useState<Mode>("suggest");
  // The first block's name: null until the runner types one, then the default follows the plan (a race block's own name).
  const [typed, setName] = useState<string | null>(null);
  // `rev` makes a new request after a run day was added, so the block is simulated again with it.
  const [rev, setRev] = useState(0);
  // The goal comes first; "start" is the Adjust page (rhythm, name, start week, who builds the weeks), reached from the editor.
  // With more sports on it opens on the kind the latest block was, until the runner chooses.
  const more = prefs.sports.length > 0, mine = useApi<BlocksData>(more ? "/blocks" : null).data;
  const [chosen, setByHand] = useState<boolean | null>(null);
  const byHand = chosen ?? (more && !!mine && lastByHand(mine.blocks));
  const [step, setStep] = useState<"goal" | "start" | "extra" | "sim" | "days" | "edit">("goal");
  const [goal, setGoal] = useState<Goal | null>(null);
  // Remembered from the first answer: asking for "no race" drops the race from the data.
  const [goalRace, setGoalRace] = useState<SugOk["goalRace"]>(null);
  // An A race in the plan window replaces the goal question (docs/decisions/fartlek-phased-road.md): remembered, as goal=none keeps it too.
  const [toward, setToward] = useState<Toward | null>(null);
  // Justera opened from the first step goes on to the run days; from the editor it goes back to the editor.
  const [adjustFrom, setAdjustFrom] = useState<"goal" | "edit">("edit");
  const weeks = buildOf(rhythm) + 1 + extra;
  const { data, error, loading } = useFreshApi<SugRes>(`/plan/block-suggest?weeks=${weeks}&rhythm=${rhythm}${start ? `&startWeek=${start}` : ""}&r=${rev}${goal === "none" ? "&goal=none" : ""}`);
  const ok = data?.ok ? (data as SugOk) : null;
  if (ok?.goalRace && !goalRace) setGoalRace(ok.goalRace);
  if (ok?.toward && !toward) setToward(ok.toward);
  const rp = ok?.racePlan ?? null;
  const nowChunks = rp ? rp.chunks.slice(0, rp.now) : [];
  const name = typed ?? (rp && nowChunks[0] ? chunkName(nowChunks[0], rp) : t("blk.focusDefault"));
  // Two race blocks planned together (the last build and the form peak): the title names both, with their rhythms.
  const titleName = nowChunks.length > 1
    ? nowChunks.map((c, i) => chunkTitle(c, i === 0 ? name.trim() || t("blk.focusDefault") : c.kind === "peak" ? t("be.race.peakShort") : c.kind === "taper" ? t("be.race.taperShort") : chunkName(c, rp!))).join(" + ")
    : name.trim() || t("blk.focusDefault");
  const title = step !== "goal" && step !== "start" && step !== "extra" && ok ? t("be.titleWeeks", { name: titleName, from: weekNumber(ok.startWeek), to: weekNumber(lastWeekOf(ok.seed)) }) : t("be.title");
  const picker = data ? <StartPicker value={data.startWeek} first={data.earliest} today={data.today} onChange={setStart} busy={loading} /> : null;
  return (
    <Dialog open onClose={onClose} title={title} className={step === "edit" ? "sm:max-w-[min(100rem,96vw)]" : "sm:max-w-3xl"}>
      {prefs.sports.length > 0 && step === "goal" && (
        <div className="mb-4 space-y-1.5">
          <SegmentedControl value={byHand ? "hand" : "run"} onChange={(v) => setByHand(v === "hand")} aria-label={t("tri.blocks.how")} className="flex w-full sm:w-80 [&_button]:min-h-9"
            options={[{ value: "run", label: t("tri.blocks.howRun") }, { value: "hand", label: t("tri.blocks.howHand") }]} />
          {!byHand && <p className="text-xs text-muted-foreground">{t("tri.blocks.howRunHint")}</p>}
        </div>
      )}
      {byHand ? <HandBlockForm onClose={onClose} onCreated={onCreated} /> : <>
      <StepDots labels={[toward ? t("be.toward.legend") : t("be.stepGoal"), t("be.stepExtra"), t("be.stepPlan")]} at={step === "goal" ? 0 : step === "extra" ? 1 : 2} />
      <ErrorText>{error}</ErrorText>
      {step === "goal" && toward && <TowardStep data={data} loading={loading} toward={toward} name={titleName} plain={goal === "none"} onClose={onClose} onNext={() => setStep("extra")}
        onAdjust={() => { setAdjustFrom("goal"); setStep("start"); }} />}
      {step === "goal" && !toward && <GoalStep data={data} loading={loading} race={goalRace} goal={goal ?? (goalRace ? "race" : "none")} onGoal={setGoal} onClose={onClose} onNext={() => setStep("extra")} />}
      {step === "start" && (
        <StartStep data={data} loading={loading} rhythm={rhythm} onRhythm={(r) => { setRhythm(r); setExtra(0); }} onChanged={() => setRev(rev + 1)}
          name={name} onName={setName} mode={mode} onMode={setMode} picker={picker} onClose={onClose}
          toward={toward} plain={goal === "none"} onPlain={(p) => setGoal(p ? "none" : "race")}
          onNext={() => setStep(adjustFrom === "goal" ? "extra" : "edit")} />
      )}
      {step === "extra" && <DaysStep onBack={() => setStep("goal")} onNext={(changed) => { if (changed) setRev(rev + 1); setStep("sim"); }} />}
      {step !== "goal" && step !== "start" && step !== "extra" && (!data || loading) && <Spinner className="text-muted-foreground" />}
      {ok && !loading && step !== "goal" && step !== "start" && step !== "extra" && ok.racePace?.question && <RacePaceCard view={ok.racePace} onAnswered={() => setRev(rev + 1)} />}
      {ok && !loading && step !== "goal" && step !== "start" && step !== "extra" && !ok.racePace?.question && ok.racePace && step !== "sim" && <RacePaceNote view={ok.racePace} />}
      {ok && !loading && !ok.racePace?.question && step === "sim" && <BlockSim seed={ok.seed} s={ok.suggestion} onDone={() => setStep(ok.advice ? "days" : "edit")} />}
      {ok && !loading && !ok.racePace?.question && step === "days" && ok.advice && (
        <MoreDays advice={ok.advice} onAdded={() => { setRev(rev + 1); setStep("sim"); }} onSkip={() => setStep("edit")} />
      )}
      {ok && !loading && !ok.racePace?.question && step === "edit" && (
        <BlockEditor key={`${ok.startWeek}-${ok.weeks}-${mode}-${rev}`} res={ok} own={mode === "own"} rhythm={rhythm} extended={extra > 0}
          onExtend={() => setExtra(extra + 1)} onUnextend={() => setExtra(0)} onBack={() => setStep("extra")} onAdjust={() => { setAdjustFrom("edit"); setStep("start"); }} onClose={onClose}
          names={nowChunks.length > 1 ? nowChunks.map((c, i) => (i === 0 ? name.trim() : chunkName(c, rp!))) : null}
          onApply={async (items, roles) => {
            // A race plan saves each of its blocks; else one block of all the weeks.
            const blocks = nowChunks.length > 0 ? nowChunks.map((c, i) => ({ weeks: c.weeks, kind: c.blockKind ?? c.kind, name: i === 0 ? name.trim() : chunkName(c, rp!) })) : undefined;
            const r = await api<Omit<BlockApplied, "from" | "to">>("/plan/block-suggest", {
              body: { startWeek: ok.startWeek, weeks: items, roles, blocks, ...(goal === "none" ? { goal: "none" } : {}), name: name.trim(), replace: ok.replaces.map((w) => w.id) },
            });
            onApplied({ ...r, from: ok.startWeek, to: addDays(ok.startWeek, items.length * 7 - 1) });
          }} />
      )}
      </>}
    </Dialog>
  );
}

function StepDots({ labels, at }: { labels: string[]; at: number }) {
  return (
    <ol className="mb-4 flex flex-wrap gap-x-6 gap-y-2 border-b border-border pb-3 text-sm">
      {labels.map((label, i) => (
        <li key={label} aria-current={at === i ? "step" : undefined} className={cn("flex items-center gap-2", at === i ? "font-semibold text-foreground" : "text-muted-foreground")}>
          <span className={cn("inline-flex size-6 items-center justify-center rounded-full text-xs", at === i ? "bg-primary text-primary-foreground" : at > i ? "bg-accent text-accent-foreground" : "border border-border")}>{at > i ? "✓" : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/* ---------- Step 2: the week's days ---------- */

const dayList = (days: number[]) => days.map((d) => WEEKDAY_LONG[d].toLowerCase()).join(", ");

/**
 * The runner's week: which days are run days, the long run, gym and cross-training (with minutes). The answer is the
 * settings' days, so the next block starts from it; no run goes on a gym or cross-training day, and the engine keeps the
 * quality session off the day after gym (docs/decisions/fartlek-gym-cross-days.md).
 */
function DaysStep({ onBack, onNext }: { onBack: () => void; onNext: (changed: boolean) => void }) {
  const { settings, setSettings } = useSettings();
  const [days, setDays] = useState<WeekDays>({ runDays: settings.runDays, longRunDay: settings.longRunDay, qualityDay: settings.qualityDay, gymDays: settings.gymDays, crossDays: settings.crossDays, gymMin: settings.gymMin, doubles: settings.doubles });
  /** The week is asked on two screens: the days first, then the long run among the run days. */
  const [screen, setScreen] = useState<"days" | "long">("days");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const before = gymBeforeLong(days);
  const next = async () => {
    const changed = (["runDays", "longRunDay", "qualityDay", "gymDays", "crossDays", "gymMin", "doubles"] as const).some((k) => JSON.stringify(days[k]) !== JSON.stringify(settings[k]));
    if (!changed) { onNext(false); return; }
    setBusy(true); setErr(null);
    try {
      setSettings(await api<Settings>("/settings", { method: "PUT", body: { ...settings, ...days } }));
      onNext(true);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  if (screen === "days") return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("bx.intro")}</p>
        <p className="text-sm text-muted-foreground">{t("bx.gym")}</p>
      </div>
      <WeekDaysEditor value={days} onChange={setDays} weekStart={settings.weekStart} part="days" />
      <ul className="space-y-1 text-xs text-muted-foreground">
        <li>{t("bx.gymNote")}</li>
        {!days.gymDays.length && <li>{t("bx.noGym")}</li>}
      </ul>
      <DialogActions>
        <Button variant="outline" onClick={onBack}>← {t("be.back")}</Button>
        <Button onClick={() => setScreen("long")} disabled={!weekDaysValid(days)}>{t("be.next")}</Button>
      </DialogActions>
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("bx.longTitle")}</p>
        <p className="text-sm text-muted-foreground">{t("bx.longText")}</p>
      </div>
      <WeekDaysEditor value={days} onChange={setDays} weekStart={settings.weekStart} part="long" />
      <ul className="space-y-1 text-xs text-muted-foreground">
        {before != null && <li className="text-warning">{t("bx.beforeLong", { day: WEEKDAY_LONG[before] })}</li>}
        <li>{t("bx.saved")}</li>
      </ul>
      <ErrorText>{err}</ErrorText>
      <DialogActions>
        <Button variant="outline" onClick={() => setScreen("days")} disabled={busy}>← {t("be.back")}</Button>
        <Button onClick={() => void next()} disabled={busy || !weekDaysValid(days)}>{busy ? <Spinner /> : t("blk.button")}</Button>
      </DialogActions>
    </div>
  );
}

/** A race block's rhythm from its roles, "3:1" or "2:2" (build weeks : the rest); none for a block of one kind of week. */
const chunkRhythm = (c: RaceChunk) => {
  const build = c.roles.filter((r) => r === "build").length;
  return build > 0 && build < c.roles.length ? `${build}:${c.roles.length - build}` : null;
};
const chunkTitle = (c: RaceChunk, name: string) => {
  const rhythm = chunkRhythm(c);
  return rhythm ? t("be.race.chunkTitle", { name, rhythm }) : name;
};

/** A race plan's block name: "Formtopp <race>" for the form peak, "Uppbyggnad" and "I fas" for those before it. */
const chunkName = (c: RaceChunk & { blockKind?: BlockKind }, rp: RacePlan) => (c.kind === "peak" ? t("be.race.peakName", { name: rp.race.name }) : c.kind === "taper" ? t("be.race.taperName", { name: rp.race.name })
  // A block before the template is named by the plan's phase (base or build) when the server gives it, else by its part of the road.
  : c.blockKind === "base" || c.blockKind === "build" ? t(`block.kind.${c.blockKind}`) : t(c.kind === "build" ? "be.race.buildName" : "be.race.inPhaseName"));


/* ---------- Step 1 with an A race in the plan window: what the block is (docs/decisions/fartlek-phased-road.md) ---------- */

const PHASE_NAME: Record<PlanPhase, "block.kind.base" | "block.kind.build" | "block.kind.specific" | "block.kind.taper" | "block.kind.recovery" | "road.phase.race"> = {
  base: "block.kind.base", build: "block.kind.build", specific: "block.kind.specific", taper: "block.kind.taper", race: "road.phase.race", recovery: "block.kind.recovery",
};
const BAND_PHASES = ["base", "build", "specific", "taper"] as const;

function TowardStep({ data, loading, toward, name, plain, onClose, onNext, onAdjust }: {
  data: SugRes | null | undefined; loading: boolean; toward: Toward; name: string; plain: boolean; onClose: () => void; onNext: () => void; onAdjust: () => void;
}) {
  const fmt = useFmt();
  const ok = data?.ok ? (data as SugOk) : null;
  const bands = BAND_PHASES.map((p) => ({ p, weeks: toward.lengths[p] })).filter((b) => b.weeks > 0);
  const here = Math.min(100, Math.max(0, ((toward.week - 0.5) / toward.of) * 100));
  const phase = toward.phase === "race" ? "taper" : toward.phase;
  const kms = ok?.suggestion.weeks.map((w) => fmt.num(Math.round(w.targetKm))).join(" → ") ?? "";
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <p className="text-[13px] font-semibold leading-[18px] text-signature-foreground">{t("be.toward.eyebrow", { race: toward.name, week: toward.week, of: toward.of })}</p>
        <h3 className="font-serif text-[28px] leading-8 font-medium">{plain ? t("be.toward.plain") : name}</h3>
      </div>
      <div className="space-y-3 rounded-card bg-card p-4 shadow-card">
        {/* "Du är här" is a line through the bar itself, so the exact week reads at a glance. */}
        <div className="relative pt-5">
          <span aria-hidden className={cn("absolute top-0 whitespace-nowrap text-xs font-semibold text-signature-foreground", here > 12 && here < 88 && "-translate-x-1/2", here >= 88 && "-translate-x-full")} style={{ left: `${here}%` }}>
            {t("be.toward.here")}
          </span>
          <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full" role="img"
            aria-label={t("be.toward.aria", { list: bands.map((b) => `${t(PHASE_NAME[b.p])} ${tn("be.weeksN", b.weeks)}`).join(", "), week: toward.week })}>
            {bands.map((b) => <span key={b.p} style={{ flex: b.weeks, background: `var(--phase-${b.p})` }} />)}
          </div>
          <span aria-hidden className="absolute top-4 h-[22px] w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-[1.5px] ring-card" style={{ left: `${here}%` }} />
        </div>
        <div className="grid gap-1.5 text-xs text-muted-foreground" style={{ gridTemplateColumns: `repeat(${bands.length}, minmax(0, 1fr))` }}>
          {bands.map((b) => <span key={b.p}><b className="block text-foreground">{t(PHASE_NAME[b.p])}</b>{tn("be.weeksN", b.weeks)}</span>)}
        </div>
        <p className="text-[15px] leading-[22px]">{t(
          // Say only the phases the road has: no base when the plan starts in build, only the template when it starts inside it.
          toward.lengths.base > 0 ? "be.toward.why" : toward.lengths.build > 0 ? "be.toward.whyNoBase" : "be.toward.whyTemplate",
          { race: toward.name, weeks: tn("be.weeksN", toward.weeksToRace) })}</p>
        <p className="text-[15px] leading-[22px] text-muted-foreground">{t(`be.toward.phase.${phase}` as "be.toward.phase.base")}</p>
      </div>
      {ok && kms && (
        <div className="space-y-1 rounded-card bg-card p-4 shadow-card">
          <p className="font-semibold">{t("be.toward.block")}</p>
          <p className="text-[13px] text-muted-foreground">{t("be.toward.span", { from: weekNumber(ok.startWeek), to: weekNumber(lastWeekOf(ok.seed)) })}</p>
          <p className="text-[26px] font-bold tabular-nums tracking-[-0.02em]">{kms} <span className="text-[13px] font-medium tracking-normal text-muted-foreground">{fmt.unit}</span></p>
        </div>
      )}
      <DialogActions>
        <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
        <Button variant="ghost" onClick={onAdjust}>{t("be.toward.adjust")}</Button>
        <Button onClick={onNext} disabled={loading}>{loading ? <Spinner /> : `${t("be.toward.show")} →`}</Button>
      </DialogActions>
    </div>
  );
}

/* ---------- Step 1: the goal ---------- */

type Goal = "race" | "other" | "none";

function GoalStep({ data, loading, race, goal, onGoal, onClose, onNext }: {
  data: SugRes | null | undefined; loading: boolean; race: SugOk["goalRace"]; goal: Goal; onGoal: (g: Goal) => void; onClose: () => void; onNext: () => void;
}) {
  const navigate = useNavigate();
  if (!data) return <Spinner className="text-muted-foreground" />;
  const weeksTo = race ? Math.max(0, Math.round((toDate(race.date).getTime() - toDate(data.today).getTime()) / (7 * 86_400_000))) : 0;
  const options: { id: Goal; title: string; sub: string }[] = [
    ...(race ? [{ id: "race" as const, title: `${race.name} · ${fmtDay(race.date, { day: "numeric", month: "short" })}`, sub: t("be.goal.raceSub", { priority: race.priority, weeks: weeksTo }) }] : []),
    { id: "other", title: t("be.goal.other"), sub: t("be.goal.otherSub") },
    { id: "none", title: t("be.goal.better"), sub: t("be.goal.betterSub") },
  ];
  const next = () => { if (goal === "other") { onClose(); navigate("/plan/races"); } else onNext(); };
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h3 className="font-serif text-[28px] leading-8 font-medium">{t("be.goal.title")}</h3>
        <p className="text-sm text-muted-foreground">{t("be.goal.intro")}</p>
      </div>
      <fieldset className="space-y-2.5">
        <legend className="sr-only">{t("be.stepGoal")}</legend>
        {options.map((o) => (
          <label key={o.id} className={cn("flex cursor-pointer items-center gap-3 rounded-inset bg-muted p-4", goal === o.id && "ring-2 ring-primary")}>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{o.title}</span>
              <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">{o.sub}</span>
            </span>
            <input type="radio" name="goal" checked={goal === o.id} onChange={() => onGoal(o.id)} aria-label={o.title} className="size-[22px] accent-[var(--primary)]" />
          </label>
        ))}
      </fieldset>
      <p className="text-[13px] leading-[18px] text-muted-foreground">{t("be.goal.nextHint")}</p>
      <DialogActions>
        <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
        <Button onClick={next} disabled={loading}>{loading ? <Spinner /> : goal === "other" ? `${t("be.goal.addRace")} →` : `${t("be.next")} →`}</Button>
      </DialogActions>
    </div>
  );
}

/* ---------- Adjust: where the runner stands, and the block's frame ---------- */

function StartStep({ data, loading, rhythm, onRhythm, onChanged, name, onName, mode, onMode, picker, toward, plain, onPlain, onClose, onNext }: {
  data: SugRes | null | undefined; loading: boolean; rhythm: Rhythm; onRhythm: (r: Rhythm) => void; onChanged: () => void; name: string; onName: (v: string) => void;
  mode: Mode; onMode: (m: Mode) => void; picker: ReactNode;
  /** An A race in the plan window: the block is planned toward it unless the runner picks a plain block (`plain`, goal=none). */
  toward: Toward | null; plain: boolean; onPlain: (plain: boolean) => void; onClose: () => void; onNext: () => void;
}) {
  const fmt = useFmt();
  const { settings: { style } } = useSettings();
  if (!data) return <Spinner className="text-muted-foreground" />;
  if (!data.ok) {
    return (
      <div className="space-y-3">
        {picker}
        <p className="text-sm text-muted-foreground">
          {t("blk.refused.block", { name: blockName(data.block) })}
        </p>
        <div className="flex justify-end"><Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button></div>
      </div>
    );
  }
  const { seed, racePlan: rp, recovery, road, back, farRace } = data as SugOk;
  const lighter = !!seed.lighterFirst;
  const weeks = buildOf(rhythm) + 1;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-[26px] leading-8 font-medium">{t("be.adjustTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("be.adjustIntro")}</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("be.name")} className="min-w-56 flex-1"><Input value={name} maxLength={60} onChange={(e) => onName(e.target.value)} /></Field>
        {picker}
      </div>

      {toward && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("be.toward.legend")}</legend>
          {([false, true] as const).map((p) => (
            <label key={String(p)} className={cn("flex cursor-pointer gap-3 rounded-lg border bg-card p-3", plain === p ? "border-primary ring-1 ring-primary" : "border-border")}>
              <input type="radio" name="toward" checked={plain === p} onChange={() => onPlain(p)} className="mt-1 accent-[var(--primary)]" />
              <span className="space-y-0.5">
                <span className="block font-semibold">{p ? t("be.toward.plain") : t("be.toward.race", { race: toward.name })}</span>
                <span className="block text-sm text-muted-foreground">
                  {p ? t("be.toward.plainSub") : t("be.toward.raceSub", { phase: t(PHASE_NAME[toward.phase]).toLowerCase(), week: toward.week, of: toward.of })}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {back && <p className="text-sm text-muted-foreground">{t("road.back", { days: back.days, km: fmt.dist(back.km) })}</p>}
      {farRace && <p className="text-sm text-muted-foreground">{t("road.far", { race: farRace.name, weeks: tn("be.weeksN", farRace.weeksToRace), week: weekNumber(farRace.planFrom) })}</p>}
      {road ? (
        <div className="space-y-2">
          <CapRow road={road} onChanged={onChanged} />
          <Link to={`/plan/compare?race=${road.race.id}`} className="inline-block text-sm text-primary hover:underline">{t("cmp.open")} →</Link>
        </div>
      ) : rp ? null : recovery && recovery.weeks > 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("blk.recovery.note", { name: recovery.name, date: fmtDay(recovery.date, { day: "numeric", month: "short" }), weeks: tn("be.weeksN", recovery.weeks) })}
        </p>
      ) : (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("be.rhythm")}</legend>
        <p className="text-sm text-muted-foreground">{t("be.rhythm.intro")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {rhythmsOf(style).filter(({ build }) => !data.rhythms || data.rhythms.includes(build)).map(({ r, build }) => {
            const on = r === rhythm;
            return (
              <label key={r} className={cn("flex cursor-pointer flex-col gap-2 rounded-lg border bg-card p-3", on ? "border-primary ring-1 ring-primary" : "border-border")}>
                <span className="flex items-center gap-2">
                  <input type="radio" name="rhythm" checked={on} onChange={() => onRhythm(r)} className="accent-[var(--primary)]" />
                  <span className="font-semibold">{r === "form" ? t("be.rhythm.formName") : r}</span>
                  <span className="whitespace-nowrap text-xs text-muted-foreground">{tn("be.weeksN", r === "form" ? FORM_BLOCK_WEEKS : build + 1)}</span>
                  {r === "3:1" && <Badge className="ml-auto">{t("be.rhythm.common")}</Badge>}
                </span>
                <span aria-hidden className="flex h-6 items-end gap-0.5">
                  {Array.from({ length: r === "form" ? FORM_BLOCK_WEEKS : build }, (_, i) => <span key={i} className="flex-1 rounded-sm bg-signature" style={{ height: `${50 + i * 20}%` }} />)}
                  {r !== "form" && <span className="flex-1 rounded-sm bg-signature opacity-45" style={{ height: "40%" }} />}
                </span>
                <span className="text-xs text-muted-foreground">{t(`be.rhythm.${r.replace(":", "")}` as "be.rhythm.31")}</span>
              </label>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {lighter ? t("be.rhythm.tired", { weeks: weeks + 1, rhythm })
            : t("be.rhythm.span", { weeks, from: weekNumber(data.startWeek), to: weekNumber(addDays(data.startWeek, (weeks - 1) * 7)) })}
        </p>
      </fieldset>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("be.how")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["suggest", "own"] as const).map((m) => (
            <label key={m} className={cn("flex cursor-pointer gap-3 rounded-lg border bg-card p-3", mode === m ? "border-primary ring-1 ring-primary" : "border-border")}>
              <input type="radio" name="mode" checked={mode === m} onChange={() => onMode(m)} className="mt-1 accent-[var(--primary)]" />
              <span className="space-y-0.5"><span className="block font-semibold">{t(`be.mode.${m}`)}</span><span className="block text-sm text-muted-foreground">{t(`be.mode.${m}Sub`)}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <DialogActions>
        <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
        <Button onClick={onNext} disabled={loading}>{loading ? <Spinner /> : mode === "suggest" ? `${t("common.done")} →` : `${t("be.mode.own")} →`}</Button>
      </DialogActions>
    </div>
  );
}

/* ---------- The simulation lines ---------- */

type Fmt = ReturnType<typeof useFmt>;
const weeksText = (fmt: Fmt, weeks: string | number) =>
  `${String(weeks).split(" → ").map((x) => fmt.num(Number(x))).join(" → ")} ${fmt.unit}`;

function tryLine(tr: BlockTry, fmt: Fmt): Line | null {
  if (tr.id === "read") return null;
  const form = tr.form == null ? "" : signed(tr.form);
  const weeks = tr.id === "second" ? tr.params.weeks ?? 1 : tr.params.weeks != null ? weeksText(fmt, tr.params.weeks) : "";
  const p = { ...tr.params, form, weeks, goal: typeof tr.params.goal === "number" ? fmt.dist(tr.params.goal) : "",
    pace: typeof tr.params.pace === "number" ? fmt.pace(tr.params.pace) : "" };
  if (tr.state === "skip") {
    return { text: t("blk.try.second", { ...p, weeks: 1 }).replace(/ → .*$/, ""), verdict: skipVerdict(tr.params), tone: "info" };
  }
  const plain = tr.id === "start";
  return { text: t(`blk.try.${tr.id}` as "blk.try.volume", p), verdict: plain ? null : t(`next.v.${tr.state as "ok"}`), tone: tr.state === "ok" ? "ok" : plain ? "info" : "no" };
}

function useSimLines(seed: BlockSeed, s: BlockSuggestion): Line[] {
  const fmt = useFmt();
  return useMemo(() => {
    const tol = seed.tolerance;
    const longDay = WEEKDAY_LONG[seed.longRunDay].toLowerCase();
    const info = (text: string): Line => ({ text, verdict: null, tone: "info" });
    return [
      info(t("blk.try.read", { dist: fmt.dist(seed.kmBefore.at(-1) ?? 0), form: signed(seed.ctl - seed.atl) })),
      info(tol.km > 0 && tol.peakWeek
        ? t("blk.try.peak", { dist: fmt.dist(tol.peakKm), week: weekNumber(tol.peakWeek), tol: fmt.dist(tol.km) })
        : t("blk.try.noPeak", { pct: growthPct })),
      ...s.tries.flatMap((tr) => tryLine(tr, fmt) ?? []),
      ...(seed.extra?.gym.length ? [info(t("blk.try.gym", { days: dayList(seed.extra.gym) }))] : []),
      ...(seed.extra?.cross.length ? [info(t("blk.try.crossDays", { list: seed.extra.cross.map((c) => `${WEEKDAY_LONG[c.day].toLowerCase()} ${c.min} min`).join(", ") }))] : []),
      // The quality day, when it holds (a run day other than the long run's): the line says where the threshold sessions went.
      { text: seed.qualityDay != null && seed.qualityDay !== seed.longRunDay && seed.runDays.includes(seed.qualityDay)
        ? t("blk.try.placeQuality", { day: longDay, quality: WEEKDAY_LONG[seed.qualityDay].toLowerCase() })
        : t("blk.try.place", { day: longDay }), verdict: null, tone: "ok" },
    ];
  }, [seed, s, fmt]);
}

function BlockSim({ seed, s, onDone }: { seed: BlockSeed; s: BlockSuggestion; onDone: () => void }) {
  return <SimLines lines={useSimLines(seed, s)} running={t("blk.sim.running")} onDone={onDone} />;
}

/** The week the block starts: the first one open (the running week, from today, when it is free) or one of the eleven after it. */
function StartPicker({ value, first, today, onChange, busy }: { value: ISODate; first: ISODate; today: ISODate; onChange: (v: ISODate) => void; busy: boolean }) {
  const options = Array.from({ length: 12 }, (_, i) => addDays(first, i * 7));
  return (
    <Field label={t("blk.start")} className="w-44">
      <Select value={value} disabled={busy} onChange={(e) => onChange(e.target.value)}>
        {options.map((ws) => <option key={ws} value={ws}>{`${t("plan.weekShort", { week: weekNumber(ws) })} · ${ws <= today ? t("blk.startToday") : fmtDay(ws, { day: "numeric", month: "short" })}`}</option>)}
      </Select>
    </Field>
  );
}

/* ---------- Step 2: the editor ---------- */

/** The editor's two columns: the weeks, and the numbers and charts that follow every edit. */
function TwoColumns({ weeks, panel, ev }: { weeks: ReactNode; panel: ReactNode; ev: BlockEval }) {
  const fmt = useFmt();
  const [aside, setAside] = useState<HTMLElement | null>(null);
  const peak = Math.max(0, ...ev.weeks.map((w) => w.km));
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-3">{weeks}</div>
      <aside ref={setAside} className="space-y-3 xl:sticky xl:top-0 xl:self-start">{panel}</aside>
      {/* Narrower screens put the numbers under the weeks: a bar at the bottom keeps the main ones in sight. */}
      <button type="button" onClick={() => aside?.scrollIntoView({ behavior: "smooth", block: "start" })}
        className="sticky bottom-0 z-10 flex items-center gap-3 rounded-lg border border-card-edge bg-card shadow-card px-3 py-2 text-left text-sm tabular-nums shadow-lg xl:hidden">
        <span className="flex flex-1 flex-wrap gap-x-3">
          <span><strong>{fmt.dist(ev.km, 0)}</strong></span>
          <span>{t("be.bar.peak")} <strong>{fmt.dist(peak, 0)}</strong></span>
          {ev.deepest && <span>{t("next.stat.form")} <strong className={ev.state === "over" ? "text-warning" : undefined}>{signedInt(ev.deepest.formPct)} %</strong></span>}
        </span>
        <span className="text-xs font-medium text-primary">{t("be.bar.more")}</span>
      </button>
    </div>
  );
}

function BlockEditor({ res, own, rhythm, extended, names, onExtend, onUnextend, onBack, onAdjust, onClose, onApply }: {
  res: SugOk; own: boolean; rhythm: Rhythm; extended: boolean; onExtend: () => void; onUnextend: () => void;
  /** The blocks' names when the weeks are more than one block (a race plan), in order. */
  names: string[] | null;
  onBack: () => void; onAdjust?: () => void; onClose: () => void; onApply: (items: SuggestItem[][], roles: WeekRole[]) => Promise<void>;
}) {
  const fmt = useFmt();
  const { seed, suggestion: s, replaces, race } = res;
  const rp = res.racePlan;
  const start = useMemo(() => (own ? s.weeks.map(() => [] as SuggestItem[]) : s.weeks.map((w) => w.items)), [s, own]);
  const startRoles = useMemo(() => s.weeks.map((w) => w.role), [s]);
  const b = useBlockWeeks(seed, start, startRoles);
  // Where each planned block starts, for the labels over the weeks.
  const labels = useMemo(() => {
    if (!names || !rp) return undefined;
    const out: Record<number, string> = {};
    let at = 0;
    rp.chunks.slice(0, rp.now).forEach((c, i) => { out[at] = names[i]; at += c.weeks; });
    return out;
  }, [names, rp]);
  const ev = useMemo(() => evaluateBlock(b.seed, b.weeks), [b.seed, b.weeks]);
  // The race phase's warnings follow the weeks as they are edited.
  const phaseWarn = useMemo(() => (b.seed.phase ? phaseWarnings(b.weeks.map((items, i) => ({
    weekStart: addDays(b.seed.startWeek, i * 7), build: b.roles[i] === "build", km: weekKm(items),
    longKm: items.filter((it) => it.type === "long").reduce<number | null>((m, it) => (m == null || it.km > m ? it.km : m), null),
  })), b.seed.phase) : null), [b.seed, b.weeks, b.roles]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  // A tired start makes the first week lighter; the block then needs one more week to end lighter as the rhythm says.
  const offerExtend = !rp && !!seed.lighterFirst && !extended && !kept && !b.lighter[b.n - 1] && b.n < BLOCK.maxEditWeeks;
  const apply = async () => {
    setBusy(true); setErr(null);
    try { await onApply(b.weeks, b.roles); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {res.road && <RaceRoad road={res.road} compact />}
      {offerExtend && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3">
          <div className="min-w-0 flex-1 basis-80 space-y-0.5">
            <div className="font-semibold text-warning">{t(seed.lighterFirstWhy === "asked" || seed.lighterFirstWhy === "light" ? "be.tired.titleAsked" : "be.tired.title")}</div>
            <p className="text-sm">{t("be.tired.text", { weeks: b.n + 1, rhythm })}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setKept(true)}>{tn("be.tired.keep", b.n)}</Button>
            <Button onClick={onExtend}>{tn("be.tired.extend", b.n + 1)}</Button>
          </div>
        </div>
      )}
      {extended && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-success/15 px-4 py-2 text-sm text-success">
          <span>{t("be.tired.done", { weeks: b.n, rhythm })}</span>
          <Button variant="outline" className="h-8" onClick={onUnextend}>{t("next.undo")}</Button>
        </div>
      )}
      {s.shortBy > 0 && !own && !b.changed && <p className="text-xs text-muted-foreground">{t("blk.shortBy", { dist: fmt.dist(s.goalKm, 0) })}</p>}
      <TwoColumns ev={ev}
        weeks={<>
          <p className="text-sm text-muted-foreground">{own ? t("be.ownIntro") : t("blk.intro")}</p>
          <ReplacedBricks kept={res.kept} replaces={res.replaces} />
          <WeekEditor b={b} ev={ev} plan={s.weeks} canResize={!rp} canRetype fillAdded={!own} labels={labels}
            lockedBefore={res.today} doneKm={res.doneDays} kept={res.kept} />
        </>}
        panel={<>
          {ev.race && rp && <RaceForm ev={ev} name={rp.race.name} />}
          <BlockStats seed={b.seed} ev={ev} race={race} panel towardRace={!!rp} />
          <BlockWarnings ev={ev} />
          <PhaseWarningsNote warnings={phaseWarn} />
          <BlockCharts seed={b.seed} ev={ev} stacked />
        </>} />
      <Footer seed={b.seed} s={s} weeks={b.weeks} edited={b.changed} busy={busy} replaces={replaces.length} onBack={onBack} onAdjust={onAdjust}
        onClose={onClose} onReset={b.reset} onApply={() => void apply()} applyLabel={t("blk.apply")} />
      <ErrorText>{err}</ErrorText>
    </div>
  );
}

/* ---------- Numbers and charts ---------- */

function Tile({ label, value, sub, tone = "ok", badge }: { label: string; value: string; sub: string; tone?: Tone; badge?: string }) {
  return (
    <div className="space-y-0.5 rounded-lg border border-card-edge bg-card shadow-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="truncate text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{sub}</div>
      {badge && <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-medium", tone === "ok" ? "bg-success/15 text-success" : PILL[tone])}>{badge}</span>}
    </div>
  );
}

function BlockStats({ seed, ev, race, panel, towardRace }: { seed: BlockSeed; ev: BlockEval; race: Race | null; panel?: boolean; towardRace?: boolean }) {
  const fmt = useFmt();
  const tol = seed.tolerance;
  // Calm (above the build band) is fine: form is a guard, not a target.
  const tone: Tone = ev.state === "over" ? "bad" : "ok";
  return (
    <div className={cn("grid grid-cols-2 gap-2", !panel && "md:grid-cols-4")}>
      <Tile label={t("blk.stat.goal")} value={fmt.dist(ev.km, 0)} sub={t("blk.stat.goalSub", { from: Math.round(seed.ctl), to: Math.round(ev.ctl) })} />
      <Tile label={t("blk.stat.tol")} value={tol.km > 0 && tol.peakWeek ? t("blk.stat.tolValue", { dist: fmt.dist(tol.peakKm, 0), week: weekNumber(tol.peakWeek) }) : "–"}
        sub={tol.km > 0 ? t("blk.stat.tolSub", { pct: growthPct }) : t("blk.stat.tolNone", { pct: growthPct })} />
      <Tile label={ev.deepest ? t("blk.stat.deepest", { week: weekNumber(ev.deepest.weekStart) }) : t("next.stat.form")}
        value={ev.deepest ? `${signedInt(ev.deepest.formPct)} %` : "–"} sub={ev.deepest ? t("blk.stat.deepestSub", { now: signedInt(formPct(seed.ctl - seed.atl, seed.ctl)) }) : ""}
        tone={tone} badge={t(`blk.b.${ev.state}` as "blk.b.ok")} />
      <Tile label={t("blk.stat.race")} value={race ? race.name : "–"}
        sub={race ? `${fmtDay(race.date, { day: "numeric", month: "short", year: "numeric" })} · ${t(towardRace ? "be.race.toward" : "blk.stat.raceFar")}` : t("blk.stat.raceNone")} />
    </div>
  );
}

const W = 340, H = 150;

function BlockCharts({ seed, ev, stacked }: { seed: BlockSeed; ev: BlockEval; stacked?: boolean }) {
  const fmt = useFmt();
  const past = seed.past.slice(-Math.max(2, 7 - seed.weeks));
  // Form as a share of fitness, the scale the band is drawn and judged on.
  const pts = [...past.map((p) => ({ ws: p.weekStart, km: p.km, form: formPct(p.ctl - p.atl, p.ctl), block: false, lighter: false })),
    ...ev.weeks.map((w) => ({ ws: w.weekStart, km: w.km, form: w.formPct, block: true, lighter: w.lighter }))];
  const n = pts.length;
  const dx = (W - 40) / Math.max(1, n - 1);
  const x = (i: number) => 20 + i * dx;
  const wk = (ws: ISODate) => t("plan.weekShort", { week: weekNumber(ws) });
  const labels = pts.map((p, i) => <text key={p.ws} x={x(i)} y={H - 4} fontSize={10} textAnchor="middle" fill={p.block ? "var(--foreground)" : "var(--muted-foreground)"} fontWeight={p.block ? 600 : 400}>{wk(p.ws)}</text>);
  const yForm = (v: number) => Math.min(128, Math.max(4, 30 + -v * 2.4));
  const firstBlock = past.length;
  const line = (from: number, to: number) => pts.slice(from, to).map((p, k) => `${x(from + k)},${yForm(p.form).toFixed(1)}`).join(" ");
  const tol = seed.tolerance.km;
  const kmTop = Math.max(20, tol, ...pts.map((p) => p.km)) * 1.15;
  const yKm = (v: number) => 128 - (v / kmTop) * 118;
  const deep = ev.deepest ? pts.findIndex((p) => p.ws === ev.deepest!.weekStart) : -1;
  const card = "space-y-1 rounded-lg border border-card-edge bg-card shadow-card p-3";
  const bar = Math.min(28, dx * 0.6);
  return (
    <div className={cn("grid gap-2", !stacked && "md:grid-cols-2")}>
      <figure className={card}>
        <figcaption className="text-sm font-semibold">{t("blk.chart.form")}</figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img"
          aria-label={t("blk.aria.form", { list: ev.weeks.map((w) => `${wk(w.weekStart)} ${Math.round(w.formPct)} %`).join(", "), goal: signedInt(COACH.goal), heavy: signedInt(FORM.heavy) })}>
          <rect x={8} y={yForm(COACH.goal)} width={W - 16} height={yForm(FORM.heavy) - yForm(COACH.goal)} fill="var(--signature-soft)" />
          <text x={12} y={yForm(COACH.goal) + 12} fontSize={10} fill="var(--signature-foreground)">{t("next.chart.band")}</text>
          <line x1={20} x2={W - 20} y1={yForm(0)} y2={yForm(0)} stroke="var(--border)" />
          <text x={W - 4} y={yForm(0) + 3} fontSize={10} textAnchor="end" fill="var(--muted-foreground)">0</text>
          {firstBlock > 1 && <polyline points={line(0, firstBlock)} fill="none" stroke="var(--metric-form)" strokeWidth={2.2} strokeLinejoin="round" />}
          <polyline points={line(Math.max(0, firstBlock - 1), n)} fill="none" stroke="var(--metric-form)" strokeWidth={2.2} strokeDasharray="4 4" />
          {deep >= 0 && <circle cx={x(deep)} cy={yForm(pts[deep].form)} r={4} fill="var(--metric-form)" />}
          {labels}
        </svg>
      </figure>
      <figure className={card}>
        <figcaption className="text-sm font-semibold">{t("blk.chart.km")}</figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={t("blk.aria.km", { list: pts.map((p) => `${wk(p.ws)} ${fmt.dist(p.km)}`).join(", ") })}>
          <line x1={6} x2={W - 6} y1={128} y2={128} stroke="var(--border)" />
          {tol > 0 && <>
            <line x1={6} x2={W - 6} y1={yKm(tol)} y2={yKm(tol)} stroke="var(--signature-foreground)" strokeWidth={1.2} strokeDasharray="3 3" />
            <text x={8} y={yKm(tol) - 4} fontSize={10} fill="var(--signature-foreground)">{t("blk.chart.peak", { dist: fmt.dist(tol, 0) })}</text>
          </>}
          {pts.map((p, i) => (
            <rect key={p.ws} x={x(i) - bar / 2} y={yKm(p.km)} width={bar} height={Math.max(0, 128 - yKm(p.km))} rx={2}
              fill={p.block ? "var(--signature)" : "var(--muted-foreground)"} fillOpacity={p.block ? (p.lighter ? 0.55 : 1) : 0.35} />
          ))}
          {pts.map((p, i) => p.block && <text key={p.ws} x={x(i)} y={yKm(p.km) - 5} fontSize={10} fontWeight={600} textAnchor="middle" fill="var(--foreground)">{fmt.num(p.km)}</text>)}
          {labels}
        </svg>
      </figure>
    </div>
  );
}

/* ---------- Footer: how it chose, buttons ---------- */

function Footer({ seed, s, weeks, edited, busy, replaces, onBack, onAdjust, onClose, onReset, onApply, applyLabel }: {
  seed: BlockSeed; s: BlockSuggestion; weeks: SuggestItem[][]; edited: boolean; busy: boolean; replaces: number;
  onBack?: () => void; onAdjust?: () => void; onClose: () => void; onReset: () => void; onApply: () => void; applyLabel: string;
}) {
  const lines = useSimLines(seed, s);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap gap-x-5 gap-y-2 text-sm">
        <details className="min-w-0">
          <summary className="cursor-pointer text-primary">{t("next.how")}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {lines.map((l, i) => <li key={i}>{l.text}{l.verdict ? `: ${l.verdict.toLowerCase()}` : ""}</li>)}
          </ul>
        </details>
      </div>
      <DialogActions>
        {replaces > 0 && <span className="text-xs text-muted-foreground">{tn("blk.replaces", replaces)}</span>}
        {onBack ? <Button variant="outline" onClick={onBack}>← {t("be.back")}</Button> : <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>}
        {onAdjust && <Button variant="ghost" onClick={onAdjust}>{t("be.adjust")}</Button>}
        {edited && <Button variant="outline" onClick={onReset}>{t("next.restore")}</Button>}
        <Button onClick={onApply} disabled={busy || !weeks.some((w) => w.length)}>{busy ? <Spinner /> : applyLabel}</Button>
      </DialogActions>
    </div>
  );
}

/* ---------- Re-plan the rest of a block ---------- */

type RpRes =
  | { ok: false; reason: "nothingLeft" }
  | { ok: true; block: Block; seed: BlockSeed; suggestion: BlockSuggestion; replaces: Workout[]; kept?: Workout[]; diff: PlanDiff; extend: number; compressed: { by: "block" | "race"; name: string } | null; done: { km: number; weeks: number; sick: boolean; days: Record<ISODate, number> }; goal: number | null; before: { weekStart: ISODate; km: number }[]; today: ISODate; race: Race | null; raceDays: ISODate[]; racePace: RacePaceView | null };

/** The input the engine is called with: which weeks, how many to add, lighter or not. "Räkna om resten" is the plain call. */
export interface ReplanOptions { extend?: number; thisWeek?: boolean; light?: boolean; edit?: boolean }

/**
 * "Ändra block" and "Räkna om resten": the same editor over what is left of a block, from the running week, with the
 * days that are over locked. `startWith` "plan" opens it on what is planned now (the engine's re-plan one button away);
 * "engine" opens it on the re-plan, after the simulation.
 */
export function ReplanDialog({ block, options = {}, startWith = "engine", onClose, onSaved }: { block: Block; options?: ReplanOptions; startWith?: "plan" | "engine"; onClose: () => void; onSaved: () => void }) {
  const edit = startWith === "plan";
  const q = [options.extend ? `extend=${options.extend}` : "", options.thisWeek ? "thisWeek=1" : "", options.light ? "light=1" : "", edit ? "edit=1" : ""].filter(Boolean).join("&");
  const [rev, setRev] = useState(0);
  const { data, error } = useFreshApi<RpRes>(`/blocks/${block.id}/replan?${q}${q ? "&" : ""}r=${rev}`);
  const [phase, setPhase] = useState<"sim" | "edit">(startWith === "plan" ? "edit" : "sim");
  return (
    <Dialog open onClose={onClose} title={t(startWith === "plan" ? "be.editTitle" : "rp.title", { name: blockName(block) })} className="sm:max-w-[min(100rem,96vw)]">
      <ErrorText>{error}</ErrorText>
      {!data && !error && <Spinner className="text-muted-foreground" />}
      {data && !data.ok && (
        <p className="text-sm text-muted-foreground">
          {t("rp.nothingLeft")}
        </p>
      )}
      {data?.ok && data.racePace?.question && <RacePaceCard view={data.racePace} onAnswered={() => setRev(rev + 1)} />}
      {data?.ok && !data.racePace?.question && data.racePace && phase !== "sim" && <RacePaceNote view={data.racePace} />}
      {data?.ok && !data.racePace?.question && phase === "sim" && <BlockSim seed={data.seed} s={data.suggestion} onDone={() => setPhase("edit")} />}
      {data?.ok && !data.racePace?.question && phase === "edit" && <ReplanEditor res={data} options={options} startWith={startWith} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function ReplanEditor({ res, options, startWith, onClose, onSaved }: { res: Extract<RpRes, { ok: true }>; options: ReplanOptions; startWith: "plan" | "engine"; onClose: () => void; onSaved: () => void }) {
  const fmt = useFmt();
  const { seed, suggestion: s } = res;
  const engine = useMemo(() => s.weeks.map((w) => w.items), [s]);
  const planned = useMemo(() => workoutWeeks(res.replaces, seed.startWeek, seed.weeks), [res.replaces, seed]);
  const startRoles = useMemo(() => s.weeks.map((w) => w.role), [s]);
  const b = useBlockWeeks(seed, startWith === "plan" ? planned : engine, startRoles);
  // The engine's weeks are in (opened on them, or "Räkna om resten" pressed): its reasons and banner apply.
  const [recalced, setRecalced] = useState(startWith === "engine");
  const ev = useMemo(() => evaluateBlock(b.seed, b.weeks), [b.seed, b.weeks]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const edited = b.changed;
  // What the edited plan changes against the one it replaces, live as the weeks are edited.
  const diff = useMemo(() => diffPlans(seed, workoutWeeks(res.replaces, seed.startWeek, seed.weeks - res.extend), b.weeks), [seed, res.replaces, res.extend, b.weeks]);
  const newGoal = Math.round((res.done.km + ev.km) * 10) / 10;
  const adjusted = res.goal != null && newGoal < res.goal * (1 - BLOCK.goalSlack);
  const apply = async () => {
    setBusy(true); setErr(null);
    try {
      await api(`/blocks/${res.block.id}/replan`, { body: { weeks: b.weeks, roles: b.roles, replace: res.replaces.map((w) => w.id), extend: res.extend, thisWeek: !!options.thisWeek, pause: !!res.compressed, edit: startWith === "plan" } });
      onSaved();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const why = (i: number) => {
    if (!recalced) return "–";
    const w = s.weeks[i], e = ev.weeks[i];
    if (w.lighter) return t("rp.why.lighter");
    if (w.reentry) return t("rp.why.reentry", { dist: fmt.dist(seed.tolerance.peakKm, 0) });
    return t("rp.why.growth", { pct: pctText(e.growth), cap: growthPct });
  };
  const banner = res.compressed ? t(res.compressed.by === "race" ? "rp.bannerCompressedRace" : "rp.bannerCompressedBlock", { name: res.compressed.name })
    : res.extend > 0 ? tn("rp.bannerExtend", res.extend)
    : res.done.sick ? t("rp.bannerSick")
    : res.goal != null ? t("rp.banner", { done: fmt.dist(res.done.km), goal: fmt.dist(res.goal, 0) })
    : t("rp.bannerNoGoal", { done: fmt.dist(res.done.km) });
  const goalTile = (
    <div className="space-y-1 rounded-lg border border-card-edge bg-card shadow-card p-3">
      <div className="text-xs text-muted-foreground">{t("blk.stat.goal")}</div>
      <div className="text-xl font-semibold tabular-nums">{fmt.dist(newGoal, 0)}{res.goal != null && <span className="ml-1.5 text-sm font-normal text-muted-foreground">/ {fmt.dist(res.goal, 0)}</span>}</div>
      {res.goal != null && <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden><div className="h-full bg-signature" style={{ width: `${Math.min(100, (res.done.km / Math.max(1, newGoal)) * 100)}%` }} /></div>}
      <div className="text-xs text-muted-foreground">{adjusted ? t("rp.goalAdjusted", { dist: fmt.dist(newGoal, 0) }) : res.goal != null ? t("rp.goalOk") : ""}</div>
    </div>
  );
  return (
    <div className="space-y-4">
      {recalced
        ? <p className="rounded-lg bg-signature-soft px-4 py-3 text-sm text-signature-foreground">{banner}</p>
        : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">
            <span className="min-w-0 flex-1 basis-80">
              {t("be.editHint", { done: fmt.dist(res.done.km) })}
              {res.race && <span className="mt-1 block text-xs">{t("be.editRace", { name: res.race.name, date: fmtDay(res.race.date, { day: "numeric", month: "short" }) })}</span>}
            </span>
            <Button variant="outline" onClick={() => { b.load(engine); setRecalced(true); }}>{t("rp.button")}</Button>
          </div>
        )}
      <TwoColumns ev={ev}
        weeks={<><ReplacedBricks kept={res.kept} replaces={res.replaces} /><WeekEditor b={b} ev={ev} plan={s.weeks} canResize={false} canRetype fillAdded lockedBefore={res.today} doneKm={res.done.days} kept={res.kept}
          lockedDays={Object.fromEntries(res.raceDays.map((d) => [d, t("workout.race")]))} /></>}
        panel={<>
          {goalTile}
          <WhatIf diff={diff} />
          <BlockWarnings ev={ev} />
          <BlockCharts seed={b.seed} ev={ev} stacked />
        </>} />
      <div className="overflow-x-auto rounded-lg border border-card-edge bg-card shadow-card px-3">
        <table className="w-full min-w-[34rem] text-sm tabular-nums">
          <thead><tr className="text-left text-xs text-muted-foreground">
            <th className="py-2 font-normal">{t("rp.col.week")}</th><th className="py-2 font-normal">{t("rp.col.before")}</th>
            <th className="py-2 font-normal">{t("rp.col.now")}</th><th className="py-2 font-normal">{t("rp.col.changes")}</th>
            <th className="py-2 font-normal">{t("rp.col.why")}</th>
          </tr></thead>
          <tbody>
            {diff.weeks.map((w, i) => (
              <tr key={w.weekStart} className="border-t border-border align-top">
                <td className="py-2.5 font-semibold">{t("plan.weekShort", { week: weekNumber(w.weekStart) })}</td>
                <td className="py-2.5 text-muted-foreground">{w.kmBefore > 0 ? <span className="line-through">{fmt.dist(w.kmBefore)}</span> : "–"}</td>
                <td className="py-2.5 font-semibold">{fmt.dist(w.kmAfter)}</td>
                <td className="py-2.5 pr-2 text-xs text-muted-foreground">{w.changes.length ? w.changes.map((c, k) => <div key={`${c.date}-${k}`}>{changeText(c, fmt)}</div>) : "–"}</td>
                <td className="py-2.5 text-xs text-muted-foreground">{why(i)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Footer seed={b.seed} s={s} weeks={b.weeks} edited={edited} busy={busy} replaces={res.replaces.length}
        onClose={onClose} onReset={() => { b.reset(); setRecalced(startWith === "engine"); }} onApply={() => void apply()} applyLabel={t(recalced ? "rp.apply" : "be.save")} />
      <ErrorText>{err}</ErrorText>
    </div>
  );
}

/** Form on race day, the number a taper is planned for, and whether it lands in the window the coach judges by. */
function RaceForm({ ev, name }: { ev: BlockEval; name: string }) {
  const r = ev.race!;
  // In % of fitness, as the window (`COACH.race`) and every other form band.
  const inside = r.formPct >= COACH.race.low && r.formPct <= COACH.race.high;
  return (
    <div className={cn("space-y-0.5 rounded-lg border p-3", inside ? "border-success/40 bg-success/10" : "border-warning/40 bg-warning/10")}>
      <div className="text-xs text-muted-foreground">{t("be.race.form", { name })}</div>
      <div className={cn("text-xl font-semibold tabular-nums", inside ? "text-success" : "text-warning")}>{signed(r.formPct)} %</div>
      <div className="text-xs text-muted-foreground">{t(inside ? "be.race.formOk" : r.formPct < COACH.race.low ? "be.race.formLow" : "be.race.formHigh", { low: signedInt(COACH.race.low), high: signedInt(COACH.race.high), date: fmtDay(r.date, { day: "numeric", month: "short" }) })}</div>
    </div>
  );
}

/** "Mon long run 16 → 14 km": one changed day as text. */
function changeText(c: DayChange, fmt: Fmt): string {
  const day = WEEKDAY_SHORT_LC(c.date);
  const km = (x: { type: string; km: number } | null) => (x ? `${t(`workout.${x.type}` as "workout.easy").toLowerCase()} ${fmt.dist(x.km)}` : "");
  if (c.kind === "added") return t("rp.change.added", { day, what: km(c.after) });
  if (c.kind === "removed") return t("rp.change.removed", { day, what: km(c.before) });
  return t("rp.change.changed", { day, from: km(c.before), to: km(c.after) });
}
const WEEKDAY_SHORT_LC = (d: ISODate) => WEEKDAY_LONG[weekday(d)].toLowerCase().slice(0, 3);

/** What the plan does to the block, before → after: km, the biggest week, the form in the deepest week, where it ends. */
function WhatIf({ diff }: { diff: PlanDiff }) {
  const fmt = useFmt();
  const { before, after } = diff;
  const wk = (ws: ISODate | undefined) => (ws ? t("plan.weekShort", { week: weekNumber(ws) }) : "–");
  const was = (v: string | null) => (v == null ? t("rp.if.nothing") : t("rp.if.was", { value: v }));
  return (
    <div className="grid grid-cols-2 gap-2" aria-label={t("rp.if.title")}>
      <Tile label={t("rp.if.km")} value={fmt.dist(after.km, 0)} sub={was(before ? fmt.dist(before.km, 0) : null)} />
      <Tile label={t("rp.if.peak")} value={after.peak ? fmt.dist(after.peak.km, 0) : "–"} sub={`${wk(after.peak?.weekStart)} · ${was(before?.peak ? `${fmt.dist(before.peak.km, 0)}, ${wk(before.peak.weekStart)}` : null)}`} />
      <Tile label={t("rp.if.form")} value={after.deepestPct == null ? "–" : `${signedInt(after.deepestPct)} %`} sub={was(before?.deepestPct == null ? null : `${signedInt(before.deepestPct)} %`)} />
      <Tile label={t("rp.if.ends")} value={wk(after.endsOn)} sub={was(before ? wk(before.endsOn) : null)} />
    </div>
  );
}
