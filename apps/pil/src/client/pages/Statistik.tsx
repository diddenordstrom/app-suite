import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { cn, EmptyState, ErrorText, SegmentedControl, Spinner } from "../ui";
import { ApiError, getGang, type Gang } from "../api";
import { normalizeCode } from "../codes";
import { locale, t } from "../i18n";
import { BackIcon, ChevronIcon } from "../components/icons";
import { StatChart, type ChartPoint } from "../components/StatChart";
import { gameLabel, outText, whenText } from "../matchText";
import { ghostName, legsWon, fmtDelta, fmtNum, ownScore, participantNames, sharePct, shortDate } from "../statsFormat";
import { TrainingSummaryTable } from "../components/TrainingSummary";
import { useGangMatches } from "../useGangMatches";
import { readLastPlayer as readLast, writeLastPlayer as writeLast } from "../lastPlayer";
import { useGangTrainings } from "../useGangTrainings";
import { trainingSummary } from "@/shared/training";
import { cricketStats, groupAverage, headToHead, playedBy, trend, x01Stats, type Played, type StatGame } from "@/shared/stats";

type PeriodKey = "30" | "90" | "all";
const DAYS: Record<PeriodKey, number | null> = { "30": 30, "90": 90, all: null };
const DAY_MS = 86_400_000;

interface TileData { label: string; value: string; sub: string }

/** Statistics for one player, period and game. The player is in the path; without one, the last viewed. */
export function Statistik() {
  const code = normalizeCode(useParams().code ?? "");
  const paramId = useParams().playerId;
  const navigate = useNavigate();
  const [gang, setGang] = useState<Gang | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const { matches, loading, failed } = useGangMatches(code);
  const { trainings } = useGangTrainings(code);
  const [period, setPeriod] = useState<PeriodKey>("90");
  const [game, setGame] = useState<StatGame>("x01");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    getGang(code).then((g) => { if (live) setGang(g); }, (e) => { if (live) setError(e instanceof ApiError ? e : new ApiError(t("error.generic"), 0)); });
    return () => { live = false; };
  }, [code]);

  const shown = useMemo(() => gang?.players.filter((p) => !p.archived || p.id === paramId) ?? [], [gang, paramId]);
  const selectedId = shown.find((p) => p.id === paramId)?.id ?? shown.find((p) => p.id === readLast(code))?.id ?? shown[0]?.id;
  useEffect(() => { if (selectedId) writeLast(code, selectedId); }, [code, selectedId]);

  const nameOf = (id: string) => gang?.players.find((p) => p.id === id)?.name;
  const from = DAYS[period] === null ? undefined : now - DAYS[period] * DAY_MS;

  const data = useMemo(() => {
    if (!selectedId) return null;
    const range = { from };
    const played = playedBy(matches, selectedId, game, range);
    const raw = game === "x01" ? x01Stats(matches, selectedId, range) : cricketStats(matches, selectedId, range);
    const perMatch = "average" in raw ? raw.perMatch.map((p) => ({ matchId: p.matchId, startedAt: p.startedAt, value: (p as { average: number }).average })) : raw.perMatch.map((p) => ({ matchId: p.matchId, startedAt: p.startedAt, value: p.mpr }));
    const first = perMatch[0]?.startedAt;
    const change = first === undefined ? null : trend(perMatch, from ?? first, from === undefined ? perMatch[perMatch.length - 1].startedAt : now);
    return { played, raw, perMatch, change, group: groupAverage(matches, game, range), h2h: headToHead(matches, selectedId, game, range) };
  }, [matches, selectedId, game, from, now]);

  const trainRows = useMemo(() => (selectedId ? trainingSummary(trainings, selectedId, { from }) : []), [trainings, selectedId, from]);

  if (error) return <Shell code={code} title={t("stats.title")}><ErrorText>{error.message}</ErrorText></Shell>;
  if (!gang || loading) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;

  const selected = shown.find((p) => p.id === selectedId);
  const cricket = game === "cricket";
  const fmtV = (n: number) => fmtNum(n, cricket ? 2 : 1, locale);
  const dec = (n: number) => fmtNum(n, 1, locale);
  const pct = (n: number) => String(Math.round(n));

  return (
    <Shell code={code} back={gang.name} title={t("stats.title")}>
      {failed && <ErrorText>{t("stats.loadError")}</ErrorText>}
      {shown.length === 0 || !selected ? (
        <EmptyState title={t("stats.title")}>{t("stats.noPlayers")}</EmptyState>
      ) : (
        <>
          <div role="radiogroup" aria-label={t("stats.player")} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
            {shown.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p.id === selectedId}
                onClick={() => navigate(`/g/${code}/statistik/${p.id}`, { replace: true })}
                className={cn(
                  "h-9 shrink-0 rounded-full border px-3.5 text-sm font-extrabold",
                  p.id === selectedId ? "border-signature bg-signature-soft text-signature-foreground" : "border-border bg-card text-foreground",
                )}
              >{p.name}</button>
            ))}
          </div>
          <SegmentedControl className="w-full [&>button]:flex-1" aria-label={t("stats.period")} value={period} onChange={setPeriod}
            options={[{ value: "30", label: t("stats.period.30") }, { value: "90", label: t("stats.period.90") }, { value: "all", label: t("stats.period.all") }]} />
          <SegmentedControl className="w-full [&>button]:flex-1" aria-label={t("stats.game")} value={game} onChange={setGame}
            options={[{ value: "x01", label: t("stats.game.x01") }, { value: "cricket", label: t("newMatch.cricket") }]} />

          <Link to={`/g/${code}/bli-battre/${selected.id}`} className="flex h-12 items-center justify-between rounded-[14px] border border-border bg-card px-3.5 font-bold">
            <span>{t("tips.statsLink")}</span>
            <ChevronIcon open={false} />
          </Link>

          {!data || data.played.length === 0 ? (
            <section className="rounded-2xl border border-card-edge bg-card p-5 text-center shadow-card">
              <h2 className="text-[15px] font-extrabold">{t("stats.empty.title")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{matches.some((m) => m.finishedAt !== null) ? t("stats.empty.text", { name: selected.name, game: cricket ? t("newMatch.cricket") : t("stats.game.x01") }) : t("stats.empty.gang")}</p>
            </section>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {tiles(data.raw, cricket, { dec, fmtV, pct }).map((x) => (
                  <div key={x.label} className="min-w-0 rounded-[14px] border border-border bg-card px-3 py-2.5">
                    <div className="text-xs font-bold text-muted-foreground">{x.label}</div>
                    <div className="truncate text-[26px] leading-8 font-black tabular-nums">{x.value}</div>
                    <div className="text-xs text-muted-foreground">{x.sub}</div>
                  </div>
                ))}
              </div>

              <section className="flex flex-col gap-1 rounded-2xl border border-card-edge bg-card px-4 py-3.5 shadow-card">
                <h2 className="text-[15px] font-extrabold">{cricket ? t("stats.chart.cricket") : t("stats.chart.x01")}</h2>
                <p className="text-xs text-muted-foreground">{cricket ? t("stats.chartHint.cricket") : t("stats.chartHint.x01")}</p>
                <StatChart
                  points={data.perMatch.map((p): ChartPoint => {
                    const pl = data.played.find((x) => x.match.id === p.matchId)!;
                    return { key: p.matchId, value: p.value, tip: { value: fmtV(p.value) + (cricket ? " MPR" : ""), meta: resultText(pl, nameOf, "tip", now) } };
                  })}
                  reference={data.group > 0 ? data.group : null}
                  seriesLabel={selected.name}
                  referenceLabel={t("stats.groupAvg", { value: fmtV(data.group) })}
                  step={cricket ? 0.5 : 10}
                  floor={0}
                  axisFmt={(v) => (cricket ? fmtNum(v, 1, locale) : String(v))}
                  firstDate={shortDate(data.perMatch[0].startedAt, now, locale)}
                  lastDate={shortDate(data.perMatch[data.perMatch.length - 1].startedAt, now, locale)}
                  label={t("stats.chartLabel", { name: selected.name, what: cricket ? t("stats.mpr") : t("stats.avg").toLowerCase(), count: data.perMatch.length, avg: fmtV(data.group) })}
                  idle={data.change ? t("stats.trend", { delta: `${fmtDelta(data.change.delta, cricket ? 2 : 1, locale)}` }) : t("stats.trend.none")}
                />
              </section>

              <section className="flex flex-col gap-2.5 rounded-2xl border border-card-edge bg-card px-4 py-3.5 shadow-card">
                <h2 className="text-[15px] font-extrabold">{t("stats.h2h")}</h2>
                {data.h2h.map((h) => (
                  <div key={"playerId" in h.opponent ? h.opponent.playerId : `g:${"guest" in h.opponent ? h.opponent.guest : "ghost"}`} className="flex flex-col gap-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate font-extrabold">{t("stats.vs", { name: "playerId" in h.opponent ? (nameOf(h.opponent.playerId) ?? "?") : "guest" in h.opponent ? h.opponent.guest : ghostName(h.opponent.ghost) })}</span>
                      <span className="shrink-0 tabular-nums">{t("stats.h2hLine", { wins: h.wins, losses: h.losses })}</span>
                    </div>
                    <div className="flex h-2.5 gap-0.5" aria-hidden="true">
                      <div className="rounded bg-signature" style={{ flexGrow: h.wins }} />
                      <div className="rounded bg-muted" style={{ flexGrow: h.losses }} />
                    </div>
                  </div>
                ))}
              </section>

              <section className="rounded-2xl border border-card-edge bg-card px-4 pt-3.5 pb-1.5 shadow-card">
                <h2 className="mb-1.5 text-[15px] font-extrabold">{t("stats.matches")}</h2>
                <ul>
                  {[...data.played].reverse().slice(0, 10).map((pl) => {
                    const won = pl.match.winnerIndex === pl.index;
                    const value = data.perMatch.find((p) => p.matchId === pl.match.id)?.value ?? 0;
                    return (
                      <li key={pl.match.id} className="flex items-center gap-2.5 border-t border-border py-2.5">
                        <span className={cn("inline-flex size-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-black", won ? "bg-signature-soft text-signature-foreground" : "bg-muted text-muted-foreground")}>{won ? t("stats.resultWin") : t("stats.resultLoss")}</span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-extrabold">{resultText(pl, nameOf, "row", now)}</div>
                          <div className="truncate text-xs text-muted-foreground">{[gameLabel(pl.match.game), outText(pl.match), shortDate(pl.match.startedAt, now, locale)].filter(Boolean).join(" · ")}</div>
                        </div>
                        <span className="text-[15px] font-black tabular-nums">{fmtV(value)}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}

          <section className="rounded-2xl border border-card-edge bg-card px-4 pt-3.5 pb-2 shadow-card" aria-labelledby="train-title">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="train-title" className="text-[15px] font-extrabold">{t("training.title")}</h2>
              <Link to={`/g/${code}/traning`} className="text-xs font-bold text-primary">{t("training.statsOpen")}</Link>
            </div>
            <p className="mt-1 mb-1.5 text-xs text-muted-foreground">{t("training.statsNote")}</p>
            {trainRows.length === 0
              ? <p className="border-t border-border py-3 text-sm text-muted-foreground">{t("training.statsEmpty", { name: selected.name })}</p>
              : <TrainingSummaryTable rows={trainRows} />}
          </section>
        </>
      )}
    </Shell>
  );
}

function Shell({ code, back, title, children }: { code: string; back?: string; title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-4 pt-4 pb-8">
      <div className="flex flex-col gap-0.5">
        <Link to={`/g/${code}`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{back ?? t("back")}</Link>
        <h1 className="text-[26px] leading-8 font-black">{title}</h1>
      </div>
      {children}
    </main>
  );
}

/** "vann mot Sam 2–1" or, in the callout, "2 dec · vann mot Sam 2–1"; the score is from the player's side. */
function resultText(pl: Played, nameOf: (id: string) => string | undefined, as: "tip" | "row", now: number): string {
  const { match, index } = pl;
  const names = participantNames(match, nameOf, (n) => t("match.player", { n }));
  const opponents = names.filter((_, i) => i !== index).join(", ");
  const won = match.winnerIndex === index;
  const score = ownScore(legsWon(match), index);
  const date = whenText(match.startedAt, now);
  if (as === "tip") return t(won ? "stats.tip.won" : "stats.tip.lost", { date, opponents, score });
  return t(won ? "stats.rowWon" : "stats.rowLost", { opponents, score });
}

type Raw = ReturnType<typeof x01Stats> | ReturnType<typeof cricketStats>;
const isX01 = (r: Raw): r is ReturnType<typeof x01Stats> => "average" in r;

/** The stat tiles in the mock's order for each game. */
function tiles(raw: Raw, cricket: boolean, f: { dec: (n: number) => string; fmtV: (n: number) => string; pct: (n: number) => string }): TileData[] {
  const wins = (r: Raw): TileData => ({
    label: t("stats.wins"),
    value: `${r.wins}–${r.losses}`,
    sub: t("stats.winsSub", { pct: sharePct(r.matchesPlayed ? r.wins / r.matchesPlayed : 0), count: r.matchesPlayed }),
  });
  if (isX01(raw)) {
    const fd = raw.favouriteDouble;
    const co = raw.checkout;
    return [
      { label: t("stats.avg"), value: f.dec(raw.average), sub: t("stats.first9", { value: f.dec(raw.first9Average) }) },
      wins(raw),
      { label: t("stats.dartsPerLeg"), value: raw.dartsPerWonLeg ? f.dec(raw.dartsPerWonLeg.avg) : "–", sub: raw.dartsPerWonLeg ? t("stats.bestLeg", { n: raw.dartsPerWonLeg.best }) : "" },
      { label: t("stats.checkout"), value: co.attempts ? t("stats.pct", { n: f.pct(co.pct) }) : "–", sub: co.attempts ? t("stats.checkoutSub", { hits: co.hits, attempts: co.attempts, n: co.highest }) : "" },
      { label: t("stats.counts"), value: `${raw.counts.s180} · ${raw.counts.s140} · ${raw.counts.s100}`, sub: t("stats.countsSub") },
      { label: t("stats.favDouble"), value: fd?.dart ?? "–", sub: fd ? t("stats.favDoubleSub", { pct: f.pct(fd.pct), hits: fd.hits, attempts: fd.attempts }) : "" },
    ];
  }
  void cricket;
  const fn = raw.favouriteNumber;
  return [
    { label: t("stats.mpr"), value: f.fmtV(raw.mpr), sub: t("stats.first3", { value: f.fmtV(raw.first3Mpr) }) },
    wins(raw),
    { label: t("stats.roundsPerLeg"), value: raw.roundsPerWonLeg ? f.dec(raw.roundsPerWonLeg.avg) : "–", sub: raw.roundsPerWonLeg ? t("stats.bestLegRounds", { n: raw.roundsPerWonLeg.best }) : "" },
    { label: t("stats.pointsPerLeg"), value: String(Math.round(raw.pointsPerLeg)), sub: t("stats.pointsSub") },
    { label: t("stats.rounds"), value: `${raw.rounds.m5} · ${raw.rounds.m7} · ${raw.rounds.m9}`, sub: t("stats.roundsSub") },
    { label: t("stats.favNumber"), value: fn ? (fn.target === 25 ? t("stats.bull") : String(fn.target)) : "–", sub: fn ? t("stats.favNumberSub", { pct: sharePct(fn.share) }) : "" },
  ];
}
