import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import type { MatchConfig } from "@/shared/api";
import { dartLabel, MISS, type Dart } from "@/shared/dart";
import { suggestCheckout } from "@/shared/checkout";
import { CRICKET_TARGETS } from "@/shared/cricket";
import { ghostOf } from "@/shared/ghost";
import { legStarter, undo } from "@/shared/match";
import { Button, Dialog, Spinner } from "../ui";
import { ApiError, deleteMatch, getGang, getMatch, putMatch, type Gang as GangData } from "../api";
import type { GangMatch } from "../matchCache";
import { useLiveMatch, type LiveMessage } from "../useLiveMatch";
import { mePlayer, readMe, shouldAsk } from "../me";
import { WhoAreYou } from "../components/WhoAreYou";
import { clearActive, readActive, saveActive } from "../activeMatch";
import { normalizeCode } from "../codes";
import { t } from "../i18n";
import { BackIcon } from "../components/icons";
import { useMatchSync } from "../useMatchSync";
import { Board } from "../match/Board";
import { useInputMode } from "../match/inputMode";
import { KeyPad } from "../match/KeyPad";
import { LegSheet } from "../match/LegSheet";
import { CricketScore, X01Cards, type Seat } from "../match/Scoreboards";
import { lastLine, legStats, routeText, turnTotal } from "../match/format";
import { playMatch } from "../match/play";
import { ghostName } from "../statsFormat";

/** Loads the active match and the gang's names, then hands over to the running screen. */
export function Match() {
  const code = normalizeCode(useParams().code ?? "");
  const { id } = useParams();
  const unsynced = (useLocation().state as { unsynced?: string } | null)?.unsynced;
  const [gang, setGang] = useState<GangData | null>(null);
  const [gangFailed, setGangFailed] = useState(false);
  // This phone's own match, or one started on another phone of the gang, fetched to join it.
  const [loaded, setLoaded] = useState<{ id: string; match: LiveMatchConfig | null; gone?: "missing" | "over" } | null>(null);

  useEffect(() => {
    let live = true;
    getGang(code).then((g) => { if (live) setGang(g); }, () => { if (live) setGangFailed(true); });
    return () => { live = false; };
  }, [code]);

  useEffect(() => {
    if (!id) return;
    const own = readActive(code);
    if (own?.id === id) { setLoaded({ id, match: own }); return; }
    let live = true;
    setLoaded(null);
    getMatch(code, id).then(
      (m) => {
        if (!live) return;
        if (m.finishedAt !== null) { setLoaded({ id, match: null, gone: "over" }); return; }
        const joined: LiveMatchConfig = { id: m.id, game: m.game, out: m.out, legsToWin: m.legsToWin, players: m.players, events: m.events, startedAt: m.startedAt, rev: m.rev };
        saveActive(code, joined);
        setLoaded({ id, match: joined });
      },
      () => { if (live) setLoaded({ id, match: null, gone: "missing" }); },
    );
    return () => { live = false; };
  }, [code, id]);

  const spinner = <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  if (!loaded || loaded.id !== id) return spinner;
  if (!loaded.match) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-5 pb-8">
        <Link to={`/g/${code}`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{t("match.toGang")}</Link>
        <h1 className="text-[26px] leading-8 font-black">{t("match.title")}</h1>
        <p className="text-muted-foreground">{loaded.gone === "over" ? t("match.live.over") : t("match.notFound")}</p>
      </main>
    );
  }
  if (!gang && !gangFailed) return spinner;
  return <MatchScreen key={id} code={code} initial={loaded.match} gang={gang} initiallyFailed={!!unsynced} />;
}

/** The match as this phone keeps it, with the server revision it last saw (absent until the first answer). */
type LiveMatchConfig = MatchConfig & { rev?: number };

/** `online`: saved players following the match on a phone of their own right now. */
function seatsOf(match: MatchConfig, gang: GangData | null, online: readonly string[] = []): Seat[] {
  return match.players.map((p, i) =>
    "guest" in p
      ? { name: p.guest, guest: true }
      : "ghost" in p
        ? { name: ghostName(p.ghost), guest: false, ghost: p.ghost.game === "cricket" ? p.ghost.mpr : p.ghost.average }
        : { name: gang?.players.find((x) => x.id === p.playerId)?.name ?? t("match.player", { n: i + 1 }), guest: false, online: online.includes(p.playerId) },
  );
}

const isDartEvent = (e: MatchConfig["events"][number]) => e.type === "dart";

function MatchScreen({ code, initial, gang, initiallyFailed }: { code: string; initial: LiveMatchConfig; gang: GangData | null; initiallyFailed: boolean }) {
  const navigate = useNavigate();
  const [match, setMatch] = useState<LiveMatchConfig>(initial);
  const latest = useRef(initial);
  /** The server revision this phone's copy is based on; sent with every save so a stale one is refused. */
  const rev = useRef(initial.rev);
  /** Phones following the match, this one included; with more than one, every change is sent at once. */
  const [viewers, setViewers] = useState(1);
  const [online, setOnline] = useState<string[]>([]);
  /** Who this phone is ("Vem är du?"), asked once per gang when a match opens; ghost matches are one player's practice. */
  const [me, setMe] = useState(() => readMe(code));
  const [askClosed, setAskClosed] = useState(false);
  const asking = !!gang && !askClosed && !ghostOf(initial.players) && shouldAsk(me, gang.players);
  const mePlayerId = gang ? mePlayer(me, gang.players)?.id ?? null : null;
  const [notice, setNotice] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const [input, setInput] = useInputMode();

  const played = useMemo(() => playMatch(match), [match]);
  const { state } = played;
  const seats = useMemo(() => seatsOf(match, gang, online), [match, gang, online]);
  const names = seats.map((s) => s.name);
  const n = seats.length;
  const cricket = played.game === "cricket";
  const leg = state.legs[state.legIndex];
  const legWon = leg.winner !== undefined;
  const sheetOpen = legWon && dismissed !== state.legIndex;
  /** The sheet is closed after a won leg: show the board as it will be for the next one. */
  const fresh = legWon && !state.finished && !sheetOpen;
  const urgent = state.current.dartsThrown === 0;
  const ghostSeat = ghostOf(match.players)?.index ?? -1;
  /** The ghost's turns are played for it the moment they come up, so this is only true while a leg sheet is open. */
  const ghostToMove = ghostSeat >= 0 && !state.finished && state.current.player === ghostSeat;

  /** Saves with the revision this copy is based on. A refusal means another phone got there first: its copy wins. */
  const put = useCallback(async (c: string, m: LiveMatchConfig) => {
    try {
      const saved = await putMatch(c, m, rev.current);
      if (typeof saved.rev === "number") {
        rev.current = saved.rev;
        // Kept with the local copy, so a reload continues from the right revision.
        const kept: LiveMatchConfig = { ...latest.current, rev: saved.rev };
        if (readActive(c)?.id === m.id) saveActive(c, kept);
      }
    } catch (e) {
      const server = e instanceof ApiError && e.status === 409 ? (e.data as { match?: GangMatch } | undefined)?.match : undefined;
      if (!server) throw e;
      adopt(server);
      setNotice(t("match.live.conflict"));
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- adopt only touches refs and setters

  const { failed, discard, pending, markSynced } = useMatchSync<LiveMatchConfig>(code, match, {
    urgent: urgent || viewers > 1,
    finished: state.finished,
    initiallyFailed,
    onFinalSynced: () => {
      // Only this match's own copy: a rematch may already be the active one.
      if (readActive(code)?.id === latest.current.id) clearActive(code);
      setSaved(true);
    },
  }, put);

  /** Takes the server's copy (another phone's darts) as this phone's own. */
  function adopt(server: GangMatch) {
    if (typeof server.rev === "number") rev.current = server.rev;
    const next = { ...latest.current, events: server.events, rev: server.rev };
    latest.current = next;
    markSynced(server.events);
    setMatch(next);
    setSaved(false);
    if (server.finishedAt !== null) {
      if (readActive(code)?.id === next.id) clearActive(code);
      setSaved(true);
    } else saveActive(code, next);
  }

  useLiveMatch(code, initial.id, mePlayerId, (msg: LiveMessage) => {
    if (msg.type === "deleted") {
      if (readActive(code)?.id === latest.current.id) clearActive(code);
      void discard();
      setCancelled(true);
      return;
    }
    setViewers(msg.viewers);
    setOnline(msg.players);
    if (msg.type !== "match") return;
    // A change of this phone is on its way: the answer to that save decides (a 409 brings the server's copy).
    if (pending(latest.current.events)) return;
    if (rev.current !== undefined && msg.match.rev <= rev.current) return;
    if (JSON.stringify(msg.match.events) === JSON.stringify(latest.current.events)) { rev.current = msg.match.rev; return; }
    adopt(msg.match);
  });

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  function commit(events: MatchConfig["events"]) {
    const next = { ...latest.current, events, rev: rev.current };
    latest.current = next;
    saveActive(code, next);
    setMatch(next);
    setDismissed(null);
    setSaved(false);
  }

  const addDart = (dart: Dart) => { if (!state.finished && !ghostToMove) commit([...latest.current.events, { type: "dart", dart }]); };
  const endTurn = () => { if (!ghostToMove) commit([...latest.current.events, { type: "endTurn" }]); };
  /** "Next leg": when the ghost starts it, an end-turn tells it to go ahead (the stored list never holds its darts). */
  const nextLeg = () => {
    if (ghostSeat >= 0 && !state.finished && legStarter(state.legIndex + 1, n) === ghostSeat) commit([...latest.current.events, { type: "endTurn" }]);
    else setDismissed(state.legIndex);
  };
  const undoDart = () => commit(undo(latest.current.events));

  async function rematch() {
    const next: MatchConfig = { ...match, id: crypto.randomUUID(), events: [], startedAt: Date.now() };
    saveActive(code, next);
    let unsynced: string | undefined;
    try { await putMatch(code, next); } catch (e) { unsynced = e instanceof ApiError ? e.message : t("error.generic"); }
    navigate(`/g/${code}/match/${next.id}`, { state: { unsynced }, replace: true });
  }

  async function cancelMatch() {
    await discard();
    try { await deleteMatch(code, match.id); } catch { /* never reached the server, or offline: the local copy is what matters */ }
    clearActive(code);
    navigate(`/g/${code}`);
  }

  // Display values: after a won leg whose sheet is closed, show the fresh board.
  const x01Start = match.game === "301" ? 301 : 501;
  const current = state.finished || sheetOpen || (legWon && !fresh) ? null : state.current.player;
  const turnDarts = state.currentTurnDarts;
  const round = Math.floor((fresh ? 0 : leg.turns.length) / n) + 1;
  const legNo = state.legIndex + 1 + (fresh ? 1 : 0);

  const title = cricket ? t("newMatch.cricket") : `${match.game} · ${t(`newMatch.out.${match.out ?? "double"}`)}`;
  const subtitle = [t("match.leg", { n: legNo }), match.legsToWin > 1 ? t("match.firstTo", { count: match.legsToWin }) : null, t("match.round", { n: round })].filter(Boolean).join(" · ");

  const x01 = played.game === "x01" ? played.state : null;
  const cr = played.game === "cricket" ? played.state : null;
  const remaining = x01 ? (fresh ? x01.remaining.map(() => x01Start) : x01.remaining) : [];
  const route = x01 && !legWon && current !== null && match.out
    ? suggestCheckout(remaining[current], (3 - x01.current.dartsThrown) as 1 | 2 | 3, match.out)
    : null;
  const lastTurn = state.lastTurn;
  const last = lastTurn ? lastLine(names[lastTurn.player], lastTurn, lastTurn.player === ghostSeat) : null;
  const nowName = current === null ? "" : x01 ? t("match.left", { name: names[current], count: remaining[current] }) : names[current];
  const total = turnTotal(turnDarts, cricket ? "cricket" : "x01");

  // Sheet content for the leg just won.
  let sheet: React.ReactNode = null;
  if (sheetOpen && leg.winner !== undefined) {
    const w = leg.winner;
    const over = state.finished;
    const main = x01
      ? ((x01) =>  { const wt = x01.legs[x01.legIndex].turns.at(-1)!; const d = wt.darts[wt.darts.length - 1]; return t("match.sheet.outOn", { dart: dartLabel(d), score: wt.scored }); })(x01)
      : t("match.sheet.closed", { points: cr!.points[w] });
    const sub = !over && match.legsToWin > 1 ? `${main} · ${t("match.sheet.score", { score: state.legsWon.join("–") })}` : main;
    sheet = (
      <LegSheet
        code={code} cricket={cricket} matchOver={over} legNo={state.legIndex + 1} saved={saved}
        title={over ? t("match.sheet.wins", { name: names[w] }) : t("match.sheet.takesLeg", { name: names[w], n: state.legIndex + 1 })}
        sub={sub} names={names} legsWon={state.legsWon} stats={legStats(leg.turns, n)}
        canUndo onUndo={undoDart} onRematch={() => void rematch()} onNext={nextLeg}
      />
    );
  }

  if (cancelled) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-5 pb-8">
        <Link to={`/g/${code}`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{t("match.toGang")}</Link>
        <h1 className="text-[26px] leading-8 font-black">{t("match.title")}</h1>
        <p className="text-muted-foreground">{t("match.live.deleted")}</p>
      </main>
    );
  }

  const hasDarts = match.events.some(isDartEvent);
  const btn = "inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-card-edge bg-card text-[15px] font-bold shadow-control transition focus-visible:outline-2 focus-visible:outline-ring enabled:active:scale-[0.98] disabled:opacity-45";

  return (
    <div className="mx-auto flex h-[calc(100dvh-var(--demo-h,0px))] max-w-md flex-col landscape:grid landscape:max-w-5xl landscape:grid-cols-[minmax(300px,2fr)_3fr] landscape:grid-rows-[minmax(0,1fr)]">
      {/* Portrait: these sit in the page's column. Landscape: a side column, so the board gets the full height. */}
      <div className="contents landscape:flex landscape:min-h-0 landscape:flex-col landscape:overflow-y-auto landscape:pb-2 landscape:*:shrink-0">
        <div className="flex items-center gap-2 px-3 pt-2.5 pb-1.5">
          <button type="button" aria-label={t("match.back")} onClick={() => setQuitting(true)} className="inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"><svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg></button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-base font-black">{title}{failed && <span role="status" className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">{t("match.unsynced")}</span>}</div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="truncate">{subtitle}</span>{viewers > 1 && <span className="inline-flex shrink-0 items-center gap-1 font-bold whitespace-nowrap text-signature-foreground"><span aria-hidden="true" className="size-1.5 rounded-full bg-signature" />{t("match.live.phones", { count: viewers })}</span>}</div>
          </div>
          <div role="group" aria-label={t("match.input")} className="flex w-[150px] gap-0.5 rounded-full bg-muted p-[3px]">
            {(["board", "keys"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={input === m} onClick={() => setInput(m)} className={`h-[30px] flex-1 rounded-full text-[13px] font-bold ${input === m ? "bg-card shadow-control" : "text-muted-foreground"}`}>{t(`match.${m}`)}</button>
            ))}
          </div>
        </div>

        {x01 && <X01Cards seats={seats} remaining={remaining} average={x01.average} legsWon={x01.legsWon} showLegs={match.legsToWin > 1} current={current} />}
        {cr && (
          <CricketScore
            seats={seats} marks={fresh ? cr.marks.map(() => Object.fromEntries(CRICKET_TARGETS.map((c) => [c, 0]))) : cr.marks}
            points={fresh ? cr.points.map(() => 0) : cr.points} mpr={cr.mpr} legsWon={cr.legsWon} showLegs={match.legsToWin > 1}
            closedByAll={fresh ? [] : cr.closedByAll} current={current} focus={current ?? lastTurn?.player ?? 0}
          />
        )}

        <div className="flex flex-col gap-1.5 px-3 pt-2">
          <div className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate text-sm font-extrabold">{nowName}</span>
            {[0, 1, 2].map((i) => {
              const d = turnDarts[i];
              return <span key={i} className={`inline-flex h-[30px] min-w-[46px] items-center justify-center rounded-[10px] px-1.5 text-sm font-extrabold ${d ? "bg-signature-soft text-signature-foreground" : "bg-muted text-muted-foreground"}`}>{d ? dartLabel(d) : "–"}</span>;
            })}
            <span className="w-11 text-right text-lg font-black tabular-nums">{turnDarts.length ? (cricket ? t("match.marksShort", { count: total }) : total) : ""}</span>
          </div>
          <div className="flex min-h-[22px] items-center justify-between gap-2 text-xs">
            {notice && <span role="status" className="rounded-full bg-accent px-2.5 py-0.5 font-bold text-accent-foreground">{notice}</span>}
          {!notice && <span key={lastTurn ? `${state.legIndex}:${leg.turns.length}` : "first"} className={`text-muted-foreground ${lastTurn?.player === ghostSeat ? "ghost-turn" : ""}`}>{last ? t(last.key, last.params) : t("match.firstThrow")}</span>}
          {route && !notice && <span className="rounded-full bg-accent px-2.5 py-0.5 font-extrabold whitespace-nowrap text-accent-foreground">{t("match.checkout", { route: routeText(route) })}</span>}
          </div>
        </div>

        <div className="order-last flex gap-2 px-3 pt-2 pb-4 landscape:mt-auto landscape:pb-1">
          <button type="button" onClick={undoDart} disabled={!hasDarts} className={btn}>
            <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>{t("match.undo")}
          </button>
          {input === "board" && <button type="button" onClick={() => addDart({ ...MISS })} disabled={state.finished || sheetOpen || ghostToMove} className={btn}>{t("match.miss")}</button>}
          <button type="button" onClick={endTurn} disabled={legWon || state.current.dartsThrown === 0} className={btn}>{t("match.endTurn")}</button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col landscape:col-start-2 landscape:row-start-1">
        {input === "board"
          ? <Board cricket={cricket} disabled={state.finished || sheetOpen || ghostToMove} turnDarts={turnDarts} onDart={addDart} />
          : <KeyPad cricket={cricket} disabled={state.finished || sheetOpen || ghostToMove} onDart={addDart} />}
      </div>

      {sheet}

      {gang && <WhoAreYou open={asking} code={code} players={gang.players} onClose={() => { setMe(readMe(code)); setAskClosed(true); }} />}

      <Dialog open={quitting} onClose={() => setQuitting(false)} title={t("match.quit.title")}>
        <p className="mb-4 text-sm text-muted-foreground">{t("match.quit.text")}</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate(`/g/${code}`)} className="h-11 flex-1 rounded-[14px] font-bold">{t("match.quit.later")}</Button>
          <Button variant="outline" onClick={() => void cancelMatch()} className="h-11 flex-1 rounded-[14px] font-bold text-danger">{t("match.quit.cancel")}</Button>
        </div>
      </Dialog>
    </div>
  );
}
