import { useLightMode, LightModeNote } from "../lightmode";
import { TriLegs } from "../trirace";
import { usePlanThresholds } from "../slot";
import { sportSettingsPath } from "../sportdetail";
import { useAuth } from "../auth";
import { ManualLogDialog } from "../manuallog";
import { useState, type CSSProperties, type ReactNode } from "react";
import { TodayCard } from "../today";
import { PauseIcon, PauseSheet } from "../pause";
import { LastSession, mixedText, monthText, SportLegend, TimeBars, TimeFigure, TimeMonth } from "../triday";
import { mixedStatus, runParts, type RunPart } from "@/shared/triday";
import { disciplineOf, isKeySession } from "@/shared/sports";
import { WeekReviewCard } from "../weekreview";
import { WrappedCard } from "../wrappedcard";
import { Link } from "react-router-dom";
import { api, useAction, useApi } from "../http";
import { useReloadOnSync, useSync } from "../garminSync";
import { useFmt, useSettings } from "../prefs";
import { HomeSkeleton } from "../skeletons";
import { Badge, BusyButton, Button, Card, CardTitle, Dialog, ErrorText, InfoTip, Input, LiftCard, LineChart, QuickAction, QuickActions, QuickLink, Ring, buttonClass, SegmentedControl, Stat, Sparkline, raisedIconClass } from "../ui";
import { fmtKg } from "../gymlog";
import { EasyBadge, OutcomeBadge, StatusBadge, SyncIcon, fmtAgo, fmtCountdown, fmtDay, workoutText, painArea } from "../bits";
import { locale, t, tm, tn } from "../i18n";
import type { HomeData } from "../types";
import type { BodyWeight, TriSport } from "@/shared/types";
import { fmtClock, fmtDuration } from "@/shared/format";
import { PainPicker } from "../painpicker";
import { CHECKIN_PAIN_LEVELS, SORENESS_LEVELS, nearestLevel, type Msg } from "@/shared/types";
import { addDays, toDate, todayIn, weekNumber, weekStartOf } from "@/shared/dates";
import { PAUSE_SKIPS, plannedKmOf, type SessionView } from "@/shared/compliance";
import { MarkIcon, SoFarBar, markOf } from "../progress";
import { FORM, formState } from "@/shared/load";
import { READINESS, type Signal, type SignalKey } from "@/shared/recovery";

/** Week/month reasons: distances are stored in km and shown in the user's unit. */
function useReason() {
  const fmt = useFmt();
  return (r: Msg) => r.key === "reason.kmOf" && r.params
    ? t("reason.kmOf", { actual: fmt.num(Number(r.params.actual)), target: fmt.num(Number(r.params.target)), unit: fmt.unit, pct: r.params.pct })
    : tm(r);
}

function HomeHeader({ today, weekStart, block, children }: { today: string; weekStart: string; block?: string | null; children?: ReactNode }) {
  const { user } = useAuth();
  return (
    <header className="flex items-start justify-between gap-3 pt-1">
      <div className="min-w-0 space-y-1">
        <p className="text-[13px] leading-[18px] font-semibold text-muted-foreground">
          {t("plan.weekShort", { week: weekNumber(weekStart) })}
          {block && <> · {t("home.block", { name: block })}</>}
        </p>
        <h1 className="text-[26px] leading-8 text-balance first-letter:uppercase">{fmtDay(today, { weekday: "long", day: "numeric", month: "long" })}</h1>
      </div>
      <div className="flex items-center gap-2">
        {children}
        <Link to="/settings" aria-label={t("nav.settings")} data-tour="nav-settings" className={`${raisedIconClass} text-[15px] font-semibold md:hidden`}>{(user?.name || user?.email || "?").trim().charAt(0).toUpperCase()}</Link>
      </div>
    </header>
  );
}

export function Home() {
  const reason = useReason();
  const { data, error, reload } = useApi<HomeData>("/home");
  const fmt = useFmt();
  const { settings } = useSettings();
  const [view, setView] = useState<"week" | "month">("week");
  const sync = useSync();
  useReloadOnSync(reload);
  const light = useLightMode();
  const { demoMode } = useAuth();
  const [logging, setLogging] = useState(false);
  // `/#checkin` (from Wrapped's weigh-in tip) opens the check-in, where the weight is logged.
  const [checkingIn, setCheckingIn] = useState(() => typeof location !== "undefined" && location.hash === "#checkin");
  // The pause sheet: from "Pausa" (`{}`), or from the injury offer at its proposal (`{ area }`).
  const [pausing, setPausing] = useState<{ area?: string } | null>(null);


  // The date line and the settings link stand from the first frame; only the cards below wait for data.
  if (!data) {
    const today = todayIn(settings.timezone);
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <HomeHeader today={today} weekStart={weekStartOf(today, settings.weekStart)} />
        {error ? <ErrorText>{error}</ErrorText> : <HomeSkeleton header={false} />}
      </div>
    );
  }
  // With more sports on this is running's fitness, which steers the plan, and not how fit the whole of you is.
  const more = settings.sports.length > 0, fitName = t(more ? "tri.home.runFitness" : "load.fitness"), fitInfo = [t("load.info.fitness"), more && t("tri.home.runFitnessInfo")].filter(Boolean).join(" ");
  const { week, garmin } = data, inTime = !!week.sportWeek, monthInTime = data.tri?.month;
  // Yesterday's check-in still feeds today's form, but only one made today counts as done here.
  const checkedIn = data.readiness.signals.find((s) => s.key === "soreness")?.detail.params?.date === data.today;
  const doesGym = settings.gymDays.length > 0 || week.sessions.some((s) => s.workout.type === "strength");

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <HomeHeader today={data.today} weekStart={week.weekStart} block={data.block ? data.block.name ?? t(`block.kind.${data.block.kind}`) : null} />
      <ErrorText>{error}</ErrorText>
      <ErrorText>{sync.error}</ErrorText>
      {garmin.connected && garmin.daysLeft != null && garmin.daysLeft <= 7 && (
        <Card className="border-warning/40 bg-warning/10 text-sm">
          {garmin.daysLeft < 0 ? t("garmin.keyExpired") : tn("garmin.keyExpiresIn", garmin.daysLeft)}{" "}
          {t("garmin.keyRenew")} <Link className="underline" to="/settings/connections">{t("nav.settings")}</Link>.
        </Card>
      )}
      {garmin.connected && garmin.lastError && !sync.error && <ErrorText>{t("garmin.lastSyncFailed", { error: garmin.lastError })}</ErrorText>}

      {!data.hasData && <FirstSteps data={data} light={light} onLog={() => setLogging(true)} sync={garmin.connected ? sync : null} />}

      {data.hasData && <WrappedCard today={data.today} />}

      {light && data.hasData && <LightModeNote />}
      {logging && <ManualLogDialog onClose={() => setLogging(false)} onSaved={() => { setLogging(false); void reload(); }} />}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
        <div className="empty:hidden md:col-span-2 lg:col-span-6"><WeekReviewCard data={data} onChanged={reload} /></div>
        {/* Idag and its quick actions share one column, so the week keeps its place beside them on wide screens. */}
        <div className="flex flex-col gap-4 md:col-span-2 lg:col-span-3">
          <TodayCard data={data} onChanged={reload} onInjuryPause={(area) => setPausing({ area })} signals={<SignalList data={data} light={light} />} />
          {data.hasData && (
            <QuickActions label={t("home.quickActions")} className="mx-auto w-full max-w-md">
              <QuickAction icon={<PulseIcon />} label={checkedIn ? t("checkin.recent") : t("checkin.button")} done={checkedIn}
                aria-label={checkedIn ? `${t("checkin.button")}, ${t("checkin.recent").toLocaleLowerCase(locale)}` : t("checkin.button")} onClick={() => setCheckingIn(true)} />
              <QuickAction icon={<PlusIcon />} label={t("home.qa.log")} onClick={() => setLogging(true)} />
              {garmin.connected
                ? <QuickAction data-tour="home-sync" icon={<SyncIcon />} label={sync.busy ? `${t("garmin.syncing")}…` : t("garmin.syncButton")} disabled={sync.busy} busy={sync.busy}
                    title={t("garmin.lastSync", { ago: fmtAgo(garmin.lastSyncAt) })} onClick={() => sync.run()} />
                : !demoMode && <QuickLink icon={<WatchIcon />} label={t("home.qa.watch")} to="/settings/connections" />}
              {doesGym && <QuickLink icon={<GymIcon />} label={t("home.qa.gym")} to="/gym/session" />}
              {!data.pause && <QuickAction icon={<PauseIcon />} label={t("pause.button")} aria-label={t("pause.title")} onClick={() => setPausing({})} />}
            </QuickActions>
          )}
        </div>
        {pausing && <PauseSheet data={data} start={pausing.area ? { area: pausing.area } : undefined} onClose={() => setPausing(null)} onSaved={() => { setPausing(null); void reload(); }} />}
        <CheckinDialog open={checkingIn} today={data.today} checkin={data.checkin} onClose={() => setCheckingIn(false)} onSaved={() => { setCheckingIn(false); void reload(); }} />

        <Card data-tour="home-week" className="flex flex-col gap-3 md:col-span-2 lg:col-span-3">
          <CardTitle className="mb-0" action={<SegmentedControl value={view} onChange={setView} options={[{ value: "week", label: t("view.week") }, { value: "month", label: t("view.month") }]} />}>
            <span className="text-lg">{view === "week" ? t("home.week") : t("home.thisMonth")}</span>
          </CardTitle>
          {view === "week" ? (
            <div className="space-y-4">
              <WeekFigure week={week} ringGoal={data.ringGoal} />
              {week.sportWeek && data.tri?.days ? <><TimeBars days={data.tri.days} today={data.today} /><SportLegend rows={week.sportWeek.rows} /></> : <WeekBars data={data} />}
              <WeekList data={data} />
            </div>
          ) : monthInTime ? <TimeMonth month={monthInTime} colors={WEEK_COLORS} /> : (
            <div className="flex flex-wrap items-center gap-5">
              <Ring value={data.month.actualKm} goal={data.month.plannedKm || null} size={116}
                segments={data.month.weeks.map((w, i) => ({ key: w.weekStart, value: w.actualKm, color: WEEK_COLORS[i % WEEK_COLORS.length] }))}>
                <div>
                  <div className="font-display text-3xl leading-none font-medium tabular-nums">{fmt.num(data.month.actualKm)}</div>
                  <div className="text-xs text-muted-foreground">{data.month.plannedKm ? `/ ${fmt.num(data.month.soFarKm)} ${fmt.unit}` : fmt.unit}</div>
                </div>
              </Ring>
              <ul className="min-w-40 flex-1 space-y-1">
                {data.month.weeks.map((w, i) => (
                  <li key={w.weekStart} title={`${t("plan.weekOf", { week: weekNumber(w.weekStart) })}: ${fmt.dist(w.actualKm)}${w.targetKm ? ` / ${fmt.dist(w.targetKm)}` : ""}`}
                    className="flex items-center gap-2 text-sm">
                    <span className="size-2 rounded-full" style={{ background: WEEK_COLORS[i % WEEK_COLORS.length] }} aria-hidden />
                    <span className="w-10 font-medium">{t("plan.weekShort", { week: weekNumber(w.weekStart) })}</span>
                    <span className="tabular-nums text-muted-foreground">{fmt.num(w.actualKm)}{w.targetKm ? ` / ${fmt.num(w.targetKm)}` : ""} {fmt.unit}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <StatusBadge status={view === "week" ? mixedStatus(week, data.today) : (monthInTime ?? data.month).status} />
            {/* In time the reasons about km say nothing: the key sessions stand, whatever sport they are. */}
            {(view === "week" ? week.reasons.filter((r) => (inTime ? r.key.startsWith("reason.key") : r.key !== "reason.kmOf")) : monthInTime ? [] : data.month.reasons).map((r) => <span key={r.key}>{reason(r)}</span>)}
            {view === "month" && monthInTime && monthInTime.weekS > 0 && <span className="tabular-nums">{monthText(monthInTime)}</span>}
            {view === "week" && !inTime && data.ringGoalSource === "average" && <span>{t("home.goalIsAverage")}</span>}
            {view === "week" && week.backoff && <span>{t("home.backoffWeek")}</span>}
            {view === "week" && !inTime && week.runs > 0 && <span>{tn("home.runs", week.runs)} · {fmtDuration(week.actualMin * 60)}</span>}
            {view === "month" && !monthInTime && <span>{tn("home.runs", data.month.runs)}</span>}
            <Link to="/plan" className="ml-auto hover:underline">{t("nav.plan")} →</Link>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle action={<Link to="/plan/races" className="text-xs text-muted-foreground hover:underline">{t("races.title")} →</Link>}>{t("races.title")}</CardTitle>
          {data.races.length ? (
            <div className="space-y-3">
              <NextRace race={data.races[0]} threshold={data.threshold?.paceSecPerKm ?? null} />
              {data.races.slice(1).map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 border-t border-border pt-3 text-sm">
                  <span className="font-medium">{r.name} <Badge>{r.priority}</Badge></span>
                  <span className="text-xs text-muted-foreground">{fmtCountdown(r.countdown)}{r.goalSeconds && ` · ${t("races.goal", { time: fmtClock(r.goalSeconds) })}`}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">{t("races.noneUpcoming")} <Link to="/plan/races" className="underline">{t("races.addOne")}</Link>.</p>}
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>{t(data.tri?.last ? "tri.home.lastSession" : "home.lastRun")}</CardTitle>
          {data.tri?.last ? <LastSession last={data.tri.last} /> : data.lastRun ? (
            <Link to={`/activities/${encodeURIComponent(data.lastRun.id)}`} className="block space-y-2 hover:opacity-80">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{data.lastRun.name}</span>
                <span className="text-xs text-muted-foreground">{fmtDay(data.lastRun.date)}</span>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                <Stat label={t("stat.distance")} value={<WithUnit text={fmt.dist(data.lastRun.distanceM / 1000)} />} />
                <Stat label={t("stat.pace")} value={<WithUnit text={fmt.pace(data.lastRun.durationS / (data.lastRun.distanceM / 1000))} />} />
                <Stat label={t("stat.avgHr")} value={data.lastRun.avgHr ? Math.round(data.lastRun.avgHr) : "–"} />
              </div>
              <div className="flex gap-2"><EasyBadge score={data.lastRun.easyScore} /><Badge>{t("load.badge", { load: data.lastRun.load.load })}</Badge></div>
            </Link>
          ) : <p className="text-sm text-muted-foreground">{t("home.noRuns")}</p>}
          {data.tri?.last ? <SportThresholdBox sport={disciplineOf(data.tri.last.typeKey) === "swim" ? "swim" : "bike"} /> : null}
          {(!data.tri?.last || data.proposal) && <ThresholdBox data={data} onSaved={reload} />}
        </Card>

        <LiftCard data-tour="home-load" className="md:col-span-2 lg:col-span-2" infoClassName="mt-4" title={t("load.title")} info={data.fitness ? (
          <div className="space-y-2">
            <p><span className="font-semibold">{fitName}.</span> {fitInfo}</p>
            <p><span className="font-semibold">{t("load.fatigue")}.</span> {t("load.info.fatigue")}</p>
            <p><span className="font-semibold">{t("load.form")}.</span> {t("load.info.form", { from: FORM.building, to: FORM.heavy, fresh: FORM.fresh })}</p>
          </div>
        ) : undefined}>
          {({ lifted, infoText }) => <>
            <CardTitle className={lifted ? "pr-10" : undefined} action={<Link to="/stats" className="text-xs text-muted-foreground hover:underline">{t("nav.trends")} →</Link>}>{t("load.title")}</CardTitle>
            {data.fitness ? (
              <>
                {data.loadTrend.length > 7 && (
                  <LineChart height={120} directLabels={false} xFormat={dayLabel} yFormat={(v) => `${Math.round(v)}`}
                    series={[
                      { key: "ctl", label: fitName, color: "var(--metric-fitness)", area: true, points: data.loadTrend.map((p) => ({ x: ms(p.date), y: p.ctl })) },
                      { key: "atl", label: t("load.fatigue"), color: "var(--metric-fatigue)", points: data.loadTrend.map((p) => ({ x: ms(p.date), y: p.atl })) },
                    ]} />
                )}
                <div className="mt-3 grid grid-cols-3 gap-3">
                  <Stat label={fitName} value={Math.round(data.fitness.ctl)} info={fitInfo} />
                  <Stat label={t("load.fatigue")} value={Math.round(data.fitness.atl)} info={t("load.info.fatigue")} />
                  <Stat label={t("load.form")} value={Math.round(data.fitness.tsb)} sub={`${t(`load.state.${formState(data.fitness.tsb, data.fitness.ctl)}`)} · ${Math.round(data.fitness.formPct)} %`}
                    info={t("load.info.form", { from: FORM.building, to: FORM.heavy, fresh: FORM.fresh })} />
                </div>
              </>
            ) : <p className="text-sm text-muted-foreground">{t("load.none")}</p>}
            {infoText}
          </>}
        </LiftCard>
      </div>
    </div>
  );
}

const ms = (d: string) => toDate(d).getTime();
const dayLabel = (x: number) => new Date(x).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });


function NextRace({ race: r, threshold }: { race: HomeData["races"][number]; threshold: number | null }) {
  const fmt = useFmt();
  const goal = r.goalSeconds ? fmtClock(r.goalSeconds) : null;
  return (
    <div className="flex items-center gap-3">
      <DistanceBadge km={r.distanceKm} tri={r.kind === "tri"} />
      <div className="min-w-0 space-y-0.5 text-sm">
        <div className="text-[13px] leading-[18px] font-semibold text-muted-foreground">{fmtCountdown(r.countdown)}</div>
        <div className="text-lg leading-6 font-bold">{r.name} <Badge>{r.priority}</Badge></div>
        {/* The date sits under the name, so the countdown above stays one short line in a narrow card. */}
        <div className="text-xs text-muted-foreground tabular-nums">{fmtDay(r.date, { weekday: "short", day: "numeric", month: "short" })} · {r.legs ? t("tri.races.tri") : fmt.dist(r.distanceKm)}</div>
        {r.legs && <><TriLegs legs={r.legs} />{goal && <div className="tabular-nums">{t("tri.races.total")} {goal}</div>}</>}
        {goal && r.neededThreshold && (
          <div className="tabular-nums">
            {threshold ? t("races.needHave", { goal, need: fmt.pace(r.neededThreshold), have: fmt.pace(threshold) }) : t("races.needOnly", { goal, need: fmt.pace(r.neededThreshold) })}
          </div>
        )}
        {r.prediction?.seconds != null && (
          <div className="text-sm">
            <span className="text-muted-foreground">{t("pred.prediction")}</span>{" "}
            <span className="font-semibold tabular-nums">{fmtClock(r.prediction.seconds)}</span>
            {r.prediction.trendPerWeek ? <span className={`text-xs ${r.prediction.trendPerWeek < 0 ? "text-success" : "text-muted-foreground"}`}> {t("pred.perWeekShort", { s: `${r.prediction.trendPerWeek < 0 ? "−" : "+"}${Math.abs(r.prediction.trendPerWeek)}` })}</span> : null}
          </div>
        )}
      </div>
    </div>
  );
}

/** The week's km on Idag: against the plan so far when the week has a target (docs/decisions/fartlek-numbers.md), else against the average. */
export function WeekFigure({ week, ringGoal }: { week: HomeData["week"]; ringGoal: number | null }) {
  const fmt = useFmt();
  if (week.sportWeek) return <TimeFigure week={week.sportWeek} />;
  if (!week.targetKm) return (
    <div className="flex items-baseline gap-1.5">
      <span className="font-display text-[34px] leading-[38px] tabular-nums">{fmt.num(week.actualKm)}</span>
      <span className="text-[15px] text-muted-foreground">{ringGoal ? t("home.ofGoal", { goal: fmt.num(ringGoal), unit: fmt.unit }) : fmt.unit}</span>
    </div>
  );
  const soFar = week.soFarKm ?? 0;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-1.5">
        <span className="font-display text-[34px] leading-[38px] tabular-nums">{fmt.num(week.actualKm)}</span>
        <span className="text-[15px] tabular-nums text-muted-foreground">/ {fmt.num(soFar)} {fmt.unit}</span>
      </div>
      <SoFarBar done={week.actualKm} soFar={soFar} total={week.targetKm} />
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <MarkIcon mark={markOf(week.actualKm, soFar, false)} />{t("home.ofWeek", { goal: fmt.num(week.targetKm), unit: fmt.unit })}
      </span>
    </div>
  );
}

/** The week's sessions in date order: done ones ticked, today's marked, the rest open. */
/** A session a pause skipped (sick mode): skipped for illness or injury, with no run linked. */
const isPaused = (s: SessionView) => s.workout.status === "skipped" && PAUSE_SKIPS.includes(s.workout.skipReason ?? "");

export function WeekList({ data }: { data: HomeData }) {
  const fmt = useFmt();
  const sessions = data.week.sessions.filter((s) => s.workout.type !== "rest" && s.workout.status !== "dropped");
  if (!sessions.length) return <p className="flex-1 text-sm text-muted-foreground">{t("home.nothingPlanned")}</p>;
  // With several sports a day often holds two or three: the day is named once, and what a colour says is also said in words.
  const mixed = !!data.week.sportWeek;
  return (
    <ul className="min-w-40 flex-1 space-y-1.5">
      {sessions.map((s, i) => {
        const done = s.outcome === "done" || s.outcome === "short", named = !mixed || sessions[i - 1]?.workout.date !== s.workout.date;
        const today = s.workout.date === data.today;
        // Paused (sick mode): muted and named, never late (docs/decisions/fartlek-sick-mode.md).
        const paused = !done && isPaused(s);
        const late = !done && !paused && s.workout.date < data.today;
        const key = isKeySession(s.workout), weekday = fmtDay(s.workout.date, { weekday: "short" });
        return (
          <li key={s.workout.id} className={`flex items-center gap-2 text-sm ${done || paused ? "text-muted-foreground" : late ? "text-warning" : ""} ${today && !done && !paused ? "font-semibold" : ""}`}>
            <span className="flex w-4 justify-center" aria-hidden>
              {done ? <CheckIcon /> : <span className={`size-2 rounded-full ${paused ? "border-[1.5px] border-dotted border-muted-foreground" : today ? "bg-signature" : late ? "bg-warning" : key ? "border-[1.5px] border-signature" : "border-[1.5px] border-muted-foreground"}`} />}
            </span>
            <span className="w-9 capitalize tabular-nums">{named ? weekday : <span className="sr-only">{weekday}</span>}</span>
            <span className="min-w-0 flex-1 truncate">{mixed ? mixedText(s.workout, fmt) : workoutText(s.workout, (km) => fmt.dist(km))}{mixed && key && <span className="sr-only">, {t("home.keySession")}</span>}</span>
            {mixed && (late ? <span className="shrink-0 text-xs">{t("tri.home.missed")}</span> : s.workout.brickOf != null && <span className="shrink-0 text-xs font-normal text-muted-foreground">{t("tri.home.brick")}</span>)}
            {done && s.outcome === "short" && <OutcomeBadge outcome={s.outcome} />}
            {paused && <span className="shrink-0 text-xs">{t("pause.outcome")}</span>}
          </li>
        );
      })}
      {data.week.extras.length > 0 && <li className="pl-6 text-xs text-muted-foreground">{tn("home.extras", data.week.extras.length)}</li>}
    </ul>
  );
}

/**
 * The week as one bar per day, as tall as the day's planned or run km, whichever is more. Planned is an outline
 * (the signature on today, amber when it was missed), what was run a solid bar inside it; a day with a gym session
 * has a small dot under its name. Days without a run keep a flat stub so the row reads as a week. Two runs on a day split the bar
 * in two, the first at the bottom, each planned, done or missed on its own.
 */
function WeekBars({ data }: { data: HomeData }) {
  const fmt = useFmt();
  const days = Array.from({ length: 7 }, (_, i) => addDays(data.week.weekStart, i));
  // A paused session isn't planned km any more: the bar would promise what the pause took away.
  const runs = data.week.sessions.filter((s) => s.workout.type !== "rest" && s.workout.type !== "strength" && s.workout.type !== "cross" && s.workout.status !== "dropped" && (!!s.activity || !isPaused(s)));
  const runKm = (a: { isRun: boolean; distanceM: number } | null) => (a?.isRun ? a.distanceM / 1000 : 0);
  const perDay = days.map((d) => {
    const own = runs.filter((s) => s.workout.date === d), mine = new Set(own.map((s) => s.activity?.id));
    // Run km go on the day they were run, which is not always the planned session's day.
    const others = [...data.week.sessions.map((s) => s.activity), ...data.week.extras].filter((a) => a?.date === d && !mine.has(a.id)).map(runKm);
    const parts = runParts(own.map((s) => ({ planned: plannedKmOf(s.workout), ran: s.activity?.date === d ? runKm(s.activity) : 0 })), others);
    const planned = parts.reduce((sum, p) => sum + p.planned, 0), ran = parts.reduce((sum, p) => sum + p.ran, 0);
    const gym = data.week.sessions.some((s) => s.workout.date === d && s.workout.type === "strength" && s.workout.status !== "dropped");
    return { date: d, parts, planned, ran, gym };
  });
  const size = (p: RunPart) => Math.max(p.planned, p.ran);
  const total = (d: { parts: RunPart[] }) => d.parts.reduce((sum, p) => sum + size(p), 0);
  const max = Math.max(...perDay.map(total), 1);
  const h = (km: number) => Math.max(10, Math.round((km / max) * 72));
  return (
    <div className="grid h-24 grid-cols-7 items-end gap-2" aria-hidden>
      {perDay.map((d) => {
        const today = d.date === data.today;
        const outline = (p: RunPart) => (!p.planned ? "" : `border-[1.5px] ${today ? "border-signature" : p.ran === 0 && d.date < data.today ? "border-warning" : "border-muted-foreground/70"}`);
        const bar = (p: RunPart, className: string, style: CSSProperties, key?: number) => (
          <div key={key} className={`relative w-full overflow-hidden ${className} ${outline(p)}`} style={style}>
            {p.ran > 0 && <div className="absolute inset-x-0 bottom-0 bg-primary" style={{ height: `${Math.min(100, (p.ran / size(p)) * 100)}%` }} />}
          </div>
        );
        return (
          <div key={d.date} className="flex h-full flex-col items-center justify-end gap-1" title={[d.planned ? fmt.dist(d.planned) : null, d.ran ? fmt.dist(d.ran) : null].filter(Boolean).join(" → ") || undefined}>
            {d.parts.length > 1 ? (
              <div className="flex w-full flex-col-reverse gap-0.5" style={{ height: h(total(d)) }}>
                {d.parts.map((p, i) => bar(p, `min-h-1.5 rounded-[2px] ${i === 0 ? "rounded-b-lg" : ""} ${i === d.parts.length - 1 ? "rounded-t-lg" : ""}`, { flex: `${size(p)} 1 0` }, i))}
              </div>
            ) : d.parts.length ? bar(d.parts[0]!, "rounded-lg", { height: h(size(d.parts[0]!)) }) : <div className="h-1.5 w-full rounded-full bg-border" />}
            <span className={`text-xs ${today ? "font-bold text-signature-foreground" : "text-muted-foreground"}`}>{fmtDay(d.date, { weekday: "short" }).replace(".", "").slice(0, 2)}</span>
            <span className={`size-1.5 rounded-full ${d.gym ? "bg-chart-1" : "bg-transparent"}`} />
          </div>
        );
      })}
    </div>
  );
}

/** A race's distance on a six-sided badge in the user's unit, the race's own mark on Home. */
function DistanceBadge({ km, tri }: { km: number; tri?: boolean }) {
  const fmt = useFmt();
  return (
    <div className="flex h-[68px] w-[60px] shrink-0 flex-col items-center justify-center bg-signature-soft text-signature-foreground [clip-path:polygon(50%_0,100%_18%,100%_72%,50%_100%,0_72%,0_18%)]">
      <span className="text-base leading-none font-extrabold tabular-nums">{fmt.num(km)}</span>
      <span className="mt-0.5 text-[11px] leading-none font-semibold">{fmt.unit}</span>
      {tri && <span className="mt-0.5 text-[10px] leading-none font-semibold">Tri</span>}
    </div>
  );
}

/** "15,7 km" or "5:45/km" with the unit small and light beside the number, so bold numbers keep their room. */
function WithUnit({ text }: { text: string }) {
  const m = /^(.*?)(\s?\/?\s?[^\d\s:,.]+)$/.exec(text);
  if (!m) return <>{text}</>;
  return <>{m[1]}<span className="text-sm font-normal text-muted-foreground">{m[2]}</span></>;
}

/** An empty Home: the plan is there but no run yet. One main action, the one the runner's answer in the wizard points to. */
function FirstSteps({ data, light, onLog, sync }: { data: HomeData; light: boolean; onLog: () => void; sync: { busy: boolean; run: () => unknown } | null }) {
  const fmt = useFmt();
  const first = data.week.sessions.find((s) => s.workout.date >= data.today && s.workout.type !== "rest" && s.workout.status === "planned");
  return (
    <Card className="space-y-4 p-5">
      <div className="space-y-1">
        <h2 className="text-lg font-bold">{first || data.block ? t("home.readyTitle") : t("home.emptyTitle")}</h2>
        <p className="text-sm text-muted-foreground">
          {first ? t("home.readyText", { session: `${fmtDay(first.workout.date, { weekday: "long" })}, ${workoutText(first.workout, (km) => fmt.dist(km)).toLocaleLowerCase(locale)}` }) : t("home.readyTextNone")}
        </p>
      </div>
      {sync
        ? <><BusyButton size="lg" busy={sync.busy} busyLabel={`${t("garmin.syncing")}…`} onClick={() => void sync.run()}>{t("garmin.syncButton")}</BusyButton><button type="button" onClick={onLog} className="block w-full text-center text-sm font-semibold text-primary hover:underline">{t("manual.add")}</button></>
        : light
        ? <><Button size="lg" onClick={onLog}>{t("manual.add")}</Button><Link to="/settings/connections" className="block text-center text-sm font-semibold text-primary hover:underline">{t("light.connect")}</Link></>
        : <><Link to="/settings/connections" className={buttonClass("primary", "lg")}>{t("light.connect")}</Link><button type="button" onClick={onLog} className="block w-full text-center text-sm font-semibold text-primary hover:underline">{t("manual.add")}</button></>}
    </Card>
  );
}

const iconProps = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const PlusIcon = () => <svg {...iconProps}><path d="M12 5v14M5 12h14" /></svg>;
const PulseIcon = () => <svg {...iconProps}><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>;
const GymIcon = () => <svg {...iconProps}><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" /></svg>;
const WatchIcon = () => <svg {...iconProps}><rect x="6" y="6" width="12" height="12" rx="3" /><path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3M12 10v2l1.5 1" /></svg>;

const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="text-success"><path d="M5 12l5 5 9-10" /></svg>
);

/** One colour per week in the month ring and its list: told apart, but none that means status (green/amber) or "now" (coral). */
const WEEK_COLORS = ["var(--metric-fitness)", "var(--metric-form)", "var(--metric-cost)", "var(--zone-3)", "var(--band-mp)", "var(--muted-foreground)"];

const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 });

/** The ⓘ text for each signal, built from the same constants the score uses. */
function signalInfo(key: SignalKey | "bodyBattery"): string {
  const r = READINESS;
  switch (key) {
    case "hrv": return t("info.hrv", { nights: r.hrv.nights, pct: r.hrv.fullBelowPct, max: num(r.hrv.max) });
    case "soreness": return t("info.soreness", { from: r.soreness.from, max: num(r.soreness.max) });
    case "km": return t("info.km", { from: num(r.km.from), to: num(r.km.to), max: num(r.km.max) });
    case "rhr": return t("info.rhr", { days: r.rhr.days, per: num(r.rhr.perBeat), max: num(r.rhr.max) });
    case "pain": return t("info.pain", { days: r.pain.days, level: r.pain.level, veto: r.painVeto.level, vetoDays: r.painVeto.days, cap: r.painVeto.cap });
    case "form": return t("info.form", { from: r.form.from, to: r.form.to, max: num(r.form.max) });
    case "sleep": return t("info.sleep", { from: r.sleep.from, to: r.sleep.to, max: num(r.sleep.max) });
    case "bodyBattery": return t("info.bodyBattery");
  }
}

/** A signal's own detail line; km figures follow the user's distance unit. */
function useDetail() {
  const fmt = useFmt();
  return (s: Signal) => s.detail.key === "detail.acwr" && s.detail.params
    ? t("detail.acwr", { km: fmt.dist(Number(s.detail.params.km)), avg: fmt.dist(Number(s.detail.params.avg)) })
    : tm(s.detail);
}

function signalValue(s: Signal): string | null {
  if (s.value == null) return null;
  switch (s.key) {
    case "hrv": return `${s.value} ms`;
    case "rhr": return `${s.value} bpm`;
    case "km": return `${num(s.value)}×`;
    case "form": return `${s.value > 0 ? "+" : ""}${s.value}`;
    case "soreness": return `${s.value}/5`;
    case "pain": return s.value ? `${s.value}/10` : t("signal.none");
    case "sleep": return String(s.value);
  }
}

/**
 * The signals behind today's form, one row each: a dot, the value and what it took off. Grey when
 * there's no fresh data, an asterisk when the value rests on fewer days than its window.
 * Body Battery sits at the end as a plain Garmin figure that takes nothing off.
 */
/** Signals only a watch measures; in light mode they say so instead of "no data". */
const WATCH_SIGNALS: readonly (SignalKey | "bodyBattery")[] = ["hrv", "rhr", "sleep", "bodyBattery"];

export function SignalList({ data, light = false }: { data: HomeData; light?: boolean }) {
  const detail = useDetail();
  const bb = data.bodyBattery?.bodyBatteryMax ?? null;
  const rows = [
    ...data.readiness.signals.map((s) => ({
      key: s.key as SignalKey | "bodyBattery", label: t(`signal.${s.key}`), value: signalValue(s), partial: s.partial, sub: detail(s), points: s.points,
      tone: s.points > 0 ? "warning" : s.value == null ? "none" : "ok",
    })),
    { key: "bodyBattery" as const, label: "Body Battery", value: bb != null ? String(bb) : null, partial: false, sub: t("home.bodyBatterySub"), points: 0, tone: bb != null ? "info" : "none" },
  ];
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-2.5 rounded-md bg-muted px-3 py-2">
          <span className={`size-2 shrink-0 rounded-full ${r.tone === "warning" ? "bg-warning" : r.tone === "ok" ? "bg-success" : r.tone === "info" ? "bg-chart-1" : "bg-border"}`} aria-hidden />
          <span className="flex flex-1 items-center gap-1 text-xs text-muted-foreground">{r.label}<InfoTip label={r.label}>{signalInfo(r.key)}</InfoTip></span>
          {r.points > 0 && <span className="text-xs font-medium tabular-nums text-warning">−{num(r.points)}</span>}
          <span className={`text-sm font-semibold tabular-nums ${r.tone === "warning" ? "text-warning" : ""}`} title={r.sub}>
            {r.value == null ? <span className="font-normal text-muted-foreground">{light && WATCH_SIGNALS.includes(r.key) ? t("light.needsWatch") : t("detail.noData")}</span> : <>{r.value}{r.partial && <span className="text-muted-foreground">*</span>}</>}
          </span>
        </li>
      ))}
      {data.painTrends.map((p) => (
        <li key={p.area} className="flex items-center gap-2.5 px-3 text-xs text-muted-foreground">
          <span className="flex-1">{painArea(p.area)}</span>
          <Sparkline values={p.levels} />
          <span className={p.trend === "rising" ? "text-warning" : ""}>{t(`trend.${p.trend}`)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Soreness and pain as words, and the weight, opened from the Checka in quick action. */
function CheckinDialog({ open, today, checkin, onClose, onSaved }: { open: boolean; today: string; checkin: HomeData["checkin"]; onClose: () => void; onSaved: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={t("checkin.title")}>
      {open && <CheckinForm today={today} checkin={checkin} onSaved={onSaved} />}
    </Dialog>
  );
}

/** The latest ride's or swim's own threshold, in the place of running's. */
function SportThresholdBox({ sport }: { sport: TriSport }) {
  const fmt = useFmt(), ref = usePlanThresholds().sports?.[sport];
  if (ref === undefined) return null;
  const text = [ref?.ftp && `FTP ${fmt.watts(ref.ftp)}`, ref?.css && `CSS ${fmt.pace100(ref.css)}`, ref?.hr && `${ref.hr} bpm`].filter(Boolean).join(" · ");
  return (
    <div className="mt-4 space-y-1 border-t border-border pt-3 text-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium">{t("threshold.title")}</span>
        <Link to={sportSettingsPath(sport)} className="text-xs text-muted-foreground hover:underline">{t("common.edit")}</Link>
      </div>
      {text ? <div>{text}</div> : <div className="text-muted-foreground">{t("threshold.notSet")}</div>}
    </div>
  );
}

function ThresholdBox({ data, onSaved }: { data: HomeData; onSaved: () => void }) {
  const fmt = useFmt();
  const accept = useAction(() => api("/thresholds", { body: { effectiveDate: data.today, paceSecPerKm: data.proposal!.paceSecPerKm, hr: data.proposal!.hr } }), onSaved);
  return (
    <div className="mt-4 space-y-1 border-t border-border pt-3 text-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium">{t("threshold.title")}</span>
        <Link to="/settings/zones#thresholds" className="text-xs text-muted-foreground hover:underline">{t("common.edit")}</Link>
      </div>
      {data.threshold ? (
        <div>{fmt.pace(data.threshold.paceSecPerKm)}{data.threshold.hr && <> · {data.threshold.hr} bpm</>} <span className="text-xs text-muted-foreground">{t("threshold.since", { date: fmtDay(data.threshold.effectiveDate) })}</span></div>
      ) : <div className="text-muted-foreground">{t("threshold.notSet")}</div>}
      {!data.threshold && !data.proposal && data.watch && <FetchThreshold today={data.today} onSaved={onSaved} />}
      {data.proposal && (
        <div className="rounded-md bg-accent p-2 text-xs">
          {t("threshold.proposal", { count: data.proposal.basedOn, pace: fmt.pace(data.proposal.paceSecPerKm) })}{data.proposal.hr && ` ${t("threshold.atHr", { hr: data.proposal.hr })}`}.
          <div className="mt-1.5"><BusyButton className="h-7 px-2 text-xs" busy={accept.busy} onClick={() => accept.run()}>{t("threshold.useAsNew")}</BusyButton></div>
          <ErrorText>{accept.error}</ErrorText>
        </div>
      )}
    </div>
  );
}

/** No threshold yet, but one may be set on intervals.icu: fetched on a tap, shown, and saved only when the runner says yes. */
function FetchThreshold({ today, onSaved }: { today: string; onSaved: () => void }) {
  const fmt = useFmt();
  const [found, setFound] = useState<{ paceSecPerKm: number; hr: number | null } | null | undefined>(undefined);
  const look = useAction(async () => setFound((await api<{ threshold: { paceSecPerKm: number; hr: number | null } | null }>("/intervals/threshold")).threshold));
  const save = useAction(() => api("/thresholds", { body: { effectiveDate: today, ...found } }), onSaved);
  return (
    <div className="space-y-1.5 text-xs">
      {found === undefined ? <BusyButton variant="outline" className="h-8 px-2 text-xs" busy={look.busy} onClick={() => look.run()}>{t("threshold.fetch")}</BusyButton>
        : found === null ? <p className="text-muted-foreground">{t("threshold.fetchNone")}</p>
        : <>
          <p>{t("threshold.fetched", { pace: fmt.pace(found.paceSecPerKm) })}{found.hr && ` ${t("threshold.atHr", { hr: found.hr })}`}.</p>
          <BusyButton className="h-8 px-2 text-xs" busy={save.busy} onClick={() => save.run()}>{t("threshold.fetchUse")}</BusyButton>
        </>}
      <ErrorText>{look.error ?? save.error}</ErrorText>
    </div>
  );
}

function CheckinForm({ today, checkin, onSaved }: { today: string; checkin: HomeData["checkin"]; onSaved: () => void }) {
  const [soreness, setSoreness] = useState<number | null>(checkin.soreness == null ? null : nearestLevel(SORENESS_LEVELS, checkin.soreness));
  const [hurts, setHurts] = useState<boolean | null>(checkin.pain ? true : null);
  const [area, setArea] = useState<string | null>(checkin.pain?.area ?? null);
  const [level, setLevel] = useState<number | null>(checkin.pain ? nearestLevel(CHECKIN_PAIN_LEVELS, checkin.pain.level) : null);
  const [kg, setKg] = useState("");
  const weights = useApi<BodyWeight[]>("/weights");
  const last = weights.data?.at(-1);
  // Pain goes with the save only when "Ja", where and how much are all chosen ("Nej" clears the day's); soreness is kept as it was.
  const pain = hurts === false ? null : hurts && area && level ? { area, level } : undefined;
  const changed = soreness !== (checkin.soreness == null ? null : nearestLevel(SORENESS_LEVELS, checkin.soreness)) || pain !== undefined;
  const save = useAction(async () => {
    const w = kg.trim() === "" ? null : Number(kg.replace(",", "."));
    if (w != null && !(w >= 30 && w <= 250)) throw new Error(t("weight.invalid"));
    if (changed) await api(`/checkins/${today}`, { method: "PUT", body: { ...(soreness != null && { soreness }), ...(pain !== undefined && { pain }) } });
    if (w != null) await api(`/weights/${today}`, { method: "PUT", body: { kg: w } });
  }, onSaved);
  const pill = (on: boolean, off = "bg-muted") => `press min-h-11 rounded-inset px-3.5 text-sm font-semibold whitespace-nowrap ${on ? "bg-primary text-primary-foreground" : `${off} text-muted-foreground hover:bg-accent`}`;
  return (
    <div className="space-y-4">
      <section className="space-y-1.5">
        <h3 id="checkin-soreness" className="text-sm font-semibold">{t("checkin.soreness")}</h3>
        <div role="radiogroup" aria-labelledby="checkin-soreness" className="flex gap-1.5">
          {SORENESS_LEVELS.map((n) => (
            <button key={n} type="button" role="radio" aria-checked={soreness === n} onClick={() => setSoreness(n)} className={`${pill(soreness === n)} flex-[1_1_auto]`}>{t(`checkin.soreness.${n}`)}</button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("checkin.sorenessHint")}</p>
      </section>
      <PainPicker title={t("checkin.pain")} hint={t("checkin.painHint")} showAreas value={{ hurts, area, level }} onChange={(v) => { setHurts(v.hurts); setArea(v.area ?? null); setLevel(v.level ?? null); }} />
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>{t("weight.checkin")}</span>
        <Input className="w-24 text-right" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder={last ? fmtKg(last.kg) : ""} />
      </label>
      <div className="flex items-center gap-2 pt-1">
        <BusyButton busy={save.busy} disabled={!changed && !kg.trim()} onClick={() => save.run()}>{t("checkin.save")}</BusyButton>
        <ErrorText>{save.error}</ErrorText>
      </div>
    </div>
  );
}
