import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, useAction } from "./http";
import { useSync } from "./garminSync";
import { useFmt } from "./prefs";
import { Badge, BusyButton, Button, CardInfoButton, ErrorText, InfoTip, LiftCard, Ring } from "./ui";
import { fmtDay, workoutName, workoutText } from "./bits";
import { stepsSummaryFor } from "./steps";
import { slotName } from "./slot";
import { ToWatch, WatchAddOnHint } from "./watch";
import { TodaySession, WorkoutRead } from "./workoutview";
import { locale, t } from "./i18n";
import type { HomeData } from "./types";
import { FEELS, type Feel, type KeyFix, type Rebalance, type TooHard } from "@/shared/today";
import type { Spice, SpiceOffer } from "@/shared/nextweek";
import { STUDY_URL } from "./suggestweek";
import { plannedKmOf } from "@/shared/compliance";
import { KEY_SIGNALS } from "@/shared/recovery";
import { useCountUp } from "./countup";
import { KEY_TYPES, RUN_WORKOUT_TYPES, type Workout } from "@/shared/types";
import { InjuryOffer, PauseCard } from "./pause";
import { planAmount } from "./plansport";
import { MixedDayCard } from "./triday";
import { brickHalf } from "@/shared/triday";

/*
 * Home's "Idag" card (docs/decisions/fartlek-today.md): today's form with today's session, and a
 * suggestion only when something happened (a run missed earlier in the week, low form on a key
 * session, a key session ahead too big after a missed one). Why the score is what it is slides out when the card is lifted (tap it or ⓘ), the signals sit behind "Visa underlag".
 */

const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 });
const list = (xs: string[]) => new Intl.ListFormat(locale, { type: "conjunction" }).format(xs);
const weekdayOf = (d: string) => fmtDay(d, { weekday: "long" });

function useLabel() {
  const fmt = useFmt();
  return (w: Workout) => {
    const km = plannedKmOf(w);
    return [workoutName(w), km ? fmt.dist(km) : null].filter(Boolean).join(" ").toLocaleLowerCase(locale);
  };
}

export function TodayCard({ data, onChanged, onInjuryPause, signals, className }: { data: HomeData; onChanged: () => void; onInjuryPause: (area: string) => void; signals: ReactNode; className?: string }) {
  // The injury offer is the one suggestion while it stands: the others wait (docs/decisions/fartlek-roadmap.md, the three-question test).
  const offer = !!data.injuryOffer;
  const waiting = offer || data.back?.state === "offer";
  const [showSignals, setShowSignals] = useState(false);
  // The card lifts like the chart cards (packages/ui liftcard.tsx); why the score is what it is slides out at its bottom.
  return (
    <LiftCard data-tour="home-form" className={`flex flex-col gap-4 p-5 ${className ?? ""}`} title={t("today.title")}
      info={data.readiness.score != null ? <ScoreWhy data={data} /> : undefined}>
      {({ infoText }) => data.pause ? <PauseCard data={data} onChanged={onChanged} /> : <>
        {offer && <InjuryOffer data={data} onPause={onInjuryPause} onChanged={onChanged} />}
        {!offer && data.back && <BackCard key={`${data.back.id}-${data.back.state}`} back={data.back} onChanged={onChanged} />}
        <Sessions data={data} />
        <Score data={data} compact />
        {!waiting && data.missed[0] && <Missed key={data.missed[0].workout.id} data={data} onChanged={onChanged} />}
        {!waiting && data.lowForm && <LowForm data={data} onChanged={onChanged} />}
        {!waiting && data.keyFixes.map((f) => <KeyFixCard key={`${f.kind}-${f.workout.id}`} fix={f} onChanged={onChanged} />)}
        {!waiting && data.spice && <SpiceCard key={data.spice.workout.id} offer={data.spice} onChanged={onChanged} />}
        {!waiting && data.tooHard && <TooHardCard key={`${data.tooHard.session.id}-${data.tooHard.step}`} data={data} p={data.tooHard} onChanged={onChanged} />}
        {data.tooFast.map((w) => <p key={w.id} className="text-xs text-muted-foreground">{t("today.tooFast", { day: weekdayOf(w.date), session: t(`workout.${w.type}`).toLocaleLowerCase(locale) })}</p>)}
        <div className="mt-auto space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" className="h-11 text-muted-foreground" aria-expanded={showSignals} onClick={() => setShowSignals(!showSignals)}>
              {showSignals ? t("today.hideSignals") : t("today.showSignals")} <span aria-hidden>{showSignals ? "▴" : "▾"}</span>
            </Button>
          </div>
          {showSignals && signals}
        </div>
        {infoText}
      </>}
    </LiftCard>
  );
}

/** What took the score down, and which signals were missing: the lifted Idag card's ⓘ text. */
function ScoreWhy({ data }: { data: HomeData }) {
  const { signals, uncertain } = data.readiness;
  const score = data.readiness.score ?? 0;
  const off = signals.filter((s) => s.points > 0).sort((a, b) => b.points - a.points);
  const missing = signals.filter((s) => KEY_SIGNALS.includes(s.key) && s.value == null);
  return (
    <>
      <span className="block font-semibold">{t("today.whyTitle", { score })}</span>
      {off.length ? t("form.lowered", { reasons: list(off.map((s) => t(`deduct.${s.key}`, { n: num(s.points) }))) }) : t("today.nothingOff")}
      {uncertain && <span className="mt-1 block">{t("form.uncertain", { signals: list(missing.map((s) => t(`signal.${s.key}`))) })}</span>}
    </>
  );
}

/** Signals that are measured or reported, not worked out from the plan: without one of them the score is a guess. */
const MEASURED: readonly string[] = ["hrv", "rhr", "sleep", "soreness"];

/**
 * The score as a ring, the verdict beside it and its advice; what took the score down is in the lifted card
 * (`ScoreWhy`), only when asked. With nothing measured or reported yet there is no number, only how to get one.
 */
export function Score({ data, compact = false }: { data: HomeData; compact?: boolean }) {
  const { score, verdict, signals, uncertain, veto } = data.readiness;
  // Pain counts only when some was reported: no pain is also what a runner who never checked in has.
  const measured = signals.some((s) => (MEASURED.includes(s.key) && s.value != null) || (s.key === "pain" && (s.value ?? 0) > 0));
  // Counts up from 0 the first time a score shows in this app session; the ring fills along with it.
  // Fed null until something is measured, so a new runner's first real score still counts up.
  const shown = useCountUp(measured ? score : null);
  if (score == null || !measured) {
    return (
      <div className="space-y-1">
        <h2 className="text-[13px] leading-[18px] font-semibold text-muted-foreground">{t("form.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("form.noData")}</p>
      </div>
    );
  }
  const tone = uncertain ? "text-muted-foreground" : verdict === "fine" ? "text-success" : verdict === "stop" ? "text-danger" : "text-warning";
  const arc = uncertain ? "var(--muted-foreground)" : verdict === "fine" ? "var(--success)" : verdict === "stop" ? "var(--danger)" : "var(--warning)";
  const painLevel = signals.find((s) => s.key === "pain")?.value ?? 0;
  if (compact) {
    return (
      <div className="flex items-center gap-3 rounded-inset bg-muted px-3.5 py-3">
        <div role="img" aria-label={t("form.ringLabel", { score, verdict: t(`form.${verdict}`) })} className="shrink-0">
          <Ring value={shown} goal={10} size={44} stroke={4} segments={[{ key: "score", value: shown, color: arc }]}>
            <span className="font-display text-sm leading-none tabular-nums" aria-hidden>{Math.round(shown)}{uncertain && "*"}</span>
          </Ring>
        </div>
        <div className="min-w-0 flex-1">
          <div className={`font-display text-[19px] leading-[22px] italic ${tone}`}>{t(`form.${verdict}`)}</div>
          {veto && <p className="text-[13px] leading-[18px] font-medium">{t("form.veto", { level: painLevel })}</p>}
          <p className="text-[13px] leading-[18px] text-muted-foreground">{verdict === "fine" ? t("form.allGood") : t(`verdict.${verdict}`)}</p>
        </div>
        <CardInfoButton label={t("today.why", { score })} />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-4">
      {/* The number alone in the ring, "of 10" small under it: side by side they ran into the arc. */}
      <div role="img" aria-label={t("form.ringLabel", { score, verdict: t(`form.${verdict}`) })}>
        <Ring value={shown} goal={10} size={88} stroke={8} segments={[{ key: "score", value: shown, color: arc }]}>
          <span className="flex flex-col items-center" aria-hidden>
            <span className="relative font-display text-[28px] leading-none tabular-nums">
              {Math.round(shown)}
              {uncertain && <span className="absolute top-0 -right-2.5 text-base text-muted-foreground">*</span>}
            </span>
            <span className="mt-1 text-xs leading-none text-muted-foreground">{t("form.ofTen")}</span>
          </span>
        </Ring>
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1 text-[13px] leading-[18px] font-semibold text-muted-foreground">
          <h2>{t("form.title")}</h2>
          <span className="ml-auto"><CardInfoButton label={t("today.why", { score })} /></span>
        </div>
        <div className={`font-display text-[24px] leading-7 italic ${tone}`}>{t(`form.${verdict}`)}</div>
        {veto && <p className="text-sm font-medium">{t("form.veto", { level: painLevel })}</p>}
        <p className={`text-sm ${verdict === "fine" ? "text-muted-foreground" : "font-medium"}`}>{verdict === "fine" ? t("form.allGood") : t(`verdict.${verdict}`)}</p>
      </div>
    </div>
  );
}

/**
 * The gym on the Idag card when today has no gym session (docs/decisions/fartlek-gym-module.md): the week's
 * planned gym session not done yet, startable today. Otherwise nothing: the gym quick action covers the rest.
 */
function GymRow({ data }: { data: HomeData }) {
  if (data.todaySessions.some((s) => s.workout.type === "strength")) return null;
  const open = data.week.sessions.find((s) => s.workout.type === "strength" && s.workout.status === "planned" && s.outcome !== "done" && s.outcome !== "short");
  if (open) {
    return (
      <li className="flex items-center gap-3 rounded-inset bg-muted px-4 py-3.5">
        <span className="min-w-0 flex-1">
          <span className="block text-xs">{t("workout.strength")}</span>
          <span className="block font-semibold">{t("gym.plannedOn", { day: weekdayOf(open.workout.date) })}</span>
        </span>
        <Link to="/gym/session" className="inline-flex h-10 shrink-0 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">{t("gym.start")}</Link>
      </li>
    );
  }
  return null;
}

export function Sessions({ data }: { data: HomeData }) {
  const fmt = useFmt();
  const [reading, setReading] = useState<{ workout: Workout; activityId?: string } | null>(null);
  const watchHint = !data.watch && data.todaySessions.some((s) => s.workout.steps && s.workout.status === "planned" && s.outcome !== "done" && s.outcome !== "short") && <li className="px-1"><WatchAddOnHint /></li>;
  if (data.tri?.day) return <MixedDayCard data={data} day={data.tri.day}><GymRow data={data} />{watchHint}</MixedDayCard>;
  if (!data.todaySessions.length) {
    return (
      <ul className="space-y-2">
        <li className="rounded-inset bg-muted px-4 py-3.5 text-sm text-muted-foreground">{t("today.rest")}</li>
        <GymRow data={data} />
      </ul>
    );
  }
  return (
    <>
    <ul className="space-y-2">
      {data.todaySessions.map((s) => {
        const key = KEY_TYPES.includes(s.workout.type);
        const km = plannedKmOf(s.workout);
        const steps = stepsSummaryFor(s.workout.steps, fmt.units);
        const done = s.outcome === "done" || s.outcome === "short";
        // A run still to do gets the full card; a gym session, a done one and the rest stay a plain row.
        if (!done && RUN_WORKOUT_TYPES.includes(s.workout.type)) {
          return <li key={s.workout.id}><TodaySession workout={s.workout} sent={!!data.watch?.sent.includes(s.workout.id)} onOpen={() => setReading({ workout: s.workout })} /></li>;
        }
        return (
          <li key={s.workout.id} className={`flex items-center gap-3 rounded-inset px-4 py-3.5 ${key ? "bg-signature-soft" : "bg-muted"}`}>
            <span className="min-w-0 flex-1">
              <span className={`block text-[13px] leading-[18px] font-semibold ${key ? "text-signature-foreground" : "text-muted-foreground"}`}>{s.workout.slot && `${slotName(s.workout.slot)} · `}{workoutName(s.workout)}{key && ` · ${t("home.keySession")}`}</span>
              <span className="block text-xl leading-[26px] font-bold">{[km ? fmt.dist(km) : null, steps].filter(Boolean).join(" · ") || (s.workout.durationMin ? t("today.minutes", { min: s.workout.durationMin }) : workoutName(s.workout))}</span>
            </span>
            {s.workout.type === "strength" && !done && <Link to={`/gym/session?date=${s.workout.date}`} className="inline-flex h-10 shrink-0 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">{t("gym.openSession")}</Link>}
            {done && s.activity && s.workout.steps ? <Button variant="outline" className="h-10 shrink-0 rounded-full px-4" onClick={() => setReading({ workout: s.workout, activityId: s.activity!.id })}>{t("today.viewSession")}</Button> : done ? <Badge>{t("today.done")}</Badge> : data.watch && s.workout.steps && <ToWatch id={s.workout.id} sent={data.watch.sent.includes(s.workout.id)} />}
          </li>
        );
      })}
      <GymRow data={data} />
      {watchHint}
    </ul>
    {reading && <WorkoutRead workout={reading.workout} date={reading.workout.date} activityId={reading.activityId} sent={!!data.watch?.sent.includes(reading.workout.id)} canLog={false} canSend={!!data.watch && reading.workout.status === "planned" && !!reading.workout.steps} onLog={() => undefined} onClose={() => setReading(null)} />}
    </>
  );
}

/** Said beside every offer that moves a session: a brick is two sessions on one day, so moving one takes it apart. */
function BreaksBrick({ data, ids }: { data: HomeData; ids: number[] }) {
  const fmt = useFmt();
  const half = ids.map((id) => brickHalf(data.week.sessions, id)).find(Boolean);
  return half ? <p className="text-xs text-muted-foreground">{t("tri.home.brickBreaks", { other: workoutText(half, (km) => fmt.dist(km)).toLocaleLowerCase(locale) })}</p> : null;
}

/**
 * The first week back after a pause (docs/decisions/fartlek-sick-mode.md): its sessions at 70 %, before → after. Nothing changes
 * without a yes, and it can be undone from the same place as long as the week lasts.
 */
function BackCard({ back, onChanged }: { back: NonNullable<HomeData["back"]>; onChanged: () => void }) {
  const fmt = useFmt();
  const act = useAction((action: "ease" | "keep" | "undo") => api("/pause/back", { body: { action, stamp: back.stamp } }), onChanged);
  if (back.state === "eased") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-inset bg-muted py-1 pr-1 pl-3.5 text-sm">
        <span>{t("back.eased", { day: weekdayOf(back.to) })}</span>
        <BusyButton variant="ghost" className="h-11 px-3" busy={act.busy} onClick={() => act.run("undo")}>{t("next.undo")}</BusyButton>
        <ErrorText>{act.error}</ErrorText>
      </div>
    );
  }
  return (
    <Suggestion title={back.km ? t("back.titleKm", { from: fmt.dist(back.km.from), to: fmt.dist(back.km.to) }) : t("back.title")}>
      <p className="text-xs text-muted-foreground">{t("back.why")}</p>
      <ul className="space-y-1 text-sm tabular-nums">
        {back.sessions.map((s) => {
          const was = { ...s, ...s.was }, turned = s.type !== s.was.type || s.effort !== (s.was.effort ?? null);
          const text = (w: Workout) => workoutText(w, (km) => fmt.dist(km));
          return (
            <li key={s.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="w-10 shrink-0 capitalize">{fmtDay(s.date, { weekday: "short" })}</span>
              {turned ? <span><span className="text-muted-foreground">{text(was)} → </span><span className="font-semibold">{text(s)}</span></span>
                : <><span className="flex-1">{workoutName(s)}</span><span><span className="text-xs text-muted-foreground">{planAmount(was, fmt)} → </span><span className="font-semibold">{planAmount(s, fmt)}</span></span></>}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{t("back.free")}</p>
      <div className="flex flex-wrap gap-2">
        <BusyButton busy={act.busy} onClick={() => act.run("ease")}>{t("back.apply")}</BusyButton>
        <Button variant="outline" disabled={act.busy} onClick={() => act.run("keep")}>{t("today.keepPlan")}</Button>
      </div>
      <ErrorText>{act.error}</ErrorText>
    </Suggestion>
  );
}

/** A run left behind earlier this week: move it to a day where it fits, or strike it and maybe spread its km. */
function Missed({ data, onChanged }: { data: HomeData; onChanged: () => void }) {
  const m = data.missed[0];
  const label = useLabel();
  const fmt = useFmt();
  const sync = useSync();
  const [plan, setPlan] = useState<Rebalance | null>(null);
  const km = plannedKmOf(m.workout);
  const move = useAction(() => api(`/workouts/${m.workout.id}`, { method: "PATCH", body: { date: m.moveTo } }), onChanged);
  // Take over an easy run's day: the easy run moves to a free day, or is struck when there is none.
  const swap = useAction(async () => {
    const sw = m.swap!;
    await api(`/workouts/${sw.other.id}`, { method: "PATCH", body: sw.otherTo ? { date: sw.otherTo } : { status: "dropped" } });
    await api(`/workouts/${m.workout.id}`, { method: "PATCH", body: { date: sw.date } });
  }, onChanged);
  const strike = useAction(async () => {
    await api(`/workouts/${m.workout.id}`, { method: "PATCH", body: { status: "dropped" } });
    setPlan(await api<Rebalance>(`/home/rebalance?km=${km}`));
  });
  const apply = useAction(async () => {
    for (const c of plan!.changes) await api(`/workouts/${c.workoutId}`, { method: "PATCH", body: { distanceKm: c.toKm } });
  }, onChanged);

  if (plan) {
    return (
      <Suggestion title={plan.changes.length ? t("today.rebalanceTitle") : undefined}>
        {plan.changes.length ? (
          <>
            <p className="text-xs text-muted-foreground">{t("today.rebalanceBody", { km: fmt.dist(km) })}</p>
            <ul className="space-y-1 text-sm tabular-nums">
              {plan.changes.map((c) => (
                <li key={c.workoutId} className="flex items-center gap-2">
                  <span className="w-12 capitalize">{fmtDay(c.date, { weekday: "short" })}</span>
                  <span className="flex-1">{t(`workout.${c.type}`)}</span>
                  <span className="text-xs text-muted-foreground">{fmt.num(c.fromKm)} →</span>
                  <span className="font-semibold">{fmt.dist(c.toKm)}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              {t("today.weekKm", { km: fmt.dist(plan.weekKm) })}{plan.leftoverKm > 0 && <> · {t("today.rebalanceLeft", { km: fmt.dist(plan.leftoverKm) })}</>}
            </p>
            <div className="flex flex-wrap gap-2">
              <BusyButton busy={apply.busy} onClick={() => apply.run()}>{t("today.apply")}</BusyButton>
              <Button variant="outline" onClick={onChanged}>{t("today.keep")}</Button>
            </div>
            <ErrorText>{apply.error}</ErrorText>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>{t("today.rebalanceNone", { km: fmt.dist(km) })}</span>
            <Button variant="outline" className="h-9" onClick={onChanged}>{t("today.ok")}</Button>
          </div>
        )}
      </Suggestion>
    );
  }

  const day = weekdayOf(m.workout.date);
  return (
    <Suggestion title={t("today.missedTitle", { day: day.charAt(0).toLocaleUpperCase(locale) + day.slice(1), session: label(m.workout) })}>
      <p className="text-xs text-muted-foreground">{t("today.missedBody")}</p>
      <div className="flex flex-wrap gap-2">
        {m.moveTo && <BusyButton variant="outline" busy={move.busy} onClick={() => move.run()}>{t("today.moveTo", { day: weekdayOf(m.moveTo) })}</BusyButton>}
        {m.swap && <BusyButton variant="outline" busy={swap.busy} onClick={() => swap.run()}>{t("today.takeOver", { day: weekdayOf(m.swap.date), other: label(m.swap.other) })}</BusyButton>}
        <BusyButton variant="outline" busy={strike.busy} onClick={() => strike.run()}>{t("today.strike")}</BusyButton>
        {data.garmin.connected && <BusyButton variant="ghost" className="text-muted-foreground" busy={sync.busy} onClick={() => sync.run()}>{t("today.syncIt")}</BusyButton>}
      </div>
      {m.swap && <p className="text-xs text-muted-foreground">{m.swap.otherTo ? t("today.takeOverMoves", { other: label(m.swap.other), day: weekdayOf(m.swap.otherTo) }) : t("today.takeOverStrikes", { other: label(m.swap.other) })}</p>}
      <BreaksBrick data={data} ids={[...(m.moveTo || m.swap ? [m.workout.id] : []), ...(m.swap ? [m.swap.other.id] : [])]} />
      {!m.moveTo && !m.swap && <p className="text-xs text-muted-foreground">{t("today.noDay")}</p>}
      <ErrorText>{move.error ?? swap.error ?? strike.error ?? sync.error}</ErrorText>
    </Suggestion>
  );
}

/** Low form on today's key session: ask how the body feels; only "fresh" sets the suggestion aside. */
function LowForm({ data, onChanged }: { data: HomeData; onChanged: () => void }) {
  const p = data.lowForm!;
  const label = useLabel();
  const feel = useAction((f: Feel) => api(`/checkins/${data.today}/feel`, { method: "PUT", body: { feel: f } }), onChanged);
  const apply = useAction(async () => {
    if (p.kind === "swap") {
      await api(`/workouts/${p.workout.id}`, { method: "PATCH", body: { date: p.other.date } });
      await api(`/workouts/${p.other.id}`, { method: "PATCH", body: { date: data.today } });
    } else await api(`/workouts/${p.workout.id}`, { method: "PATCH", body: { date: p.date } });
  }, onChanged);
  const [kept, setKept] = useState(false);

  return (
    <Suggestion title={t("today.feelTitle", { session: label(p.workout) })}>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("today.feelTitle", { session: label(p.workout) })}>
        {FEELS.map((f) => (
          <button key={f} aria-pressed={data.feel === f} disabled={feel.busy} onClick={() => feel.run(f)}
            className={`h-11 rounded-full border px-4 text-sm font-medium ${data.feel === f ? "border-signature bg-signature-soft text-signature-foreground" : "border-border bg-card hover:bg-accent"}`}>
            {t(`today.feel.${f}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("today.feelHint")}</p>
      <ErrorText>{feel.error}</ErrorText>
      {data.feel === "fresh" ? <p className="text-sm">{t("today.freshNote")}</p> : data.feel && !kept && (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm font-semibold">
            {p.kind === "swap"
              ? t("today.swap", { session: label(p.workout), day: weekdayOf(p.other.date), other: label(p.other) })
              : t("today.move", { session: label(p.workout), day: weekdayOf(p.date) })}
          </p>
          <BreaksBrick data={data} ids={[p.workout.id, ...(p.kind === "swap" ? [p.other.id] : [])]} />
          <div className="flex flex-wrap gap-2">
            <BusyButton busy={apply.busy} onClick={() => apply.run()}>{t("today.apply")}</BusyButton>
            <Button variant="outline" onClick={() => setKept(true)}>{t("today.keepPlan")}</Button>
          </div>
          <ErrorText>{apply.error}</ErrorText>
        </div>
      )}
    </Suggestion>
  );
}

/** "Behåll planen" on a key-session fix is remembered per session and size, in this browser. */
const fixKey = (f: KeyFix) => `fartlek.keyfix.${f.workout.id}.${f.kind === "long" ? f.fromKm : `${f.from.reps}x${f.from.min}`}`;
const wasKept = (f: KeyFix) => { try { return localStorage.getItem(fixKey(f)) === "1"; } catch { return false; } };

/**
 * A long run or threshold session ahead that a missed one made too big: back to the long run's step
 * (the longest run of 30 days + 1 km) or to the rung after the last threshold session run.
 */
function KeyFixCard({ fix, onChanged }: { fix: KeyFix; onChanged: () => void }) {
  const fmt = useFmt();
  const [kept, setKept] = useState(() => wasKept(fix));
  const apply = useAction(() => api(`/workouts/${fix.workout.id}`, { method: "PATCH",
    body: fix.kind === "long" ? { distanceKm: fix.toKm } : { stepsText: fix.stepsText } }), onChanged);
  if (kept) return null;
  const keep = () => { try { localStorage.setItem(fixKey(fix), "1"); } catch { /* the card just comes back */ } setKept(true); };
  const day = weekdayOf(fix.workout.date);
  const reps = (r: { reps: number; min: number }) => `${r.reps}x${r.min} min`;
  const to = fix.kind === "long" ? fmt.dist(fix.toKm) : reps(fix.to);
  return (
    <Suggestion title={fix.kind === "long"
      ? t("today.longFixTitle", { day, from: fmt.dist(fix.fromKm), to })
      : t("today.thrFixTitle", { day, from: reps(fix.from), to })}>
      <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
        <span>{fix.kind === "long"
          ? t(fix.assumed ? "today.longFixAssumed" : "today.longFixBody", { longest: fmt.dist(fix.longestKm) })
          : fix.lastRun ? t("today.thrFixBody", { last: reps(fix.lastRun), to }) : t("today.thrFixBodyNone", { to })}</span>
        {fix.kind === "long" && (
          <InfoTip label={t("today.longFixWhy")}>
            <span className="block">{t("today.longFixInfo")}</span>
            <a className="mt-1 inline-block font-medium text-primary underline" href={STUDY_URL} target="_blank" rel="noreferrer">{t("next.why.study")}</a>
          </InfoTip>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <BusyButton busy={apply.busy} onClick={() => apply.run()}>{t("today.fixApply", { to })}</BusyButton>
        <Button variant="outline" onClick={keep}>{t("today.keepPlan")}</Button>
      </div>
      <ErrorText>{apply.error}</ErrorText>
    </Suggestion>
  );
}

/** A long run's spice once saved (or kept easy) is not offered again, in this browser. */
const spiceKey = (id: number) => `fartlek.spice.${id}`;

/**
 * Spice the week's easy long run (docs/decisions/fartlek-phased-road.md, step 6): Progressivt, Snabb avslutning, Kuperat or
 * Behåll lugnt, each with what it builds. "Behåll lugnt" (or the choice already saved) is preselected; keeping it changes nothing.
 */
function SpiceCard({ offer, onChanged }: { offer: SpiceOffer; onChanged: () => void }) {
  const fmt = useFmt();
  const current = (offer.workout.focus as Spice | null) ?? null;
  const [choice, setChoice] = useState<Spice | null>(current);
  const [done, setDone] = useState(() => { try { return localStorage.getItem(spiceKey(offer.workout.id)) === "1"; } catch { return false; } });
  const remember = () => { try { localStorage.setItem(spiceKey(offer.workout.id), "1"); } catch { /* the card just comes back */ } setDone(true); };
  const save = useAction(async () => {
    if (choice !== current) await api(`/workouts/${offer.workout.id}/spice`, { method: "POST", body: { spice: choice } });
    remember();
  }, onChanged);
  if (done) return null;
  const title = t("next.spice.title");
  return (
    <Suggestion title={title}>
      <p className="text-xs text-muted-foreground">{t("next.spice.when", { day: weekdayOf(offer.workout.date), km: fmt.dist(offer.km), pace: fmt.pace(offer.mp) })}</p>
      <div role="radiogroup" aria-label={title} className="space-y-1.5">
        {([null, "progressive", "fastFinish", "hilly"] as const).map((k) => {
          const on = choice === k;
          return (
            <label key={k ?? "easy"} className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 ${on ? "border-signature bg-signature-soft" : "border-border bg-card hover:bg-accent"}`}>
              <input type="radio" name={`spice-${offer.workout.id}`} checked={on} onChange={() => setChoice(k)} className="mt-1 size-4 shrink-0 accent-[var(--signature)]" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t(`next.spice.${k ?? "easy"}`)}</span>
                <span className="block text-xs text-muted-foreground">{t(`next.spice.${k ?? "easy"}Sub`, { km: fmt.dist(offer.fastKm) })}</span>
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{t("next.spice.none")}</p>
      <div className="flex flex-wrap gap-2">
        <BusyButton busy={save.busy} onClick={() => save.run()}>{t("common.save")}</BusyButton>
      </div>
      <ErrorText>{save.error}</ErrorText>
    </Suggestion>
  );
}

function Suggestion({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5 rounded-md border border-dashed border-signature p-3">
      {title && <p className="text-sm font-semibold">{title}</p>}
      {children}
    </div>
  );
}

/** "Behåll planen" on a too-hard suggestion is remembered per session and step, in this browser. */
const hardKey = (p: TooHard) => `fartlek.toohard.${p.session.id}.${p.step}`;

/**
 * A session much harder than planned: the first step of the dial that applies (next day easy, a threshold session a rung
 * down, the week's easy runs shorter, the long run last). The long run keeps its step as long as anything else helps.
 */
function TooHardCard({ data, p, onChanged }: { data: HomeData; p: TooHard; onChanged: () => void }) {
  const fmt = useFmt();
  const label = useLabel();
  const [kept, setKept] = useState(() => { try { return localStorage.getItem(hardKey(p)) === "1"; } catch { return false; } });
  const apply = useAction(async () => {
    for (const c of p.changes) {
      const body: Record<string, unknown> = {};
      if (c.moveTo) body.date = c.moveTo;
      if (c.toType) body.type = c.toType;
      if (c.stepsText !== undefined) body.stepsText = c.stepsText;
      if (c.toKm !== c.fromKm) body.distanceKm = c.toKm;
      await api(`/workouts/${c.workoutId}`, { method: "PATCH", body });
    }
  }, onChanged);
  if (kept) return null;
  const keep = () => { try { localStorage.setItem(hardKey(p), "1"); } catch { /* the card just comes back */ } setKept(true); };
  const what = (c: TooHard["changes"][number]) => {
    const day = weekdayOf(c.date);
    if (c.moveTo) return t("today.hard.move", { day, to: weekdayOf(c.moveTo) });
    if (c.toType === "easy") return t("today.hard.easy", { day });
    if (p.step === "rungDown") return t("today.hard.rung", { day, steps: (c.stepsText ?? "").match(/\d+x\d+/)?.[0] ?? "" });
    return t("today.hard.trim", { day, type: t(`workout.${c.type}`).toLocaleLowerCase(locale), from: fmt.dist(c.fromKm), to: fmt.dist(c.toKm) });
  };
  return (
    <Suggestion title={t("today.hard.title", { session: label(p.session), day: weekdayOf(p.session.date) })}>
      <p className="text-xs text-muted-foreground">{t("today.hard.body", { actual: Math.round(p.actual), planned: Math.round(p.planned) })}</p>
      <ul className="space-y-1 text-sm">{p.changes.map((c) => <li key={c.workoutId}>{what(c)}</li>)}</ul>
      <BreaksBrick data={data} ids={p.changes.filter((c) => c.moveTo).map((c) => c.workoutId)} />
      <div className="flex flex-wrap gap-2">
        <BusyButton busy={apply.busy} onClick={() => apply.run()}>{t("today.apply")}</BusyButton>
        <Button variant="outline" onClick={keep}>{t("today.keepPlan")}</Button>
      </div>
      <ErrorText>{apply.error}</ErrorText>
    </Suggestion>
  );
}
