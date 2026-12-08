import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { dartLabel, dartScore, MISS, type Dart } from "@/shared/dart";
import { suggestCheckout } from "@/shared/checkout";
import { undo } from "@/shared/match";
import {
  BOBS27_MAX, CHECKOUT_ATTEMPTS, CLOCK_TARGETS, optionKey, trainingBest, trainingSummary,
  type Bobs27State, type CheckoutOptions, type CheckoutState, type ClockOptions, type ClockState, type TrainingSession as StoredSession,
} from "@/shared/training";
import { Button, cn, Dialog, Spinner } from "../ui";
import { deleteTraining, getGang, putTraining, type Gang, type TrainingConfig } from "../api";
import { clearActiveTraining, readActiveTraining, saveActiveTraining } from "../activeTraining";
import { normalizeCode } from "../codes";
import { locale, t } from "../i18n";
import { BackIcon } from "../components/icons";
import { TrainingSummaryTable } from "../components/TrainingSummary";
import { Board, type BoardHighlight } from "../match/Board";
import { useInputMode } from "../match/inputMode";
import { KeyPad } from "../match/KeyPad";
import { routeText } from "../match/format";
import { fmtNum } from "../statsFormat";
import { playSession } from "../training/play";
import { clockTarget, dartsLine, modeName, optionText, rangeText, scoreText } from "../training/text";
import { useGangTrainings } from "../useGangTrainings";
import { useMatchSync } from "../useMatchSync";

const DAY_MS = 86_400_000;
const pct = (a: number, b: number) => (b ? t("training.pct", { n: Math.round((a / b) * 100) }) : "–");

/** Loads the active session and the gang's names, then hands over to the running or result screen. */
export function TrainingSessionPage() {
  const code = normalizeCode(useParams().code ?? "");
  const { id } = useParams();
  const initial = useMemo(() => readActiveTraining(code), [code, id]); // eslint-disable-line react-hooks/exhaustive-deps -- a new id (Kör igen) is a new session
  const [gang, setGang] = useState<Gang | null>(null);

  useEffect(() => {
    let live = true;
    getGang(code).then((g) => { if (live) setGang(g); }, () => undefined);
    return () => { live = false; };
  }, [code]);

  if (!initial || initial.id !== id) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-5 pb-8">
        <Link to={`/g/${code}/traning`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{t("training.title")}</Link>
        <h1 className="text-[26px] leading-8 font-black">{t("training.title")}</h1>
        <p className="text-muted-foreground">{t("training.notFound")}</p>
      </main>
    );
  }
  if (!gang) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  return <Screen key={initial.id} code={code} initial={initial} gang={gang} />;
}

type View = {
  title: string;
  subtitle: string;
  heroLabel: string;
  heroBig: string;
  heroRoute?: string;
  heroSub: string;
  sideLabel: string;
  sideBig: string;
  sideSub: string;
  strip: { text: string; state: "done" | "cur" | "miss" | "todo" }[];
  stripLabel: string;
  now: string;
  last: string;
  inRound: number;
  highlight: BoardHighlight | null;
};


function clockView(s: TrainingConfig, st: ClockState, name: string, best: number | null, darts: Dart[]): View {
  const { ring } = s.options as ClockOptions;
  const idx = Math.min(st.target, 20);
  const inRound = st.darts % 3;
  const prev = !inRound && darts.length ? darts.slice(-3) : null;
  return {
    title: modeName("clock"),
    subtitle: `${t(`training.ring.${ring}`)} · ${name}`,
    heroLabel: t("training.aim"),
    heroBig: clockTarget(ring, idx),
    heroSub: idx === 20 ? t(ring === "single" ? "training.lastBullSingle" : "training.lastBull") : t("training.numberOf", { n: idx + 1, total: CLOCK_TARGETS }),
    sideLabel: t("training.darts"),
    sideBig: String(st.darts),
    sideSub: best === null ? "" : t("training.bestShort", { best }),
    strip: Array.from({ length: CLOCK_TARGETS }, (_, i) => ({ text: i === 20 ? "B" : String(i + 1), state: i < st.target ? "done" : i === st.target ? "cur" : "todo" })),
    stripLabel: t("training.stripClock", { n: Math.min(st.target, 21), total: CLOCK_TARGETS }),
    now: t("training.hitsOf", { hits: st.target, darts: st.darts }),
    last: prev ? t("training.lastRound", { darts: dartsLine(prev) }) : st.darts ? "" : t("training.firstDart"),
    inRound,
    highlight: { segment: idx === 20 ? 25 : idx + 1, multiplier: idx === 20 ? (ring === "single" ? undefined : 2) : ring === "double" ? 2 : ring === "treble" ? 3 : undefined, dim: true },
  };
}

const bobTarget = (n: number) => (n === 25 ? t("match.bull") : `D${n}`);

function bobsView(st: Bobs27State, name: string, best: number | null): View {
  const r = st.round;
  const target = r === 21 ? 25 : r;
  const value = target === 25 ? 50 : 2 * target;
  const last = st.rounds.at(-1);
  return {
    title: modeName("bobs27"),
    subtitle: `${t("training.bobsSub")} · ${name}`,
    heroLabel: t("training.roundOf", { n: r }),
    heroBig: bobTarget(target),
    heroSub: t("training.bobsRule", { value }),
    sideLabel: t("training.points"),
    sideBig: String(st.score),
    sideSub: best === null ? "" : t("training.bestShort", { best }),
    strip: Array.from({ length: 21 }, (_, i) => {
      const rd = st.rounds[i];
      return { text: rd?.hits ? `${rd.hits}×` : i === 20 ? "B" : String(i + 1), state: rd ? (rd.hits ? "done" : "miss") : i === r - 1 ? "cur" : "todo" };
    }),
    stripLabel: t("training.stripBobs", { round: r, hits: st.doublesHit }),
    now: t("training.doublesOf", { hits: st.doublesHit, darts: st.doublesDarts }),
    last: last
      ? t(last.hits ? "training.bobsLastHit" : "training.bobsLastMiss", { target: bobTarget(last.target), hits: last.hits, points: Math.abs(last.delta) })
      : t("training.bobsFirst"),
    inRound: st.dartsInRound,
    highlight: { segment: target, multiplier: 2, dim: true },
  };
}

function checkoutView(s: TrainingConfig, st: CheckoutState, prev: CheckoutState, name: string, best: number | null, darts: Dart[], lastEvent: "dart" | "endTurn" | null): View {
  const o = s.options as CheckoutOptions;
  const cur = st.current;
  const sug = st.suggestion;
  const route = sug ? suggestCheckout(sug.remaining, sug.dartsLeft, "double") : null;
  const inRound = cur ? (o.dartsPerAttempt - cur.dartsLeft) % 3 : 0;
  const target = (i: number) => st.targets[i];
  let last = t("training.coFirst");
  const done = st.attempts.at(-1);
  const lastDart = darts.at(-1);
  if (lastEvent === "endTurn" && done) last = t("training.lastSkipped", { target: done.target });
  else if (st.attempts.length > prev.attempts.length && done && lastDart) {
    last = done.success ? t("training.lastOut", { target: done.target, dart: dartLabel(lastDart) }) : t("training.lastFail", { target: done.target });
  } else if (cur && prev.current && lastEvent === "dart" && lastDart) {
    const before = (o.dartsPerAttempt - prev.current.dartsLeft) % 3;
    if (dartScore(lastDart) > 0 && cur.remaining === prev.current.remaining) last = t("training.lastBust", { darts: dartsLine(darts.slice(-(before + 1))), remaining: cur.remaining });
    else if (inRound === 0) last = t("training.lastScore", { score: darts.slice(-3).reduce((a, d) => a + dartScore(d), 0), darts: dartsLine(darts.slice(-3)) });
    else last = t("training.coRule");
  }
  const first = route?.[0];
  return {
    title: modeName("checkout"),
    subtitle: `${rangeText(o)} · ${t(`training.darts${o.dartsPerAttempt}`)} · ${name}`,
    heroLabel: t("training.leftFrom", { target: cur ? cur.target : "" }),
    heroBig: String(cur ? cur.remaining : 0),
    heroRoute: cur ? (route ? routeText(route) : t("training.noOut")) : undefined,
    heroSub: cur ? t("training.attemptOf", { n: cur.index + 1, total: CHECKOUT_ATTEMPTS, dart: o.dartsPerAttempt - cur.dartsLeft + 1, max: o.dartsPerAttempt }) : "",
    sideLabel: t("training.made"),
    sideBig: t("training.madeOf", { n: st.successes, total: st.attempts.length }),
    sideSub: best === null ? "" : t("training.bestCo", { best, total: CHECKOUT_ATTEMPTS }),
    strip: st.targets.map((_, i) => ({ text: String(target(i)), state: st.attempts[i] ? (st.attempts[i].success ? "done" : "miss") : i === st.attempts.length ? "cur" : "todo" })),
    stripLabel: t("training.stripCheckout", { n: st.successes, total: st.attempts.length }),
    now: o.dartsPerAttempt === 3 ? t("training.thisRound") : t("training.roundOfThree", { n: cur ? Math.floor((o.dartsPerAttempt - cur.dartsLeft) / 3) + 1 : 3 }),
    last,
    inRound,
    highlight: first ? { segment: first.segment, multiplier: first.multiplier === 0 ? undefined : (first.multiplier as 1 | 2 | 3) } : null,
  };
}

function Screen({ code, initial, gang }: { code: string; initial: TrainingConfig; gang: Gang }) {
  const navigate = useNavigate();
  const [session, setSession] = useState(initial);
  const latest = useRef(initial);
  const [quitting, setQuitting] = useState(false);
  const [input, setInput] = useInputMode();
  const { trainings } = useGangTrainings(code);

  const state = useMemo(() => playSession(session), [session]);
  const name = gang.players.find((p) => p.id === session.playerId)?.name ?? "?";
  const finished = state.finished;

  const { discard } = useMatchSync<TrainingConfig>(code, session, {
    urgent: roundEnded(session, state),
    finished,
    onFinalSynced: () => undefined,
  }, putTraining);

  function commit(events: TrainingConfig["events"]) {
    const next = { ...latest.current, events };
    latest.current = next;
    saveActiveTraining(code, next);
    setSession(next);
  }
  const addDart = (dart: Dart) => { if (!finished) commit([...latest.current.events, { type: "dart", dart }]); };
  const skip = () => { if (!finished) commit([...latest.current.events, { type: "endTurn" }]); };
  const undoDart = () => commit(undo(latest.current.events));

  async function leave(to: string, removeLocal: boolean) {
    if (removeLocal) clearActiveTraining(code);
    navigate(to);
  }
  async function abandon() {
    await discard();
    try { await deleteTraining(code, session.id); } catch { /* never reached the server, or offline: the local copy is what matters */ }
    await leave(`/g/${code}/traning`, true);
  }
  function again() {
    const next: TrainingConfig = { ...session, id: crypto.randomUUID(), events: [], startedAt: Date.now() };
    saveActiveTraining(code, next);
    navigate(`/g/${code}/traning/${next.id}`, { replace: true });
  }

  const best = useMemo(
    () => trainingBest(trainings.filter((x) => x.id !== session.id), session.playerId, session.mode, session.options),
    [trainings, session],
  );

  if (finished) {
    return <Result session={session} state={state} name={name} others={trainings.filter((x) => x.id !== session.id)} previousBest={best}
      onUndo={undoDart} onPick={() => void leave(`/g/${code}/traning`, true)} onAgain={again} />;
  }

  const darts = session.events.flatMap((e) => (e.type === "dart" ? [e.dart] : []));
  let view: View;
  if (state.mode === "clock") view = clockView(session, state, name, best, darts);
  else if (state.mode === "bobs27") view = bobsView(state, name, best);
  else {
    const prev = playSession({ ...session, events: session.events.slice(0, -1) }) as CheckoutState;
    view = checkoutView(session, state, prev, name, best, darts, session.events.at(-1)?.type ?? null);
  }
  const turnDarts = view.inRound ? darts.slice(-view.inRound) : [];
  const btn = "inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-card-edge bg-card text-[15px] font-bold shadow-control transition focus-visible:outline-2 focus-visible:outline-ring enabled:active:scale-[0.98] disabled:opacity-45";

  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col">
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-1.5">
        <button type="button" aria-label={t("training.quit.aria")} onClick={() => setQuitting(true)} className="inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-black">{view.title}</div>
          <div className="truncate text-xs text-muted-foreground">{view.subtitle}</div>
        </div>
        <div role="group" aria-label={t("match.input")} className="flex w-[150px] gap-0.5 rounded-full bg-muted p-[3px]">
          {(["board", "keys"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={input === m} onClick={() => setInput(m)} className={`h-[30px] flex-1 rounded-full text-[13px] font-bold ${input === m ? "bg-card shadow-control" : "text-muted-foreground"}`}>{t(`match.${m}`)}</button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 px-3 pt-1">
        <div className="flex items-center gap-3 rounded-2xl border border-signature bg-signature-soft px-3.5 py-2.5 text-signature-foreground">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold">{view.heroLabel}</div>
            <div className="flex flex-wrap items-baseline gap-x-2.5">
              <span className="text-[44px] leading-[50px] font-black tabular-nums">{view.heroBig}</span>
              {view.heroRoute && <span className="rounded-full bg-card px-2.5 py-0.5 text-[15px] font-black whitespace-nowrap text-foreground">{view.heroRoute}</span>}
            </div>
            <div className="text-xs font-bold">{view.heroSub}</div>
          </div>
          <div className="shrink-0 border-l border-signature pl-3 text-right">
            <div className="text-xs font-extrabold">{view.sideLabel}</div>
            <div className="text-[30px] leading-9 font-black tabular-nums">{view.sideBig}</div>
            <div className="min-h-4 text-xs font-bold">{view.sideSub}</div>
          </div>
        </div>
        <div role="img" aria-label={view.stripLabel} className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${view.strip.length}, minmax(0, 1fr))` }}>
          {view.strip.map((c, i) => (
            <span key={i} className={cn(
              "flex h-[26px] items-center justify-center rounded-[7px] text-[11px] font-extrabold tabular-nums",
              c.state === "done" && "bg-signature text-card",
              c.state === "cur" && "bg-signature-soft text-signature-foreground shadow-[inset_0_0_0_2px_var(--signature)]",
              c.state === "miss" && "text-muted-foreground line-through shadow-[inset_0_0_0_1px_var(--border)]",
              c.state === "todo" && "bg-muted text-muted-foreground",
            )}>{c.text}</span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1 px-3 pt-2">
        <div className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-sm font-extrabold">{view.now}</span>
          {[0, 1, 2].map((i) => {
            const d = turnDarts[i];
            return <span key={i} className={`inline-flex h-[30px] min-w-[46px] items-center justify-center rounded-[10px] px-1.5 text-sm font-extrabold ${d ? "bg-signature-soft text-signature-foreground" : "bg-muted text-muted-foreground"}`}>{d ? dartLabel(d) : "–"}</span>;
          })}
        </div>
        <div className="min-h-[18px] text-xs text-muted-foreground">{view.last}</div>
      </div>

      {input === "board"
        ? <Board cricket={false} turnDarts={turnDarts} onDart={addDart} highlight={view.highlight} />
        : <KeyPad cricket={false} onDart={addDart} />}

      <div className="flex gap-2 px-3 pt-2 pb-4">
        <button type="button" onClick={undoDart} disabled={!session.events.length} className={btn}>
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>{t("match.undo")}
        </button>
        {input === "board" && <button type="button" onClick={() => addDart({ ...MISS })} className={btn}>{t("match.miss")}</button>}
        {session.mode === "checkout" && <button type="button" onClick={skip} className={btn}>{t("training.skip")}</button>}
      </div>

      <Dialog open={quitting} onClose={() => setQuitting(false)} title={t("training.quit.title")}>
        <p className="mb-4 text-sm text-muted-foreground">{t("training.quit.text")}</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setQuitting(false)} className="h-11 flex-1 rounded-[14px] font-bold">{t("training.quit.keep")}</Button>
          <Button variant="outline" onClick={() => void abandon()} className="h-11 flex-1 rounded-[14px] font-bold text-danger">{t("training.quit.end")}</Button>
        </div>
      </Dialog>
    </div>
  );
}

/** A round just ended (or the session did): the moment to push to the server right away. */
function roundEnded(s: TrainingConfig, st: ReturnType<typeof playSession>): boolean {
  if (st.finished || s.events.at(-1)?.type === "endTurn") return true;
  if (st.mode === "clock") return st.darts % 3 === 0;
  if (st.mode === "bobs27") return st.dartsInRound === 0;
  return !!st.current && (st.current.dartsLeft === 0 || (o3(s) - st.current.dartsLeft) % 3 === 0);
}
const o3 = (s: TrainingConfig) => (s.options as CheckoutOptions).dartsPerAttempt;

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="min-w-0 rounded-[14px] border border-border bg-card px-3 py-2.5">
      <div className="text-xs font-bold text-muted-foreground">{label}</div>
      <div className="truncate text-2xl leading-[30px] font-black tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}

function Result({ session, state, name, others, previousBest, onUndo, onPick, onAgain }: {
  session: TrainingConfig; state: ReturnType<typeof playSession>; name: string; others: StoredSession[];
  previousBest: number | null; onUndo: () => void; onPick: () => void; onAgain: () => void;
}) {
  const { mode, options } = session;
  const score = state.score;
  const better = previousBest === null || (state.better === "lower" ? score < previousBest : score > previousBest);
  const same = previousBest === score;
  const [finishedAt] = useState(() => Date.now());
  const rows = useMemo(() => {
    const mine: StoredSession = { playerId: session.playerId, mode, options, startedAt: session.startedAt, finishedAt, score };
    return trainingSummary([...others, mine], session.playerId, { from: finishedAt - 90 * DAY_MS });
  }, [others, session, mode, options, finishedAt, score]);

  let big = scoreText(mode, score);
  let sub: string;
  let tiles: { label: string; value: string; sub: string }[];
  if (state.mode === "clock") {
    const slow = state.dartsPerTarget.indexOf(Math.max(...state.dartsPerTarget));
    const ring = (options as ClockOptions).ring;
    sub = t("training.res.clockSub", { ring: t(`training.ring.${ring}`).toLowerCase() });
    tiles = [
      { label: t("training.tile.hitRate"), value: pct(CLOCK_TARGETS, state.darts), sub: t("training.tile.hitRateSub", { hits: CLOCK_TARGETS, darts: state.darts }) },
      { label: t("training.tile.perNumber"), value: fmtNum(state.darts / CLOCK_TARGETS, 1, locale), sub: t("training.tile.perNumberSub", { total: CLOCK_TARGETS }) },
      { label: t("training.tile.firstDart"), value: t("training.ofTotal", { n: state.dartsPerTarget.filter((d) => d === 1).length, total: CLOCK_TARGETS }), sub: t("training.tile.firstDartSub") },
      { label: t("training.tile.slowest"), value: clockTarget(ring, slow), sub: state.dartsPerTarget[slow] === 1 ? t("training.tile.slowestSub.one") : t("training.tile.slowestSub", { count: state.dartsPerTarget[slow] }) },
    ];
  } else if (state.mode === "bobs27") {
    const bestRound = state.rounds.find((r) => r.target === state.bestDouble);
    if (state.out) big = t("training.res.out", { target: bobTarget(state.rounds.at(-1)!.target) });
    sub = state.out ? t("training.res.bobsOut", { score: state.score, n: state.rounds.length }) : t("training.res.bobsDone");
    tiles = [
      { label: t("training.tile.doubles"), value: pct(state.doublesHit, state.doublesDarts), sub: t("training.tile.doublesSub", { hits: state.doublesHit, darts: state.doublesDarts }) },
      { label: t("training.tile.roundsHit"), value: t("training.ofTotal", { n: state.roundsWithHit, total: state.rounds.length }), sub: t("training.tile.roundsHitSub") },
      { label: t("training.tile.bestDouble"), value: state.bestDouble === null ? "–" : bobTarget(state.bestDouble), sub: bestRound ? t("training.tile.bestDoubleSub", { hits: bestRound.hits }) : "" },
      { label: t("training.tile.final"), value: String(state.score), sub: t("training.tile.finalSub", { max: fmtNum(BOBS27_MAX, 0, locale) }) },
    ];
  } else {
    const made = state.attempts.filter((a) => a.success);
    const thrown = state.attempts.reduce((a, b) => a + b.darts, 0);
    sub = t("training.res.coSub");
    tiles = [
      { label: t("training.tile.coRate"), value: pct(state.successes, CHECKOUT_ATTEMPTS), sub: t("training.tile.coRateSub") },
      { label: t("training.tile.dartsPerOut"), value: made.length ? fmtNum(made.reduce((a, b) => a + b.darts, 0) / made.length, 1, locale) : "–", sub: t("training.tile.dartsPerOutSub") },
      { label: t("training.tile.highest"), value: made.length ? String(Math.max(...made.map((a) => a.target))) : "–", sub: t("training.tile.highestSub") },
      { label: t("training.tile.thrown"), value: String(thrown), sub: t("training.tile.thrownSub", { n: fmtNum(thrown / CHECKOUT_ATTEMPTS, 1, locale) }) },
    ];
  }
  const tag = [modeName(mode), optionText(mode, options)].filter(Boolean).join(" · ");
  const prevText = previousBest === null ? "" : scoreText(mode, previousBest);
  const away = previousBest === null ? 0 : Math.abs(score - previousBest);
  const pbTitle = better ? t("training.pb.new") : same ? t("training.pb.tie") : t("training.pb.best", { best: prevText });
  const pbSub = better ? (previousBest === null ? t("training.pb.first") : t("training.pb.prev", { best: prevText })) : same ? `${prevText}.` : t(`training.pb.away.${mode}`, { n: away });
  const gold = better || same;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-4 pt-5 pb-6">
      <div>
        <span className="inline-block rounded-full bg-signature-soft px-2.5 py-0.5 text-[13px] font-extrabold text-signature-foreground">{tag}</span>
        <h1 className="mt-2 text-[40px] leading-[46px] font-black tabular-nums">{big}</h1>
        <p className="mt-0.5 text-[15px] text-muted-foreground">{sub}</p>
      </div>

      <div className={cn("flex items-center gap-3 rounded-[14px] border px-3.5 py-3", gold ? "border-signature bg-signature-soft text-signature-foreground" : "border-border bg-card")}>
        <svg viewBox="0 0 24 24" className="size-[26px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4" /></svg>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-black">{pbTitle}</div>
          <div className="text-[13px]">{pbSub}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">{tiles.map((x) => <Tile key={x.label} {...x} />)}</div>

      <section className="rounded-2xl border border-card-edge bg-card px-4 pt-3.5 pb-2 shadow-card" aria-labelledby="sum-title">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="sum-title" className="text-[15px] font-extrabold">{t("training.summaryTitle")}</h2>
          <span className="text-xs text-muted-foreground">{t("training.summarySub", { name })}</span>
        </div>
        <p className="mt-1 mb-1.5 text-xs text-muted-foreground">{t("training.summaryNote")}</p>
        <TrainingSummaryTable rows={rows} highlight={optionKey(mode, options)} />
      </section>

      <div className="flex gap-2">
        <Button variant="outline" onClick={onPick} className="h-11 flex-1 rounded-[14px] font-bold">{t("training.pickAgain")}</Button>
        <Button onClick={onAgain} className="h-11 flex-1 rounded-[14px] font-bold">{t("training.again")}</Button>
      </div>
      <Button variant="ghost" onClick={onUndo} className="h-9 font-bold text-primary">{t("training.undoLast")}</Button>
    </main>
  );
}
