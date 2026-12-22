import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { Badge, BusyButton, Card, CardTitle, Dialog, ErrorText, Input, SegmentedControl, buttonClass, cn } from "../ui";
import { PageTitle } from "../pagetitle";
import { useSave } from "../usesave";
import { SportIcon, sportName } from "../sport";
import { DayChip, dayShort, WeekDaysEditor, weekOrder, type WeekDays } from "../weekdays";
import { pickWeek } from "../weekgrid";
import { fmtSince, SportThresholdDialog, thresholdLine, type SportInfo } from "../sportthreshold";
import { bare100, OwnZonesDialog, paceColumn, risingColumn, textButton, ZonesCard, zonesFoot } from "../sportzones";
import { CriticalSpeedCard, HeartRateCard, ThresholdCard } from "../runcards";
import { PaceZonesCard, PowerSection } from "../powersettings";
import { t, tm, WEEKDAY_LONG, type MsgKey } from "../i18n";
import { todayIn } from "@/shared/dates";
import { fmtDuration, fmtPace100, fmtWatts } from "@/shared/format";
import { withSportDays } from "@/shared/sportsettings";
import { paceZonesIn } from "@/shared/pacezones";
import { thresholdOn } from "@/shared/threshold";
import { zonesFromLthr } from "@/shared/zones";
import { TRI_SPORTS, type Discipline, type Settings, type Threshold, type TriSport, type ZoneBounds } from "@/shared/types";

/*
 * One settings page per sport (docs/decisions/fartlek-triathlon.md): threshold, zones and days, for running too once more sports are
 * on. Without them a runner keeps "Puls och tempo", and all there is of this is the page behind "Fler sporter".
 */

export const sportPath = (s: Discipline) => `/settings/${s === "run" ? "running" : s}`;
const back = () => ({ to: "/settings", label: t("settings.title") });

/** Days as a list in running text: `tis, tor, lör`. */
const dayList = (days: number[], order: number[]) => order.filter((d) => days.includes(d)).map((d) => dayShort(d).toLowerCase()).join(", ");
const join = (...parts: (string | number | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** The menu's line under each sport: its threshold and its days. Blank until the numbers are in, so the row keeps its height. */
export function useSportSummaries(settings: Settings): Record<Discipline, string> {
  const fmt = useFmt(), order = weekOrder(settings.weekStart), on = (s: TriSport) => settings.sports.includes(s);
  const run = useApi<Threshold[]>(settings.sports.length ? "/thresholds" : null).data;
  const bike = useApi<SportInfo>(on("bike") ? "/sports/bike" : null).data, swim = useApi<SportInfo>(on("swim") ? "/sports/swim" : null).data;
  const now = run && thresholdOn(run, todayIn(settings.timezone));
  const line = (s: TriSport, info: SportInfo | null) =>
    info ? join(info.threshold?.ftp || info.threshold?.css ? thresholdLine(info.threshold) : t("tri.settings.onHr"), dayList(settings.crossDays.filter((c) => c.sport === s).map((c) => c.day), order)) : "\u00a0";
  return {
    run: run ? join(now?.paceSecPerKm && fmt.pace(now.paceSecPerKm), now?.hr && `${now.hr}\u00a0bpm`, dayList(settings.runDays, order)) || "\u00a0" : "\u00a0",
    bike: line("bike", bike), swim: line("swim", swim),
  };
}

/** The title with the way back, and on a wide screen the other sports beside it. */
function SportHeader({ sport }: { sport: Discipline }) {
  const { settings } = useSettings();
  const go = useNavigate();
  return (
    <PageTitle back={back()} title={sportName(sport)}>
      {/* A switch between pages of the same kind: Back leads to the menu, not through every sport looked at. */}
      <SegmentedControl<Discipline> id="sport-switch" className="max-lg:hidden [&>button]:min-h-9" aria-label={t("tri.settings.switch")} value={sport} onChange={(s) => void go(sportPath(s), { replace: true })}
        options={(["run", ...settings.sports] as const).map((s) => ({ value: s, label: sportName(s) }))} />
    </PageTitle>
  );
}

/** One column on a phone in the order given; from `lg` two, `left` holding what is asked and `right` what follows from it. */
function Columns({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4.5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">{children}</div>;
}
const column = "contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4.5";

function Figure({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-2xl leading-7 font-bold tabular-nums">{value}</dd></div>;
}

/** The threshold in force with what it means. Without one: what is used in its place, and that leaving it so is fine. */
function ThresholdSummary({ sport, figures, title, text, onEdit, className, id }: { sport: Discipline; figures: { label: string; value: string }[]; title?: string; text: string; onEdit: () => void; className?: string; id?: string }) {
  const add = figures.length === 0;
  return (
    <Card id={id} className={cn("scroll-mt-4", className)} data-tour={sport === "run" ? "settings-threshold" : undefined}>
      <CardTitle action={<button type="button" aria-haspopup="dialog" aria-label={add ? undefined : t(`tri.settings.change.${sport}`)} className={textButton} onClick={onEdit}>{t(add ? "common.add" : "tri.settings.change")}</button>}>{t("tri.settings.threshold")}</CardTitle>
      {title && <p className={cn("font-medium", !add && "mb-1")}>{title}</p>}
      {!add && <dl className="flex flex-wrap gap-x-8 gap-y-2">{figures.map((x) => <Figure key={x.label} {...x} />)}</dl>}
      <p className={cn("text-[13px] leading-[18px] text-muted-foreground", add ? "mt-1" : "mt-2")}>{text}</p>
    </Card>
  );
}

/** Where a day has no minutes given. */
const DAY_MIN: Record<TriSport, number> = { bike: 60, swim: 45 };

/** The sport's own days with minutes. They may share a day with anything, and saving touches no other sport's. */
function SportDaysCard({ sport, className }: { sport: TriSport; className?: string }) {
  const { settings, save, busy, error, saved } = useSave();
  const stored = JSON.stringify(settings.crossDays.filter((c) => c.sport === sport).map((c) => [c.day, String(c.min)]));
  const [days, setDays] = useState<Map<number, string>>(() => new Map(JSON.parse(stored)));
  useEffect(() => setDays(new Map(JSON.parse(stored))), [stored]);
  const order = weekOrder(settings.weekStart), title = t(`tri.settings.days.${sport}`);
  const minutes = (v: string) => (v.trim() === "" ? DAY_MIN[sport] : Number(v));
  const bad = [...days.values()].some((v) => { const n = minutes(v); return !Number.isInteger(n) || n < 5 || n > 600; });
  const toggle = (d: number) => { const next = new Map(days); if (!next.delete(d)) next.set(d, ""); setDays(next); };
  return (
    <Card id="days" className={cn("space-y-3", className)}>
      <CardTitle>{title}</CardTitle>
      <div role="group" aria-label={title} className="grid max-w-[22rem] grid-cols-7 gap-1">
        {order.map((d) => <DayChip key={d} d={d} on={days.has(d)} onPick={() => toggle(d)} label={sportName(sport)} />)}
      </div>
      {days.size > 0 && (
        <div className="flex flex-wrap gap-x-3.5 gap-y-2">
          {order.filter((d) => days.has(d)).map((d) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <span>{dayShort(d)}</span>
              <Input inputMode="numeric" className="h-11 w-15" aria-label={t("tri.settings.days.min", { day: WEEKDAY_LONG[d].toLowerCase() })} placeholder={String(DAY_MIN[sport])} value={days.get(d)}
                onChange={(e) => setDays(new Map(days).set(d, e.target.value))} />
            </label>
          ))}
        </div>
      )}
      {bad && <p role="status" className="text-sm font-medium">{t("tri.settings.days.bad")}</p>}
      <p className="text-xs text-muted-foreground">{t(`tri.settings.days.hint.${sport}`)}</p>
      <div className="flex items-center gap-3">
        <BusyButton busy={busy} className="h-11" disabled={bad} onClick={() => void save({ crossDays: withSportDays(settings.crossDays, sport, order.filter((d) => days.has(d)).map((day) => ({ day, min: minutes(days.get(day)!) }))) })}>{t("common.save")}</BusyButton>
        {saved && <Badge tone="success">{t("common.saved")}</Badge>}
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** `/settings/bike` and `/settings/swim`. */
export function SportPage({ sport }: { sport: TriSport }) {
  const { settings, save, busy, error } = useSave();
  const { data: info, reload } = useApi<SportInfo>(`/sports/${sport}`);
  const [open, setOpen] = useState<"threshold" | "zones" | null>(null);
  const today = todayIn(settings.timezone);
  // Off from here leads to the page it is turned on from: SettingsSection sends an address of a sport that is off there.
  const off = (
    <div className="flex flex-wrap items-center gap-x-3 px-1">
      <button type="button" disabled={busy} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring" onClick={() => void save({ sports: settings.sports.filter((s) => s !== sport) })}>{t(`tri.settings.off.${sport}`)}</button>
      <span className="text-xs text-muted-foreground">{t("tri.settings.off.kept")}</span>
      <ErrorText>{error}</ErrorText>
    </div>
  );
  const th = info?.threshold ?? null, main = sport === "bike" ? th?.ftp : th?.css;
  const zones = info && (sport === "bike" ? info.zones.power : info.zones.pace), hr = info?.zones.hr ?? null;
  const from = (z: { auto: boolean }) => (z.auto ? "auto" as const : "own" as const);
  const columns = [
    ...(zones ? [sport === "bike" ? risingColumn(t("tri.settings.zones.watts"), zones.bounds) : paceColumn(t("tri.settings.zones.pace100"), zones.bounds, bare100)] : []),
    ...(hr ? [risingColumn(t("tri.settings.zones.hr"), hr.bounds)] : []),
  ];
  const text = [
    ...(main ? [
      t(`tri.settings.what.${sport}`),
      th!.test?.kind === "ftp20" ? t("tri.settings.test.bike", { date: fmtSince(th!.effectiveDate, today), watts: fmtWatts(th!.test.watts) })
        : th!.test?.kind === "css" ? t("tri.settings.test.swim", { date: fmtSince(th!.effectiveDate, today), t400: fmtDuration(th!.test.t400), t200: fmtDuration(th!.test.t200) })
          : t("tri.settings.since", { date: fmtSince(th!.effectiveDate, today) }),
    ] : [t(`tri.settings.${th?.hr ? "onlyHr" : "noThreshold"}.${sport}`)]),
    ...(info?.example ? [tm(info.example)] : []),
  ].join(" ");
  return (
    <div className="mx-auto max-w-3xl space-y-4.5 lg:max-w-none">
      <SportHeader sport={sport} />
      {info && (
        <Columns>
          <div className={column}>
            <ThresholdSummary id="thresholds" sport={sport} title={main ? undefined : t("tri.settings.noThreshold")} text={text} onEdit={() => setOpen("threshold")}
              figures={[...(th?.ftp ? [{ label: "FTP", value: fmtWatts(th.ftp) }] : []), ...(th?.css ? [{ label: "CSS", value: fmtPace100(th.css) }] : []), ...(th?.hr ? [{ label: t("tri.settings.thresholdHr"), value: `${th.hr}\u00a0bpm` }] : [])]} />
            {columns.length > 0 && <SportDaysCard sport={sport} className="max-lg:order-1" />}
          </div>
          <div className={column}>
            {columns.length > 0
              ? <ZonesCard columns={columns} onOwn={() => setOpen("zones")} foot={zonesFoot([...(zones ? [{ what: sport === "bike" ? "watts" as const : "pace" as const, from: from(zones) }] : []), ...(hr ? [{ what: "hr" as const, from: from(hr) }] : [])])} />
              : <SportDaysCard sport={sport} />}
            {(sport === "bike" || main) && <p className="rounded-inset bg-muted px-3 py-2.5 text-[13px] leading-[18px] text-muted-foreground max-lg:order-2">{t(`tri.settings.note.${sport}`)}</p>}
            <div className="max-lg:order-3">{off}</div>
          </div>
        </Columns>
      )}
      {info && open === "threshold" && <SportThresholdDialog info={info} onClose={() => setOpen(null)} onChanged={() => void reload()} />}
      {info && open === "zones" && <OwnZonesDialog sport={sport} threshold={th} zones={info.zones} onClose={() => setOpen(null)} onSaved={() => void reload()} />}
    </div>
  );
}

/** What a link from before the Running page points at (a card on "Puls och tempo" or "Effekt"), and what has to open to show it. */
const POWER_IDS = ["power", "critical-power", "power-zones", "load-basis", "power-per-kg"];
const RUN_WEEK = ["runDays", "longRunDay", "qualityDay"] as const;

/**
 * `/settings/running`, in place of "Puls och tempo" and "Effekt" once more sports are on. Their cards are all here: the threshold and the
 * zones in dialogs behind a summary like the other sports', critical speed and running power folded under the run week.
 */
export function RunningPage() {
  const { settings, save, busy, error, saved } = useSave();
  const fmt = useFmt();
  const { demoMode } = useAuth();
  const hash = useLocation().hash.slice(1);
  const today = todayIn(settings.timezone);
  const { data: list } = useApi<Threshold[]>("/thresholds");
  const watch = useApi<{ bounds: ZoneBounds } | null>("/settings/watch-zones").data ?? null;
  const power = useApi<{ runs: number }>(demoMode ? null : "/power/summary").data;
  const [open, setOpen] = useState<"threshold" | "zones" | null>(hash === "pace-zones" ? "zones" : null);
  const [zoneKind, setZoneKind] = useState<"pace" | "hr">("pace");
  const [folds, setFolds] = useState({ cs: hash === "critical-speed", power: POWER_IDS.includes(hash) });

  const [week, setWeek] = useState<WeekDays>(() => pickWeek(settings));
  const stored = JSON.stringify(pickWeek(settings));
  useEffect(() => setWeek(JSON.parse(stored) as WeekDays), [stored]);

  // A link's hash is scrolled to once what it names is there: running power waits for its runs.
  const ready = !!list && (!POWER_IDS.includes(hash) || !!power);
  useEffect(() => {
    if (!hash || !ready) return;
    const id = window.setTimeout(() => document.getElementById(hash)?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(id);
  }, [hash, ready]);

  const th = list && thresholdOn(list, today);
  const pace = paceZonesIn(settings.paceZones, th?.paceSecPerKm ?? null);
  const autoHr = th?.hr ? zonesFromLthr(th.hr) : null;
  const hr = settings.zones ? { bounds: settings.zones, from: settings.zones.join() === autoHr?.join() ? "auto" as const : "own" as const } : watch ? { bounds: watch.bounds, from: "watch" as const } : null;
  const columns = [
    ...(pace ? [paceColumn(t("tri.settings.zones.pace", { unit: fmt.unit }), pace.bounds, (s) => fmt.pace(s).split("/")[0])] : []),
    ...(hr ? [risingColumn(t("tri.settings.zones.hr"), hr.bounds)] : []),
  ];
  const foot = columns.length ? zonesFoot([...(pace ? [{ what: "tempo" as const, from: pace.auto ? "auto" as const : "own" as const }] : []), ...(hr ? [{ what: "hr" as const, from: hr.from }] : [])]) : "";
  return (
    <div className="mx-auto max-w-3xl space-y-4.5 lg:max-w-none">
      <SportHeader sport="run" />
      {list && (
        <Columns>
          <div className={column}>
            <ThresholdSummary id="thresholds" sport="run" onEdit={() => setOpen("threshold")} title={th?.paceSecPerKm || th?.hr ? undefined : t("tri.settings.noThreshold.runTitle")}
              figures={[...(th?.paceSecPerKm ? [{ label: t("tri.settings.thresholdPace"), value: fmt.pace(th.paceSecPerKm) }] : []), ...(th?.hr ? [{ label: t("tri.settings.thresholdHr"), value: `${th.hr}\u00a0bpm` }] : [])]}
              text={th?.paceSecPerKm ? `${t("tri.settings.what.run")} ${t("tri.settings.since", { date: fmtSince(th.effectiveDate, today) })}` : t("tri.settings.noThreshold.run")} />
            <Card id="run-week" className="space-y-3 max-lg:order-1">
              <CardTitle>{t("tri.settings.runWeek")}</CardTitle>
              <WeekDaysEditor value={week} onChange={setWeek} weekStart={settings.weekStart} part="run" />
              <div className="flex items-center gap-3">
                <BusyButton busy={busy} className="h-11" onClick={() => void save(Object.fromEntries(RUN_WEEK.map((k) => [k, week[k]])))}>{t("common.save")}</BusyButton>
                {saved && <Badge tone="success">{t("common.saved")}</Badge>}
              </div>
              <ErrorText>{error}</ErrorText>
            </Card>
          </div>
          <div className={column}>
            <ZonesCard columns={columns} foot={foot} onOwn={() => setOpen("zones")} />
            <Card className="px-3 py-1 max-lg:order-2">
              <FoldRow title={t("tri.settings.cs")} sub={t("tri.settings.csSub")} open={folds.cs} controls="run-cs" onToggle={() => setFolds({ ...folds, cs: !folds.cs })} />
              {!!power?.runs && <FoldRow title={t("tri.settings.power")} sub={t("hub.powerSub", { n: power.runs })} open={folds.power} controls="run-power" onToggle={() => setFolds({ ...folds, power: !folds.power })} />}
            </Card>
            {folds.cs && <div id="run-cs" className="max-lg:order-3"><CriticalSpeedCard /></div>}
            {folds.power && !!power?.runs && <div id="run-power" className="max-lg:order-4"><div id="power" className="scroll-mt-4 space-y-4"><PowerSection /></div></div>}
          </div>
        </Columns>
      )}
      {open === "threshold" && <Dialog open onClose={() => setOpen(null)} title={t("tri.settings.dialog.run")}><ThresholdCard bare /></Dialog>}
      {open === "zones" && (
        <Dialog open onClose={() => setOpen(null)} title={t("tri.settings.own.title.run")}>
          <div className="space-y-4">
            <SegmentedControl value={zoneKind} onChange={setZoneKind} aria-label={t("tri.settings.zones")} className="flex [&>button]:min-h-9 [&>button]:flex-none" options={[{ value: "pace", label: t("tri.settings.zone3") }, { value: "hr", label: t("tri.settings.zones.hr") }]} />
            {zoneKind === "pace" ? <PaceZonesCard /> : <HeartRateCard />}
          </div>
        </Dialog>
      )}
    </div>
  );
}

function FoldRow({ title, sub, open, onToggle, controls }: { title: string; sub: string; open: boolean; onToggle: () => void; controls: string }) {
  return (
    <button type="button" aria-expanded={open} aria-controls={open ? controls : undefined} onClick={onToggle} className="flex min-h-[52px] w-full items-center gap-3 border-t border-border px-1 py-2 text-left first:border-t-0 hover:text-primary">
      <span className="min-w-0 flex-1"><span className="block">{title}</span><span className="block text-[13px] text-muted-foreground">{sub}</span></span>
      <svg viewBox="0 0 24 24" className="size-[18px] shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></svg>
    </button>
  );
}

/** `/settings/sports`, behind "Fler sporter": what bike and swim bring, one tap each to turn on, and what stays as it is. */
export function MoreSportsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4.5">
      <PageTitle back={back()} title={t("tri.settings.more")} />
      <p className="text-sm text-muted-foreground">{t("tri.settings.more.intro")}</p>
      <div className="grid gap-4.5 md:grid-cols-2">{TRI_SPORTS.map((s) => <SportOffer key={s} sport={s} />)}</div>
      <p className="rounded-inset bg-muted px-3 py-2.5 text-[13px] leading-[18px] text-muted-foreground">{t("tri.settings.more.run")}</p>
    </div>
  );
}

function SportOffer({ sport }: { sport: TriSport }) {
  const { settings, save, busy, error } = useSave();
  const on = settings.sports.includes(sport);
  // The button that was pressed is gone once the sport is on: the way to its page takes the focus.
  const link = useRef<HTMLAnchorElement>(null), pressed = useRef(false);
  useEffect(() => { if (on && pressed.current) link.current?.focus(); }, [on]);
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <SportIcon sport={sport} className="size-6" />
        <h2 className="flex-1 font-medium">{sportName(sport)}</h2>
        <span role="status">{on && <Badge tone="success">{t("tri.settings.more.isOn")}</Badge>}</span>
      </div>
      <ul className="flex-1 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
        {[1, 2, 3].map((n) => <li key={n}>{t(`tri.settings.more.${sport}.${n}` as MsgKey)}</li>)}
      </ul>
      {on ? <Link ref={link} to={sportPath(sport)} className={cn(buttonClass("outline"), "h-11 self-start")}>{t(`tri.settings.more.open.${sport}`)}</Link>
        : <BusyButton busy={busy} className="h-11 self-start" onClick={() => { pressed.current = true; void save({ sports: TRI_SPORTS.filter((s) => s === sport || settings.sports.includes(s)) }); }}>{t(`tri.settings.more.on.${sport}`)}</BusyButton>}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
