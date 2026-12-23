import { useEffect, useRef, useState } from "react";
import { Badge, BusyButton, Button, Dialog, ErrorText, Field, FieldGroup, Input, Select, cn, useTour } from "./ui";
import { useAuth } from "./auth";
import { onboardingTour } from "./guide";
import { autoPlan } from "./autoplan";
import { RacePicker } from "./racepicker";
import { api, useAction } from "./http";
import { useFmt, useSettings } from "./prefs";
import { lang, t, tn, WEEKDAY_LONG } from "./i18n";
import { GymMinPicker, WeekDaysEditor, weekDaysValid, weekOrder, type WeekDays } from "./weekdays";
import { PROFILES } from "@/shared/profile";
import { addDays, todayIn } from "@/shared/dates";
import { LEVELS, type Approach, type Level, type Settings } from "@/shared/types";

type Watch = "yes" | "no";
type Source = "intervals" | "garmin";
interface FoundThreshold { paceSecPerKm: number; hr: number | null }
interface Connected { source: Source; name: string | null; threshold?: FoundThreshold | null }
/**
 * A welcome page first, then one question per page. "Har du en klocka?" comes first: with one, the next page connects it,
 * and the level question is left out once it is connected (the plan starts from the runs that come in). Without one, or
 * when connecting is left for later, the level question takes its place (docs/decisions/fartlek-onboarding.md).
 */
type Kind = "welcome" | "watch" | "connect" | "level" | "approach" | "race" | "week" | "long" | "gym" | "done";
const DISTANCES = [5, 10, 21.0975, 42.195];

/** The level's week; bike and swim days are no answer to anything asked here, so they stay. */
const daysOf = (level: Level, s: Settings): WeekDays => ({
  runDays: PROFILES[level].runDays, longRunDay: PROFILES[level].longRunDay, gymDays: PROFILES[level].gymDays, crossDays: s.crossDays.filter((c) => c.sport), gymMin: s.gymMin, doubles: s.doubles, qualityDay: null,
});

/** A row of choices, one picked: big tap targets with a line of explanation each. */
function Choice<T extends string>({ value, options, onChange, label }: { value: T | null; options: { value: T; title: string; text: string; badge?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("relative rounded-lg border p-3 text-left focus-visible:outline-2 focus-visible:outline-ring",
            value === o.value ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent")}>
          <span className={cn("block font-semibold", o.badge && "pr-28")}>{o.title}</span>
          {o.badge && <Badge tone="success" className="absolute top-2.5 right-2.5">{o.badge}</Badge>}
          <span className="block text-sm text-muted-foreground">{o.text}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The start wizard (docs/decisions/fartlek-light-mode.md, docs/decisions/fartlek-onboarding.md): a watch first, then one
 * question per step (level, approach, race, the week) with a default on each, so "Nästa" all the way works. A whole page on
 * phones, so it doesn't read as a sheet to swipe away. New accounts get it once and can't click it away; anyone can start it
 * again from Settings (`onClose`).
 */
export function StartWizard({ onDone, onClose }: { onDone: () => void; onClose?: () => void }) {
  const { settings, setSettings } = useSettings();
  const { demoMode } = useAuth();
  const tour = useTour();
  const fmt = useFmt();
  const [kind, setKind] = useState<Kind>("welcome");
  const [watch, setWatch] = useState<Watch | null>(null);
  const [source, setSource] = useState<Source>("intervals");
  const [connected, setConnected] = useState<Connected | null>(null);
  // The threshold found on intervals.icu is used unless the runner says no, so the sessions have a pace from the first day.
  const [useFound, setUseFound] = useState(true);
  const [level, setLevel] = useState<Level>(settings.level ?? "medium");
  const [approach, setApproach] = useState<Approach>(settings.approach);
  const [noRace, setNoRace] = useState(false);
  const [raceName, setRaceName] = useState("");
  const [distance, setDistance] = useState(21.0975);
  const [raceDate, setRaceDate] = useState("");
  const [days, setDays] = useState<WeekDays>(settings.level ? settings : daysOf(level, settings));
  // A new runner's days are filled in from the runs that came in, until they change them or have gone past the page.
  const [fromRuns, setFromRuns] = useState(false);
  const ownDays = useRef(!!settings.level);
  const kindNow = useRef<Kind>("welcome");
  const editDays = (v: WeekDays) => { ownDays.current = true; setDays(v); };
  // The gym page only asks when no gym day was picked on the week page; it starts with a day suggested.
  const [gymAsked, setGymAsked] = useState(false);
  // The first sync, started when the watch is connected: the plan waits for it so it starts from the runs, not the profile.
  const firstSync = useRef<Promise<unknown> | null>(null);
  const today = todayIn(settings.timezone);

  // The pages this runner sees, in order; the progress bar and Tillbaka follow it.
  const path: Kind[] = ["welcome", "watch", ...(watch === "yes" ? ["connect" as const] : []), ...(watch === "yes" && connected ? [] : ["level" as const]),
    "approach", "race", "week", "long", ...(gymAsked ? ["gym" as const] : []), "done"];
  const at = path.indexOf(kind);
  const questions = path.slice(1, -1);

  const pickLevel = (l: Level) => { setLevel(l); setDays(daysOf(l, settings)); };
  const go = (k: Kind) => setKind(k);
  const fillDays = async () => {
    const { habits } = await api<{ habits: { runDays: number[]; longRunDay: number } | null }>("/settings/habits");
    if (!habits || ownDays.current || ["long", "gym", "done"].includes(kindNow.current)) return;
    setDays((d) => ({ ...d, ...habits, gymDays: d.gymDays.filter((x) => !habits.runDays.includes(x)), crossDays: d.crossDays.filter((x) => !habits.runDays.includes(x.day)) }));
    setFromRuns(true);
  };
  useEffect(() => {
    kindNow.current = kind;
    // The list of runs is in long before the sync is done with their files.
    if (kind === "week" && connected) void fillDays().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  const next = () => {
    if (kind === "long") {
      const ask = days.gymDays.length === 0;
      setGymAsked(ask);
      if (ask) { const d = suggestGymDay(days); if (d != null) setDays({ ...days, gymDays: [d] }); }
      go(ask ? "gym" : "done");
      return;
    }
    if (kind === "watch") return go(watch === "yes" ? "connect" : "level");
    go(path[at + 1]);
  };
  const back = () => go(path[at - 1]);
  const toggleGym = (d: number) => setDays({ ...days, gymDays: days.gymDays.includes(d) ? days.gymDays.filter((x) => x !== d) : [...days.gymDays, d].sort() });
  const canNext = kind === "watch" ? watch != null
    : kind === "connect" ? !!connected
    : kind === "race" ? noRace || raceDate > today
    : kind === "week" ? days.runDays.length > 0 && weekDaysValid(days) : true;

  const onConnected = (c: Connected) => {
    setConnected(c);
    // `auto=1`: the sync runs quietly, it doesn't open a run behind the wizard.
    firstSync.current = api("/sync?auto=1", { method: "POST" }).catch(() => null);
    void firstSync.current.then(fillDays).catch(() => {});
  };

  const finish = useAction(async (showMe: boolean) => {
    const saved = await api<Settings>("/settings", { method: "PUT", body: { ...settings, ...days, level, approach } });
    // Before the plan is made, so its sessions get their pace. A refusal must not stop the wizard: it can be set later.
    if (connected?.threshold && useFound) await api("/thresholds", { body: { effectiveDate: today, ...connected.threshold } }).catch(() => null);
    if (!noRace && raceDate) {
      await api("/races", { body: { name: raceName.trim() || t("wizard.raceName", { dist: distLabel(distance) }), date: raceDate, distanceKm: distance, priority: "A" } });
    }
    // With a watch connected the first block waits (a while at most) for the first sync, so it starts from the runs that came in.
    if (firstSync.current) await Promise.race([firstSync.current, new Promise((r) => setTimeout(r, 20_000))]);
    // The first block straight away, so the wizard ends in a plan (docs/decisions/fartlek-onboarding.md). A failure here
    // leaves the runner where they were before: "Skapa block" opens instead.
    const planned = await autoPlan(approach !== "normal").catch(() => false);
    // Stored before the page changes (a fire-and-forget request could be cut off by the load below).
    await api("/tours/onboarding", { method: "PUT" });
    onDone();
    const connectLater = watch === "yes" && !connected;
    if (showMe) {
      // The tour runs in this page, so it gets the new settings here instead of from a reload.
      setSettings(saved);
      tour.start(onboardingTour({ needsGarmin: connectLater, welcome: false }));
      return;
    }
    // A full load, so every page reads the new settings; a watch left for later opens Settings on the connections.
    location.assign(connectLater ? "/settings/connections" : planned ? "/" : "/plan?create=1");
  });

  const footer = kind === "done" ? (
    <div className="flex flex-wrap items-center gap-2">
      <BusyButton busy={finish.busy} busyLabel={`${t("wizard.planning")}…`} onClick={() => finish.run(true)}>{t("wizard.showMe")}</BusyButton>
      <Button variant="outline" disabled={finish.busy} onClick={() => finish.run(false)}>{t("wizard.findMyself")}</Button>
      <Button variant="ghost" disabled={finish.busy} onClick={back}>{t("wizard.back")}</Button>
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2">
      {/* Before a watch is connected, the page's own "Koppla och godkänn" is the one thing to press; "Senare" goes on without. */}
      {kind === "connect" && !connected
        ? <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => go("level")}>{t("wizard.connect.later")}</Button>
        : <Button className="flex-1 sm:flex-none" disabled={!canNext} onClick={next}>{t(kind === "welcome" ? "wizard.start" : "wizard.next")}</Button>}
      {at > 0 && <Button variant="ghost" onClick={back}>{t("wizard.back")}</Button>}
    </div>
  );

  return (
    <Dialog open fullScreen dismissable={!!onClose} onClose={onClose ?? (() => {})} title={t(`wizard.${kind}.title`)} footer={footer}
      top={kind !== "welcome" && (
        <div className="mb-5 flex gap-1" aria-label={t("wizard.stepOf", { n: Math.min(at, questions.length), of: questions.length })}>
          {questions.map((s, i) => <span key={s} className={cn("h-1.5 flex-1 rounded-full", i < at ? "bg-primary" : "bg-muted")} />)}
        </div>
      )}>
      <div className="space-y-4">
        {kind === "welcome" && <p className="text-base">{t("wizard.welcome")}</p>}

        {kind === "watch" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.watch.text")}</p>
            <Choice label={t("wizard.watch.title")} value={watch} onChange={setWatch}
              options={(["yes", "no"] as const).map((w) => ({ value: w, title: t(`wizard.watch.${w}`), text: t(`wizard.watch.${w}Text`) }))} />
          </>
        )}

        {kind === "connect" && (
          connected ? (
            <>
            <div className="rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
              <p className="font-semibold">{t(connected.source === "intervals" ? "wizard.connect.doneIntervals" : "wizard.connect.doneGarmin", { name: connected.name ? ` · ${connected.name}` : "" })}</p>
              <p className="text-muted-foreground">{t("wizard.connect.syncing")}</p>
            </div>
            {connected.threshold && (
              <label className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-sm">
                <input type="checkbox" className="mt-1" checked={useFound} onChange={(e) => setUseFound(e.target.checked)} />
                <span>
                  <span className="block font-semibold">{t("wizard.connect.threshold", { pace: fmt.pace(connected.threshold.paceSecPerKm) })}{connected.threshold.hr && ` ${t("threshold.atHr", { hr: connected.threshold.hr })}`}</span>
                  <span className="block text-muted-foreground">{t("wizard.connect.thresholdText")}</span>
                </span>
              </label>
            )}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{t("wizard.connect.text")}</p>
              <Choice label={t("wizard.connect.title")} value={source} onChange={setSource}
                options={[
                  { value: "intervals" as const, title: "intervals.icu", text: t("wizard.connect.intervalsText"), badge: t("wizard.connect.recommended") },
                  { value: "garmin" as const, title: "Garmin", text: t("wizard.connect.garminText") },
                ]} />
              {demoMode
                ? <p className="text-sm text-muted-foreground">{t("wizard.connect.demo")}</p>
                : source === "intervals" ? <IntervalsConnect onConnected={onConnected} /> : <GarminConnect today={today} onConnected={onConnected} />}
            </>
          )
        )}

        {kind === "level" && (
          <Choice label={t("wizard.level.title")} value={level} onChange={pickLevel}
            options={LEVELS.map((l) => ({ value: l, title: t(`wizard.level.${l}`), text: t(`wizard.level.${l}Text`, { km: PROFILES[l].startKm, long: PROFILES[l].longKm }) }))} />
        )}

        {kind === "approach" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.approach.text")}</p>
            <Choice label={t("wizard.approach.title")} value={approach} onChange={setApproach}
              options={(["veryCareful", "careful", "normal"] as const).map((a) => ({ value: a, title: t(`wizard.approach.${a}`), text: t(`wizard.approach.${a}Text`) }))} />
          </>
        )}

        {kind === "race" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.race.text")}</p>
            {!noRace && (
              <>
                <RacePicker today={today} onPick={(r) => { setRaceName(r.name); setDistance(r.distanceKm); setRaceDate(r.date ?? ""); }} />
                <FieldGroup label={t("wizard.distance")}>
                  <div role="radiogroup" aria-label={t("wizard.distance")} className="flex flex-wrap gap-1.5">
                    {(DISTANCES.includes(distance) ? DISTANCES : [...DISTANCES, distance].sort((a, b) => a - b)).map((d) => (
                      <button key={d} type="button" role="radio" aria-checked={distance === d} onClick={() => setDistance(d)}
                        className={cn("min-h-9 rounded-full border px-3 text-sm font-medium", distance === d ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent")}>
                        {distLabel(d)}
                      </button>
                    ))}
                  </div>
                </FieldGroup>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("wizard.date")}><Input type="date" min={addDays(today, 1)} value={raceDate} onChange={(e) => setRaceDate(e.target.value)} /></Field>
                  <Field label={t("wizard.raceNameLabel")} hint={t("common.optional")}><Input value={raceName} maxLength={80} onChange={(e) => setRaceName(e.target.value)} /></Field>
                </div>
              </>
            )}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={noRace} onChange={(e) => setNoRace(e.target.checked)} /> {t("wizard.noRace")}</label>
          </>
        )}

        {kind === "week" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.week.text")}</p>
            {fromRuns && <p className="text-sm" role="status">{t("wizard.week.fromRuns")}</p>}
            <WeekDaysEditor value={days} onChange={editDays} weekStart={settings.weekStart} part="days" />
          </>
        )}

        {kind === "long" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.long.text")}</p>
            <WeekDaysEditor value={days} onChange={setDays} weekStart={settings.weekStart} part="long" quality={false} />
          </>
        )}

        {kind === "gym" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.gym.text")}</p>
            <FieldGroup label={t("wizard.gym.days")}>
              <div className="flex flex-wrap gap-1.5">
                {weekOrder(settings.weekStart).filter((d) => !days.runDays.includes(d)).map((d) => (
                  <button key={d} type="button" aria-pressed={days.gymDays.includes(d)} onClick={() => toggleGym(d)}
                    className={cn("min-h-9 rounded-full border px-3 text-sm font-medium", days.gymDays.includes(d) ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent")}>
                    {WEEKDAY_LONG[d]}
                  </button>
                ))}
              </div>
            </FieldGroup>
            <button type="button" aria-pressed={days.gymDays.length === 0} onClick={() => setDays({ ...days, gymDays: [] })}
              className={cn("min-h-9 rounded-full border px-3 text-sm font-medium", days.gymDays.length === 0 ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent")}>
              {t("wizard.gym.no")}
            </button>
            {days.gymDays.length > 0 && <GymMinPicker value={days.gymMin} onChange={(gymMin) => setDays({ ...days, gymMin })} />}
          </>
        )}

        {kind === "done" && <p className="text-sm text-muted-foreground">{t("wizard.done.text")}</p>}

        <ErrorText>{finish.error}</ErrorText>
      </div>
    </Dialog>
  );
}

/** What Fartlek reads and sends when a source is connected, said before the key is pasted (consent, docs/decisions/fartlek-onboarding.md). */
function DataNote({ source }: { source: Source }) {
  return (
    <div className="space-y-1 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
      <p className="font-semibold text-foreground">{t("wizard.connect.dataTitle")}</p>
      <p>{t(source === "intervals" ? "wizard.connect.dataIntervals" : "wizard.connect.dataGarmin")}</p>
      <p>{t("wizard.connect.dataKey")}</p>
      {/* The whole privacy text from Settings, here: during the wizard Settings can't be opened. */}
      <details>
        <summary className="cursor-pointer underline underline-offset-2">{t("privacy.link")}</summary>
        <div className="space-y-1.5 pt-1.5">
          <p>{t("privacy.what")}</p><p>{t("privacy.why")}</p><p>{t("privacy.where")}</p><p>{t("privacy.rights")}</p>
        </div>
      </details>
    </div>
  );
}

/** intervals.icu as the source: the key is checked and stored, then the pull is turned on. */
function IntervalsConnect({ onConnected }: { onConnected: (c: Connected) => void }) {
  const [key, setKey] = useState("");
  const connect = useAction(async () => {
    const r = await api<{ athleteName?: string | null }>("/intervals", { method: "PUT", body: { apiKey: key, lang } });
    await api("/intervals/pull", { method: "PUT", body: { pull: true } });
    const found = await api<{ threshold: FoundThreshold | null }>("/intervals/threshold").catch(() => null);
    onConnected({ source: "intervals", name: r.athleteName ?? null, threshold: found?.threshold ?? null });
  });
  return (
    <div className="space-y-3">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>{t("wizard.connect.intervalsStep1")} <a className="underline" href="https://intervals.icu" target="_blank" rel="noreferrer">intervals.icu</a></li>
        <li>{t("wizard.connect.intervalsStep2")}</li>
      </ol>
      <DataNote source="intervals" />
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void connect.run(); }}>
        <Field label={t("intervals.apiKey")}><Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></Field>
        <BusyButton type="submit" className="w-full sm:w-auto" busy={connect.busy} busyLabel={`${t("intervals.checking")}…`} disabled={!key.trim()}>{t("wizard.connect.agree")}</BusyButton>
        <ErrorText>{connect.error}</ErrorText>
      </form>
    </div>
  );
}

/** Garmin with a personal API key, as under Settings. */
function GarminConnect({ today, onConnected }: { today: string; onConnected: (c: Connected) => void }) {
  const [key, setKey] = useState("");
  const [expiry, setExpiry] = useState("90");
  const connect = useAction(async () => {
    await api("/garmin", { method: "PUT", body: { apiKey: key, keyExpiresOn: expiry === "unknown" ? null : addDays(today, Number(expiry)) } });
    onConnected({ source: "garmin", name: null });
  });
  return (
    <div className="space-y-3">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>{t("garmin.step1a")} <a className="underline" href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">Garmin Connect → Personal API key</a> {t("garmin.step1b")}</li>
        <li>{t("garmin.step2")}</li>
      </ol>
      <DataNote source="garmin" />
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void connect.run(); }}>
        <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
          <Field label={t("garmin.apiKey")}><Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></Field>
          <Field label={t("garmin.expiresAfter")}>
            <Select value={expiry} onChange={(e) => setExpiry(e.target.value)}>
              <option value="30">{tn("garmin.days", 30)}</option><option value="90">{tn("garmin.days", 90)}</option><option value="180">{tn("garmin.days", 180)}</option><option value="365">{t("trends.year")}</option><option value="unknown">{t("garmin.notSure")}</option>
            </Select>
          </Field>
        </div>
        <BusyButton type="submit" className="w-full sm:w-auto" busy={connect.busy} busyLabel={`${t("garmin.checking")}…`} disabled={!key.trim()}>{t("wizard.connect.agree")}</BusyButton>
        <ErrorText>{connect.error}</ErrorText>
      </form>
    </div>
  );
}

function distLabel(km: number): string {
  if (km === 21.0975) return t("wizard.half");
  if (km === 42.195) return t("wizard.marathon");
  return `${km} km`;
}

/** A gym day to suggest: not a run day and not the day before the long run, Wednesday first. Days: 0 = Sunday. */
export function suggestGymDay(v: WeekDays): number | null {
  return [3, 1, 5, 2, 4, 6, 0].find((d) => !v.runDays.includes(d) && (d + 1) % 7 !== v.longRunDay) ?? null;
}
