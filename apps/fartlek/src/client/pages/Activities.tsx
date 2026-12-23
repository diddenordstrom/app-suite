import { BackArrow } from "../pagetitle";
import { SameSessionCard } from "../samesession";
import { RaceBadge, RaceQuestion } from "../raceresults";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ManualLogDialog } from "../manuallog";
import { api, useAction, useApi, useCached } from "../http";
import { peek, setData } from "../cache";
import { useFmt, useSettings } from "../prefs";
import { ActivityListSkeleton, ActivitySkeleton } from "../skeletons";
import { fmtKg } from "../gymlog";
import { Badge, BarChart, BusyButton, Button, Card, cn, CardTitle, EmptyState, ErrorText, Field, InfoTip, Input, Select, Spinner, Stat, Textarea } from "../ui";
import { EasyBadge, activityTypeName, fmtDay, painArea } from "../bits";
import { locale, t } from "../i18n";
import type { ActivityDetail, ActivityRow } from "../types";
import { PainPicker, painWordText, type PainValue } from "../painpicker";
import { RunChanges } from "../reveal";
import { Curves } from "../curves";
import { GearChips, GearCounts } from "../gear";
import { WeatherCard } from "../weatheraddon";
import { exName, setsText } from "../gymlog";
import { PlannedCard, stepBands } from "../stepresults";
import { fmtClock, fmtDuration, fmtNum, fmtPlanMin, toUserDist } from "@/shared/format";
import { distanceName, durationLabel } from "../perf";
import { EASY_MIN, countsAsEasy } from "@/shared/zones";
import type { PainEntry } from "@/shared/types";
import { DRIFT, type ActivityLog } from "@/shared/activitylog";
import { SPORT_FACTORS, type ActivityLoad } from "@/shared/load";
import { activityIconKey, SPORT_ICON, TypeTile } from "../typeicon";
import { BrickRow } from "../sportdetail";
import { SwimrunDetail } from "./SwimrunDetail";
import { RideDetail } from "./RideDetail";
import { SwimDetail } from "./SwimDetail";
import { disciplineOf } from "@/shared/sports";
import { isOpenWater } from "@/shared/sportload";
import { isTriSport, type TriSport } from "@/shared/types";
import { ActivityLink, ActivityTitle, morphStyle, useActivityMorph, type ActivityHint } from "../transitions";

/** How the load was measured, and for other sports how much of it counts towards fitness and fatigue. */
function loadSub(l: ActivityLoad, trimp: number | null): string {
  const f = SPORT_FACTORS[l.sport];
  return [
    t(l.gap ? "load.method.rTSSgap" : `load.method.${l.method}`),
    trimp != null ? `TRIMP ${trimp}` : null,
    l.sport !== "run" ? t("load.counts", { fit: Math.round(f.fitness * 100), fat: Math.round(f.fatigue * 100) }) : null,
  ].filter(Boolean).join(" · ");
}

function PainChips({ pain }: { pain: PainEntry[] }) {
  return <>{pain.map((p) => <Badge key={p.id} tone={p.level >= 5 ? "danger" : "warning"}>{painArea(p.area)} · {painWordText(p.level)}</Badge>)}</>;
}

interface ActivityList { items: ActivityRow[]; more: boolean }
const LIST_KEY = "activities:list";
const PAGE = 30;

/** The list as far as it was paged, refetched in one go (at most 200 per request), so coming back keeps it. */
async function fetchList(key: string): Promise<ActivityList> {
  const want = Math.max(PAGE, peek<ActivityList>(key)?.data?.items.length ?? 0);
  const items: ActivityRow[] = [];
  let more = true;
  while (more && items.length < want) {
    const r = await api<ActivityList>(`/activities?limit=${Math.min(200, want - items.length)}&offset=${items.length}`);
    items.push(...r.items);
    more = r.more && r.items.length > 0;
  }
  return { items, more };
}

export function Activities() {
  const fmt = useFmt();
  const { data, error, loading, reload } = useCached(LIST_KEY, fetchList);
  const items = data?.items ?? [];
  const more = data?.more ?? false;
  const page = useAction(async () => {
    const r = await api<ActivityList>(`/activities?limit=${PAGE}&offset=${items.length}`);
    setData<ActivityList>(LIST_KEY, (prev) => {
      const seen = new Set(prev?.items.map((a) => a.id));
      return { items: [...(prev?.items ?? []), ...r.items.filter((a) => !seen.has(a.id))], more: r.more };
    });
  });
  const [logging, setLogging] = useState(false);
  const { settings } = useSettings();
  /** The bike or the pool while it is on: such a row has the sport's own icon and amounts. */
  const own = (a: ActivityRow): TriSport | null => { const d = a.isRun ? null : disciplineOf(a.typeKey); return isTriSport(d) && settings.sports.includes(d) ? d : null; };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("nav.activities")}</h1>
        <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
          <Link to="/gym/history" className="text-sm text-primary hover:underline">{t("gym.history")}</Link>
          <Button variant="outline" className="h-9 px-3" onClick={() => setLogging(true)}>+ {t("manual.add")}</Button>
          <Link to="/gym/session" className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground">{t("gym.startAny")}</Link>
        </div>
      </div>
      <ErrorText>{error ?? page.error}</ErrorText>
      {data && !items.length && <EmptyState title={t("activities.emptyTitle")}>{t("activities.emptyText")}</EmptyState>}
      {items.length > 0 && (
        <Card className="p-0">
          <ul className="divide-y divide-border">
            {items.map((a) => { const sport = own(a); return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid sm:grid-cols-[minmax(0,1fr)_auto]">
                <ActivityLink id={a.id} hint={{ name: a.name, date: a.date, typeKey: a.typeKey }} morph={false}
                  className="press flex min-w-0 basis-full items-center gap-3 hover:underline sm:basis-auto">
                  <TypeTile icon={sport ? SPORT_ICON[sport] : activityIconKey(a, a.planned)} />
                  <div className="min-w-0">
                    <ActivityTitle id={a.id} className="w-fit max-w-full truncate font-medium">{a.name}</ActivityTitle>
                    <div className="text-xs text-muted-foreground">{fmtDay(a.date)} · {activityTypeName(a.typeKey)}{a.detail && ` · ${t(`tri.activities.list.${a.detail}`)}`}</div>
                  </div>
                </ActivityLink>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-12 tabular-nums sm:col-start-2 sm:row-start-1 sm:pl-0">
                  {a.isRun && <span className="text-right sm:w-16">{fmt.dist(a.distanceM / 1000)}</span>}
                  {sport && a.distanceM > 0 && <span className="whitespace-nowrap text-right sm:w-16">{sport === "swim" ? (isOpenWater(a.typeKey) ? t("tri.activities.about", { v: fmt.metres(a.distanceM) }) : fmt.metres(a.distanceM)) : fmt.dist(a.distanceM / 1000)}</span>}
                  <span className="text-right text-muted-foreground sm:w-12 whitespace-nowrap">{settings.sports.length ? fmtPlanMin(a.durationS / 60) : fmtDuration(a.durationS)}</span>
                  {a.isRun && <span className="text-right text-muted-foreground sm:w-20">{fmt.pace(a.durationS / (a.distanceM / 1000))}</span>}
                  {sport && <span className="whitespace-nowrap text-right text-muted-foreground empty:hidden sm:w-20 sm:empty:block">{sport === "bike" ? (a.avgPower != null ? fmt.watts(a.avgPower) : "") : a.distanceM > 0 && !isOpenWater(a.typeKey) ? fmt.pace100((a.swimS || a.durationS) / (a.distanceM / 100)) : ""}</span>}
                  <span className="whitespace-nowrap text-right text-muted-foreground sm:w-14">{a.avgHr ? `${Math.round(a.avgHr)} bpm` : ""}</span>
                </div>
                {/* On a wide screen the badges sit under the name, so the name keeps the room instead of being cut short. */}
                <div className="flex flex-wrap items-center gap-1.5 pl-12 empty:hidden sm:col-start-1 sm:row-start-2">
                  {a.isRun && !a.thresholdFlag && <EasyBadge score={a.easyScore} />}
                  {/* Yoga and the like carry no load: no "load 0" (docs/decisions/fartlek-cross-sports.md). */}
                  {a.load.sport !== "mobility" && <Badge title={t("load.by", { method: t(a.load.gap ? "load.method.rTSSgap" : `load.method.${a.load.method}`) })}>{t("load.badge", { load: a.load.load })}</Badge>}
                  <PainChips pain={a.pain} />
                  {/* Flagging and unflagging live on the run's page, not in the list. */}
                  {a.isRun && a.thresholdFlag && <Badge>{t("threshold.title")} ✓</Badge>}
                </div>
              </li>
            ); })}
          </ul>
        </Card>
      )}
      {!data && !error && <ActivityListSkeleton />}
      {(page.busy || (loading && data)) && <div className="flex items-center gap-2 text-muted-foreground"><Spinner /> {t("common.loading")}…</div>}
      {more && !page.busy && !loading && <Button variant="outline" onClick={() => page.run()}>{t("activities.loadMore")}</Button>}
      {logging && <ManualLogDialog onClose={() => setLogging(false)} onSaved={() => { setLogging(false); void reload(); }} />}
    </div>
  );
}

export function ActivityPage() {
  const { id = "" } = useParams();
  const { data, error, reload } = useApi<ActivityDetail>(`/activities/${encodeURIComponent(id)}`);
  const flag = useAction((f: boolean) => api(`/activities/${encodeURIComponent(id)}/flag`, { body: { flag: f } }), reload);
  const morph = useActivityMorph(id);
  // Not loaded yet: the header from what the link knew (or the list has), so the title morphs into place at
  // once. The header stays the same element when the data comes, which a running transition needs.
  const hint = (useLocation().state as { activity?: ActivityHint } | null)?.activity
    ?? peek<ActivityList>(LIST_KEY)?.data?.items.find((x) => x.id === id);

  const isManual = id.startsWith("manual:");
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data && !hint) return <ActivitySkeleton />;
  const a = data?.activity;
  const head = a ?? hint!;
  const sub = [fmtDay(head.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), a?.startTimeLocal.slice(11, 16), activityTypeName(head.typeKey)]
    .filter(Boolean).join(" · ");

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <ActivityHeader name={head.name} morph={morph} sub={sub}>
          {data && (data.race || data.gear) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {data.race && <RaceBadge race={data.race} />}
              {data.gear && <GearChips activityId={data.activity.id} gear={data.gear} onChange={reload} />}
            </div>
          )}
        </ActivityHeader>
        {data && a?.isRun && !isManual && (
          <BusyButton variant={a.thresholdFlag ? "ghost" : "outline"} busy={flag.busy} busyLabel={`${t("activity.fetchingLaps")}…`} onClick={() => flag.run(!a.thresholdFlag)}>
            {a.thresholdFlag ? t("activity.unflag") : data.suggestedThreshold ? t("activity.flagSuggested") : t("activity.flag")}
          </BusyButton>
        )}
      </header>
      {data && isManual && <ManualNote id={id} />}
      {data?.gear && <GearCounts gear={data.gear} />}
      {data ? <ActivityBody data={data} reload={reload} flagError={flag.error} /> : <ActivitySkeleton header={false} />}
    </div>
  );
}

/** A session logged by hand: says the watch replaces it, and can be deleted (docs/decisions/fartlek-light-mode.md). */
function ManualNote({ id }: { id: string }) {
  const navigate = useNavigate();
  const del = useAction(() => api(`/activities/${encodeURIComponent(id)}`, { method: "DELETE" }), () => {
    setData<ActivityList>(LIST_KEY, (prev) => ({ items: (prev?.items ?? []).filter((x) => x.id !== id), more: prev?.more ?? false }));
    navigate("/activities");
  });
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{t("manual.logged")}</span>
      <BusyButton variant="outline" className="h-8 text-xs" busy={del.busy} onClick={() => del.run()}>{t("manual.delete")}</BusyButton>
      <ErrorText>{del.error}</ErrorText>
    </Card>
  );
}

/**
 * The stretch a best-effort link points at: `?hl=d5000` is the fastest 5 km, `?hl=t1200` the best 20 minutes (client/perf.tsx).
 * Null when the parameter is absent or the run has no such effort stored. `to` is the start plus the moving time, close
 * enough to the end for shading when the run had a short pause inside the stretch.
 */
function effortMark(data: ActivityDetail, hl: string | null, km: (m: number) => string): { from: number; to: number; text: string } | null {
  const n = Number(hl?.slice(1));
  if (!hl || !Number.isFinite(n)) return null;
  if (hl[0] === "d") {
    const e = data.efforts.distances.find((x) => x.distanceM === n);
    return e ? { from: e.startS, to: e.startS + e.timeS, text: t("effort.markDistance", { name: distanceName(n), time: fmtClock(e.timeS), at: fmtDuration(e.startS) }) } : null;
  }
  if (hl[0] === "t") {
    const e = data.efforts.durations.find((x) => x.durationS === n);
    return e ? { from: e.startS, to: e.startS + e.durationS, text: t("effort.markDuration", { name: durationLabel(n), dist: km(e.distanceM), at: fmtDuration(e.startS) }) } : null;
  }
  return null;
}

/** Everything under the header, once the activity is loaded. */
function ActivityBody({ data, reload, flagError }: { data: ActivityDetail; reload: () => Promise<void>; flagError: string | null }) {
  const fmt = useFmt();
  const { settings } = useSettings();
  const a = data.activity;
  const id = a.id;
  const retry = useAction(() => api(`/activities/${encodeURIComponent(id)}/detail`, { method: "POST" }), reload);
  const delPain = useAction((pid: number) => api(`/pain/${pid}`, { method: "DELETE" }), reload);
  const pace = a.distanceM > 0 ? a.durationS / (a.distanceM / 1000) : null;
  const zs = data.metrics.zoneSecs;
  const zTotal = zs ? zs.reduce((x, y) => x + y, 0) : 0;
  const toElev = (m: number) => (fmt.units === "imperial" ? m * 3.28084 : m);
  const elevText = (m: number) => `${Math.round(toElev(m))} ${fmt.units === "imperial" ? "ft" : "m"}`;
  const lapCad = data.laps.some((l) => l.cadence != null);
  const lapElev = data.laps.some((l) => l.elevGain != null || l.elevLoss != null);
  const hasIntervals = data.laps.some((l) => l.isInterval);

  const log = (
    <Card>
      <CardTitle>{t("log.title")}</CardTitle>
      <LogForm key={`${a.id}:${JSON.stringify(data.log)}`} activityId={a.id} log={data.log} metrics={data.logMetrics} onSaved={reload} />
    </Card>
  );
  const [params, setParams] = useSearchParams();
  const mark = effortMark(data, params.get("hl"), (m) => fmt.dist(m / 1000, 2));
  // Coming from a best-effort link the curves are what was asked for, and on a planned run they sit far down the page.
  const curvesRef = useRef<HTMLDivElement>(null);
  const marked = mark != null;
  useEffect(() => { if (marked) curvesRef.current?.scrollIntoView({ block: "start" }); }, [marked, id]);

  const score = data.metrics.easyScore;
  const easyVerdict = a.isRun && !a.thresholdFlag && score != null
    ? { yes: countsAsEasy(score), pct: Math.round(score * 100), where: t("easy.inZones12") }
    : null;

  // A ride or a swim of a sport that is on has a page of its own.
  const own = data.sport;
  if (data.swimrun) return <SwimrunDetail data={data} reload={reload} log={log} />;
  if (own?.ride) return <RideDetail data={data} detail={{ ...own, ride: own.ride }} reload={reload} log={log} />;
  if (own?.swim) return <SwimDetail data={data} detail={{ ...own, swim: own.swim }} reload={reload} log={log} />;

  return (
    <>
      <ErrorText>{flagError ?? retry.error ?? delPain.error}</ErrorText>
      <RunChanges changes={data.changes} />
      {data.candidate && <RaceQuestion activityId={a.id} candidate={data.candidate} avgHr={a.avgHr} thresholdHr={data.estimate?.hr ?? null} onDone={reload} />}

      <Card className={cn("grid grid-cols-2 gap-4 sm:grid-cols-3", data.kcal != null ? "lg:grid-cols-7" : "lg:grid-cols-6")}>
        <Stat label={t("stat.distance")} value={a.distanceM ? fmt.dist(a.distanceM / 1000, 2) : "–"}
          sub={a.elevationGain != null ? t("activity.elevSub", { elev: elevText(a.elevationGain) }) : undefined} />
        <Stat label={t("stat.time")} value={fmtDuration(a.durationS)} />
        <Stat label={t("stat.pace")} value={a.isRun ? fmt.pace(pace) : "–"}
          sub={data.avgCadence != null ? t("activity.cadenceSub", { spm: data.avgCadence }) : undefined} />
        <Stat label={t("stat.avgMaxHr")} value={a.avgHr ? `${Math.round(a.avgHr)} / ${a.maxHr ? Math.round(a.maxHr) : "–"}` : "–"} />
        {data.kcal != null && <Stat label={t("stat.kcal")} value={t("activity.kcalValue", { kcal: data.kcal })} sub={t("activity.kcalSub", { kg: fmtKg(data.kcalKg!) })} />}
        <Stat label={t("load.title")} value={data.metrics.load.load} sub={loadSub(data.metrics.load, data.metrics.trimp)} />
        <Stat label={t("easy.score")} value={data.metrics.easyScore != null && !a.thresholdFlag ? `${Math.round(data.metrics.easyScore * 100)}%` : "–"}
          sub={t("easy.zones12")} />
      </Card>

      {easyVerdict && (
        <p className={cn("text-sm", easyVerdict.yes ? "font-medium text-success" : "text-muted-foreground")}>
          {t(easyVerdict.yes ? "easy.countsYes" : "easy.countsNo", { pct: easyVerdict.pct, min: EASY_MIN * 100, where: easyVerdict.where })}
        </p>
      )}

      {data.detailStatus === "failed" && (
        <Card className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{t("activity.fitFailed", { error: data.detailError ?? "" })}</span>
          <BusyButton variant="outline" busy={retry.busy} onClick={() => retry.run()}>{t("common.tryAgain")}</BusyButton>
        </Card>
      )}
      {data.detailStatus === "none" && a.isRun && <p className="text-sm text-muted-foreground">{t("activity.detailPending")}</p>}

      {data.weather && <WeatherCard w={data.weather} />}

      {data.brick && <BrickRow brick={data.brick} />}
      {data.planned?.match && (
        <PlannedCard activityId={a.id} planned={data.planned} lapStarts={data.laps.map((l) => l.startS ?? null)} onChange={reload} />
      )}
      {data.planned?.match?.ok && <SameSessionCard activityId={a.id} />}
      {data.gymSession && <GymSessionCard session={data.gymSession} />}

      {data.series.length > 0 && (
        <Card ref={curvesRef} data-tour="activity-curves" className="scroll-mt-4">
          <CardTitle>{t("activity.curves")}</CardTitle>
          {mark && (
            <p className="mb-2 flex items-center justify-between gap-3 text-sm">
              <span>{mark.text}</span>
              <button type="button" className="shrink-0 text-muted-foreground" aria-label={t("effort.clear")} onClick={() => setParams({}, { replace: true })}>✕</button>
            </p>
          )}
          {data.reserve && <ReserveLine reserve={data.reserve} />}
          <Curves series={data.series} bands={[...stepBands(data.planned?.match), ...(mark ? [{ from: mark.from, to: mark.to, pace: null, highlight: true }] : [])]} />
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {data.histogram.length > 0 && (
          <Card>
            <CardTitle>{t("activity.timeAtHr")}</CardTitle>
            <BarChart height={180} valueLabel={t("activity.minutes")} yFormat={(v) => `${Math.round(v)}m`}
              bars={data.histogram.map((h) => ({
                key: String(h.bpm), label: String(h.bpm), value: h.secs / 60,
                tip: <><div className="font-medium">{h.bpm}–{h.bpm + 4} bpm</div><div>{fmtDuration(h.secs)}</div></>,
              }))} />
          </Card>
        )}
        {zs && zTotal > 0 && (
          <Card>
            <CardTitle>{settings.zones ? t("activity.zonesYours") : t("activity.zonesWatch")}</CardTitle>
            <ul className="space-y-1.5">
              {zs.map((s, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className="w-6 text-xs text-muted-foreground">Z{i + 1}</span>
                  <div className="h-3 flex-1 rounded bg-muted"><div className="h-3 rounded" style={{ width: `${(s / zTotal) * 100}%`, background: `var(--seq-${i < 2 ? 1 : i < 3 ? 2 : 3})` }} /></div>
                  <span className="w-20 text-right text-xs tabular-nums text-muted-foreground">{Math.round((s / zTotal) * 100)}% · {fmtDuration(s)}</span>
                </li>
              ))}
            </ul>
            {easyVerdict && <div className="mt-3"><EasyBadge score={score} /></div>}
          </Card>
        )}
      </div>

      {data.laps.length > 0 && (
        <Card className="overflow-x-auto">
          <CardTitle>{t("activity.laps")} {a.thresholdFlag && data.estimate?.paceSecPerKm && <span className="font-normal text-muted-foreground">· {t("activity.inRange", { from: fmt.pace(data.estimate.paceSecPerKm - 15), to: fmt.pace(data.estimate.paceSecPerKm + 20) })}</span>}</CardTitle>
          {/* Units live in the header, so every cell is a bare number that never wraps; numbers right-aligned in fixed
              columns. On a phone the table keeps the five columns that matter and drops cadence, elevation and the badge
              column: an interval lap is marked by a dot in front of its number instead. */}
          <table className="w-full text-sm tabular-nums">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr className="[&>th]:py-1.5 [&>th]:pl-3 [&>th]:text-right [&>th]:font-medium [&>th]:whitespace-nowrap">
                <th className="!pl-0 !text-left">#</th>
                <th>{t("stat.distance")} <span className="font-normal">({fmt.unit})</span></th>
                <th>{t("stat.time")}</th>
                <th>{t("stat.pace")} <span className="font-normal">(/{fmt.unit})</span></th>
                <th>{t("stat.hr")}</th>
                {lapCad && <th className="hidden sm:table-cell">{t("stat.cadence")}</th>}
                {lapElev && <th className="hidden sm:table-cell">{t("stat.elevation")} <span className="font-normal">({fmt.units === "imperial" ? "ft" : "m"})</span></th>}
                {hasIntervals && <th className="hidden sm:table-cell"><span className="sr-only">{t("activity.interval")}</span></th>}
              </tr>
            </thead>
            <tbody>
              {data.laps.map((l) => {
                const tone = l.range === "in" ? "bg-success" : l.range ? "bg-warning" : "bg-primary";
                return (
                  <tr key={l.index} className={cn("border-b border-border/50 last:border-0 [&>td]:py-2 [&>td]:pl-3 [&>td]:text-right [&>td]:whitespace-nowrap", l.isInterval ? "font-medium" : "text-muted-foreground")}>
                    <td className="!pl-0 !text-left">
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden className={cn("size-1.5 rounded-full sm:hidden", l.isInterval ? tone : "bg-transparent")} />
                        {l.index + 1}
                      </span>
                    </td>
                    <td>{fmtNum(toUserDist(l.distanceM / 1000, fmt.units), 2, 2, locale)}</td>
                    <td>{fmtDuration(l.durationS)}</td>
                    <td>{fmt.pace(l.pace).replace(/\/.*$/, "")}{l.isInterval && l.pace != null && l.gapPace != null && Math.abs(l.gapPace - l.pace) >= 2 && <div className="text-xs font-normal text-muted-foreground">{t("pva.gap", { pace: fmt.pace(l.gapPace) })}</div>}</td>
                    <td>{l.avgHr ? Math.round(l.avgHr) : "–"}</td>
                    {lapCad && <td className="hidden sm:table-cell">{l.cadence ?? "–"}</td>}
                    {lapElev && <td className="hidden sm:table-cell">{l.elevGain != null || l.elevLoss != null ? `+${Math.round(toElev(l.elevGain ?? 0))} / −${Math.round(toElev(l.elevLoss ?? 0))}` : "–"}</td>}
                    {hasIntervals && <td className="hidden sm:table-cell">{l.isInterval && <Badge tone={l.range === "in" ? "success" : l.range ? "warning" : "neutral"}>{l.range === "in" ? `${t("activity.interval")} · ${t("activity.rangeIn")}` : l.range ? `${t("activity.interval")} · ${t(`activity.range.${l.range}`)}` : t("activity.interval")}</Badge>}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {hasIntervals && <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground sm:hidden"><span aria-hidden className="size-1.5 rounded-full bg-success" />{t("activity.lapDotLegend")}</p>}
        </Card>
      )}

      {log}

      {data.durability && (
        <Card>
          <CardTitle>{t("durability.title")}</CardTitle>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label={t("durability.drift")} value={`${data.durability.driftPct > 0 ? "+" : ""}${data.durability.driftPct}%`}
              sub={t("durability.driftSub")} tone={data.durability.driftPct >= DRIFT.stable ? "warning" : undefined} />
            {data.durability.thirds.map((third, i) => (
              <Stat key={i} label={[t("durability.first"), t("durability.middle"), t("durability.last")][i]} value={fmt.pace(third.pace)} sub={`${third.hr} bpm`} />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {t("durability.activityHint")}
          </p>
        </Card>
      )}

      {a.isRun && (
        <Card>
          <CardTitle>{t("pain.title")}</CardTitle>
          {data.pain.length ? (
            <ul className="mb-3 space-y-1">
              {data.pain.map((p) => (
                <li key={p.id} className="flex items-center justify-between text-sm">
                  <span><PainChips pain={[p]} /> {p.note && <span className="text-muted-foreground">{p.note}</span>}</span>
                  <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => delPain.run(p.id)}>{t("common.remove")}</Button>
                </li>
              ))}
            </ul>
          ) : <p className="mb-3 text-sm text-muted-foreground">{t("pain.none")}</p>}
          <PainForm activityId={a.id} date={a.date} onSaved={reload} />
        </Card>
      )}
    </>
  );
}

/** The page's title block; the title is what a tapped row's title morphs into. */
function ActivityHeader({ name, sub, morph, children }: { name: string; sub: string; morph: boolean; children?: ReactNode }) {
  return (
    <div>
      <div className="-ml-2.5 flex items-center gap-1">
        <BackArrow to="/activities" label={t("nav.activities")} />
        <h1 className="w-fit min-w-0 break-words text-2xl font-semibold" style={morphStyle(morph)}>{name}</h1>
      </div>
      <p className="text-sm text-muted-foreground">{sub}</p>
      {children}
    </div>
  );
}

const SCALE = Array.from({ length: 11 }, (_, i) => i);

function ScaleSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">–</option>
      {SCALE.map((n) => <option key={n} value={n}>{n}</option>)}
    </Select>
  );
}

function LogForm({ activityId, log, metrics, onSaved }: {
  activityId: string; log: ActivityLog; metrics: { srpe: number | null; gPerH: number | null; gi: number | null }; onSaved: () => void;
}) {
  const str = (v: number | null) => (v == null ? "" : String(v));
  const [f, setF] = useState({
    note: log.note ?? "", rpe: str(log.rpe), carbsG: str(log.carbsG),
    nausea: str(log.nausea), bloating: str(log.bloating), cramps: str(log.cramps), feel: str(log.feel),
  });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = useAction(
    () => api(`/activities/${encodeURIComponent(activityId)}/log`, { method: "PUT", body: { ...f, carbsG: f.carbsG === "" ? null : Number(f.carbsG) } }),
    onSaved,
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={t("log.effort")} hint={metrics.srpe != null ? t("log.effortLoad", { load: metrics.srpe }) : t("log.effortHint")}>
          <ScaleSelect value={f.rpe} onChange={set("rpe")} />
        </Field>
        <Field label={t("log.carbs")} hint={metrics.gPerH != null ? `${metrics.gPerH} g/h` : t("log.carbsHint")}>
          <Input type="number" min={0} max={1500} value={f.carbsG} onChange={(e) => set("carbsG")(e.target.value)} />
        </Field>
        <Field label={t("log.feel")} hint={t("log.feelHint")}><ScaleSelect value={f.feel} onChange={set("feel")} /></Field>
        <div />
        <Field label={t("log.nausea")}><ScaleSelect value={f.nausea} onChange={set("nausea")} /></Field>
        <Field label={t("log.bloating")}><ScaleSelect value={f.bloating} onChange={set("bloating")} /></Field>
        <Field label={t("log.cramps")}><ScaleSelect value={f.cramps} onChange={set("cramps")} /></Field>
        {/* "–" means not rated; the gut-training advice needs a rating, and 0 is "no trouble at all". */}
        <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:col-span-4">
          <Button variant="outline" className="h-8" onClick={() => setF((x) => ({ ...x, nausea: "0", bloating: "0", cramps: "0" }))}>{t("log.noGi")}</Button>
          <span>{t("log.giHint")}</span>
        </div>
      </div>
      <Field label={t("session.notes")}><Textarea rows={3} maxLength={1000} value={f.note} onChange={(e) => set("note")(e.target.value)} placeholder={t("common.optional").toLowerCase()} /></Field>
      <div className="flex items-center gap-3">
        <BusyButton variant="outline" busy={save.busy} onClick={() => save.run()}>{t("log.save")}</BusyButton>
        <span className="text-xs text-muted-foreground">{t("log.emptyRemoves")}</span>
      </div>
      <ErrorText>{save.error}</ErrorText>
    </div>
  );
}

function PainForm({ activityId, date, onSaved }: { activityId: string; date: string; onSaved: () => void }) {
  const [v, setV] = useState<PainValue>({ hurts: null, area: null, level: null });
  const [note, setNote] = useState("");
  const ready = v.hurts === true && !!v.area && !!v.level;
  const save = useAction(() => api("/pain", { body: { activityId, date, area: v.area, level: v.level, note: note || null } }), () => { setNote(""); setV({ hurts: null, area: null, level: null }); onSaved(); });
  return (
    <div className="space-y-2">
      <PainPicker title={t("pain.question")} hint={t("pain.noneHint")} showAreas value={v} onChange={setV} />
      {v.hurts && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label={t("target.note")}><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("common.optional").toLowerCase()} /></Field>
          <BusyButton variant="outline" busy={save.busy} disabled={!ready} onClick={() => save.run()}>{t("pain.log")}</BusyButton>
        </div>
      )}
      <ErrorText>{save.error}</ErrorText>
    </div>
  );
}

/** The sets logged in Fartlek for a Garmin gym activity (the same session, shared/gymlink.ts). */
function GymSessionCard({ session }: { session: NonNullable<ActivityDetail["gymSession"]> }) {
  return (
    <Card className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <CardTitle>{session.template ? t(`gym.template.${session.template}`) : session.name ?? t("gym.free")}</CardTitle>
        <Link to={`/gym/history?open=${session.id}`} className="text-sm text-primary hover:underline">{t("gym.history")} →</Link>
      </div>
      <ul className="space-y-1 text-sm">
        {session.entries.map((e, i) => (
          <li key={i} className="flex justify-between gap-3"><span>{exName(e.exercise)}</span><span className="text-right text-muted-foreground tabular-nums">{setsText(e.sets)}</span></li>
        ))}
      </ul>
    </Card>
  );
}

/** What the run took out of the reserve above critical speed or power (docs/decisions/fartlek-reserve-and-hr-curve.md). */
function ReserveLine({ reserve: r }: { reserve: NonNullable<ActivityDetail["reserve"]> }) {
  const fmt = useFmt();
  const critical = r.kind === "power" ? `${Math.round(r.critical)} W` : fmt.pace(1000 / r.critical);
  const full = r.kind === "power" ? `W′ ${(r.full / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} kJ` : `D′ ${Math.round(r.full)} m`;
  return (
    <p className="mb-3 text-sm">
      {r.overdrawn ? t(`reserve.over.${r.kind}`, { critical }) : t("reserve.low", { pct: r.low.pct, at: fmtDuration(r.low.t) })}
      <InfoTip label={t("reserve.label")} className="ml-1 align-middle">{t(`reserve.info.${r.kind}`, { critical, full })}</InfoTip>
    </p>
  );
}
