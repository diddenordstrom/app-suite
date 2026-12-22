import { useEffect, useId, useMemo, useState } from "react";
import { isRunRace } from "@/shared/sports";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { useApi } from "../http";
import { locale, t } from "../i18n";
import { useSettings } from "../prefs";
import { Card, CardTitle, Input } from "../ui";
import { clock } from "@/shared/pacecalc";
import { todayIn } from "@/shared/dates";
import { RIEGEL_EXPONENT } from "@/shared/bestefforts";
import { INTENSITY_ZONE_SHARES } from "@/shared/zones";
import { RACE_DISTANCES, fromRace, parseRaceTime, raceDistOf, timeAt, type RaceDistId } from "@/shared/fromrace";
import { thresholdOn } from "@/shared/threshold";
import type { Race, Threshold } from "@/shared/types";
import { Head } from "./Tools";
import { Chip } from "./ToolsFuel";

/*
 * From a race (docs/decisions/fartlek-calculators.md): one race time to the other distances (Riegel) and to training
 * paces (the pace for the hour Riegel says the runner could cover, then the app's pace zones). Open to everyone and
 * worked out in the browser; signed in it fills in the latest race and adds the app's own predictions. It saves
 * and changes nothing.
 */

const DIST_KEY: Record<RaceDistId, "calc.d5" | "calc.d10" | "calc.dHalf" | "calc.dFull"> = { "5": "calc.d5", "10": "calc.d10", half: "calc.dHalf", full: "calc.dFull" };
const ZONE_NAMES = ["pz.zone1", "pz.zone2", "pz.zone3", "pz.zone4", "pz.zone5"] as const;
const USE = ["race.use1", "race.use2", "race.use3", "race.use4", "race.use5"] as const;
const dec = (n: number, d = 1) => n.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: d, useGrouping: false });
/** A typed time is kept between two minutes and half a day, so a slip of the finger cannot divide by zero. */
const TIME_MIN = 120, TIME_MAX = 12 * 3600;

interface Home { dist: RaceDistId; secs: number }

/** A signed-in runner's most recent race with a result on a standard distance; null when there is none or nobody is signed in. */
function useLatestRace(signedIn: boolean): Home | null {
  const races = useApi<Race[]>(signedIn ? "/races" : null).data;
  return useMemo(() => {
    const done = (races ?? [])
      .filter((r) => isRunRace(r) && r.resultSeconds != null && r.resultSeconds > 0 && raceDistOf(r.distanceKm))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return done ? { dist: raceDistOf(done.distanceKm)!, secs: done.resultSeconds! } : null;
  }, [races]);
}

/** /tools/race. */
export function RaceCalculator() {
  const { user } = useAuth();
  const home = useLatestRace(!!user);
  const preds = useApi<{ predictions: { km: number; seconds: number | null }[] }>(user ? "/predictions/standard" : null).data;
  const thresholds = useApi<Threshold[]>(user ? "/thresholds" : null).data;
  const { settings } = useSettings();
  const appThr = thresholds ? thresholdOn(thresholds, todayIn(settings.timezone))?.paceSecPerKm ?? null : null;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      {user && <Link to="/tools" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">← {t("tools.title")}</Link>}
      <Head eyebrow={t("tools.title")} title={t("tools.race")} intro={t("race.intro")} />
      <RaceCalculatorForm signedIn={!!user} home={home} app={preds ? preds.predictions : null} appThreshold={appThr} />
      {!user && <p className="px-1 text-sm text-muted-foreground">{t("race.anon")} <a className="font-medium text-primary hover:underline" href="/api/auth/login">{t("race.anonLink")}</a></p>}
    </div>
  );
}

/**
 * The calculator without sign-in or router. `home`: the runner's latest race (starting values), `app`: the app's own
 * prediction per standard distance, `appThreshold`: the threshold the app uses (s/km); all null for a visitor.
 */
export function RaceCalculatorForm({ signedIn, home, app, appThreshold }: { signedIn: boolean; home: Home | null; app: { km: number; seconds: number | null }[] | null; appThreshold: number | null }) {
  const def = (id: RaceDistId) => RACE_DISTANCES.find((d) => d.id === id)!;
  const [dist, setDist] = useState<RaceDistId>("10");
  const [secs, setSecs] = useState(def("10").def);
  const [filled, setFilled] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState(false);
  const sliderId = useId();
  const draftId = useId();
  useEffect(() => {
    if (!home || filled) return;
    setDist(home.dist);
    setSecs(home.secs);
    setFilled(true);
  }, [home, filled]);

  const d = def(dist);
  const km = d.km;
  const out = useMemo(() => fromRace(secs, km), [secs, km]);
  const pace = secs / km;
  const bump = (by: number) => setSecs((s) => Math.min(TIME_MAX, Math.max(TIME_MIN, s + by)));
  const pick = (id: RaceDistId) => { setDist(id); setSecs(home && home.dist === id ? home.secs : def(id).def); setEditing(false); };
  const startEdit = () => { setDraft(clock(secs)); setBad(false); setEditing(true); };
  const applyDraft = () => {
    const v = parseRaceTime(draft);
    if (v == null || v < TIME_MIN || v > TIME_MAX) { setBad(true); return; }
    setSecs(v);
    setEditing(false);
  };
  const changed = !!home && filled && (home.dist !== dist || home.secs !== secs);

  const toKm = dist === "full" ? def("half").km : def("full").km;
  const appAt = (k: number) => app?.find((p) => Math.abs(p.km - k) < 0.05)?.seconds ?? null;
  const S = INTENSITY_ZONE_SHARES;
  const ranges = [
    t("race.slowerThan", { pace: clock(out.zones[0]) }),
    `${clock(out.zones[0])}–${clock(out.zones[1])}`,
    `${clock(out.zones[1])}–${clock(out.zones[2])}`,
    `${clock(out.zones[2])}–${clock(out.zones[3])}`,
    t("race.fasterThan", { pace: clock(out.zones[3]) }),
  ];
  const exp = dec(RIEGEL_EXPONENT, 2);
  const round = "flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-xl font-semibold text-primary transition hover:bg-accent motion-safe:active:scale-[0.95]";

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <CardTitle>{t("race.yours")}</CardTitle>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("race.yours")}>
          {RACE_DISTANCES.map((x) => <Chip key={x.id} on={dist === x.id} onClick={() => pick(x.id)}>{t(DIST_KEY[x.id])}</Chip>)}
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={sliderId} className="text-sm font-medium">{t("race.time")}</label>
          <span className="text-sm text-muted-foreground tabular-nums">{clock(pace)} /km</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <button type="button" className={round} aria-label={t("race.minus", { n: String(d.fine) })} onClick={() => bump(-d.fine)}>−</button>
          {editing ? (
            <Input id={draftId} type="text" inputMode="numeric" autoFocus aria-label={t("race.exactLabel")} aria-invalid={bad} value={draft}
              onChange={(e) => { setDraft(e.target.value); setBad(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyDraft(); } else if (e.key === "Escape") setEditing(false); }}
              className="h-11 w-40 text-center text-[28px] font-bold tabular-nums" />
          ) : (
            <button type="button" onClick={startEdit} aria-label={`${clock(secs)}. ${t("race.exactLabel")}`}
              className="min-h-11 rounded-xl px-2 text-[34px] leading-[44px] font-bold tracking-[-0.02em] tabular-nums transition hover:bg-accent" aria-live="polite">{clock(secs)}</button>
          )}
          <button type="button" className={round} aria-label={t("race.plus", { n: String(d.fine) })} onClick={() => bump(d.fine)}>+</button>
        </div>
        {editing && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" onClick={applyDraft} className="h-11 rounded-full bg-primary px-5 text-[15px] font-medium text-primary-foreground">{t("race.apply")}</button>
            <button type="button" onClick={() => setEditing(false)} className="h-11 rounded-full border border-border bg-card px-5 text-[15px] font-medium text-primary hover:bg-accent">{t("race.cancel")}</button>
            {bad && <span className="w-full text-center text-sm text-muted-foreground">{t("race.badTime")}</span>}
          </div>
        )}
        <input id={sliderId} type="range" min={d.min} max={d.max} step={d.step} value={Math.min(d.max, Math.max(d.min, secs))} onChange={(e) => setSecs(Number(e.target.value))} className="h-11 w-full accent-primary" />
        <div className="-mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums"><span>{clock(d.min)}</span><span>{clock(d.max)}</span></div>
        <p className="text-[13px] leading-[18px] text-muted-foreground">{t("race.hint")}</p>
        {filled && home && <p className="text-sm text-muted-foreground">{t("race.filled")}</p>}
        {changed && home && (
          <button type="button" className="min-h-11 self-start text-sm font-medium text-primary hover:underline"
            onClick={() => { setDist(home.dist); setSecs(home.secs); setEditing(false); }}>
            {t("race.reset", { dist: t(DIST_KEY[home.dist]), time: clock(home.secs) })}
          </button>
        )}
      </Card>

      <Card className="space-y-2.5">
        <CardTitle>{t("race.others")}</CardTitle>
        <table className="w-full border-collapse text-[15px] tabular-nums">
          <thead>
            <tr className="text-left text-[13px] text-muted-foreground">
              <th className="py-1.5 font-medium">{t("race.colDist")}</th>
              <th className="text-right font-medium">{t("race.colTime")}</th>
              <th className="text-right font-medium">{t("race.colPace")}</th>
              {signedIn && <th className="text-right font-medium">{t("race.colApp")}</th>}
            </tr>
          </thead>
          <tbody>
            {RACE_DISTANCES.map((x) => {
              const own = x.id === dist;
              const tt = own ? secs : timeAt(secs, km, x.km);
              const a = appAt(x.km);
              return (
                <tr key={x.id} className={own ? "border-t border-border font-bold" : "border-t border-border"}>
                  <td className="py-2.5">{t(DIST_KEY[x.id])}{own && <span className="font-normal text-muted-foreground"> {t("race.own")}</span>}</td>
                  <td className="text-right">{clock(tt)}</td>
                  <td className="text-right font-normal text-muted-foreground">{clock(tt / x.km)}</td>
                  {signedIn && <td className="text-right font-normal text-muted-foreground">{a != null ? clock(a) : "–"}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="rounded-[14px] bg-muted px-3 py-2.5 text-sm tabular-nums">
          {t("race.formula", { time: clock(secs), to: dec(toKm), from: dec(km), exp, result: clock(timeAt(secs, km, toKm)) })} {t("race.formulaWhy", { exp })}
        </p>
        <p className="text-[13px] leading-[18px] text-muted-foreground">{t("race.marathonNote")}{signedIn && ` ${t("race.appNote")}`}</p>
      </Card>

      <Card className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <CardTitle>{t("race.paces")}</CardTitle>
          <span className="text-[13px] text-muted-foreground">{t("race.threshold")} <span className="text-xl font-bold text-foreground tabular-nums">{clock(out.thresholdPace)}</span> /km</span>
        </div>
        <ul className="flex flex-col" aria-label={t("race.zonesAria")}>
          {ZONE_NAMES.map((name, i) => (
            <li key={name} className="flex items-center gap-2.5 border-t border-border py-2.5">
              <span className="inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold"
                style={{ background: `color-mix(in oklab, var(--zone-${i + 1}) 22%, var(--card))`, boxShadow: `inset 0 0 0 1.5px var(--zone-${i + 1})` }}>Z{i + 1}</span>
              <span className="min-w-0 flex-1 text-[15px]">{t(name)}<span className="block text-xs text-muted-foreground">{t(USE[i])}</span></span>
              <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums">{ranges[i]}</span>
            </li>
          ))}
        </ul>
        <p className="rounded-[14px] bg-muted px-3 py-2.5 text-sm tabular-nums">
          {t("race.thrWhy", { km: dec(out.hourKm), pace: clock(out.thresholdPace) })} {t("race.zonesWhy", { a: String(Math.round(S[0] * 100)), b: String(Math.round(S[1] * 100)), c: String(Math.round(S[2] * 100)), d: String(Math.round(S[3] * 100)) })}
        </p>
        {signedIn && <p className="text-[13px] leading-[18px] text-muted-foreground">{appThreshold ? t("race.appZones", { pace: clock(appThreshold) }) : t("race.appZonesNoThr")}</p>}
      </Card>
    </div>
  );
}
