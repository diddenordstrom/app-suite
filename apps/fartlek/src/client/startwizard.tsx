import { useState } from "react";
import { BusyButton, Button, Dialog, ErrorText, Field, FieldGroup, Input, cn, useTour } from "./ui";
import { onboardingTour } from "./guide";
import { autoPlan } from "./autoplan";
import { RacePicker } from "./racepicker";
import { api, useAction, useApi } from "./http";
import { useSettings } from "./prefs";
import { t, WEEKDAY_LONG } from "./i18n";
import { WeekDaysEditor, weekDaysValid, weekOrder, type WeekDays } from "./weekdays";
import { PROFILES } from "@/shared/profile";
import { addDays, todayIn } from "@/shared/dates";
import { LEVELS, type Approach, type Level, type Settings } from "@/shared/types";

type Source = "garmin" | "intervals" | "strava" | "self";
/** A welcome page first, then one question per page. */
const STEPS = ["welcome", "level", "approach", "race", "week", "gym", "data", "done"] as const;
/** The pages with a question: all but the welcome and the last, which only asks about the tour. */
const QUESTIONS = STEPS.length - 2;
const DISTANCES = [5, 10, 21.0975, 42.195];

const daysOf = (level: Level, s: Settings): WeekDays => ({
  runDays: PROFILES[level].runDays, longRunDay: PROFILES[level].longRunDay, gymDays: PROFILES[level].gymDays, crossDays: [], doubles: s.doubles,
});

/** A row of choices, one picked: big tap targets with a line of explanation each. */
function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; title: string; text: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("rounded-lg border p-3 text-left focus-visible:outline-2 focus-visible:outline-ring",
            value === o.value ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent")}>
          <span className="block font-semibold">{o.title}</span>
          <span className="block text-sm text-muted-foreground">{o.text}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The start wizard (docs/decisions/fartlek-light-mode.md): one question per step (level, approach, race, the week,
 * where runs come from) with a default on each, so "Nästa" all the way works. New accounts get it once and can't click it away;
 * anyone can start it again from Settings (`dismissable`).
 */
export function StartWizard({ onDone, onClose }: { onDone: () => void; onClose?: () => void }) {
  const { settings, setSettings } = useSettings();
  const tour = useTour();
  const [step, setStep] = useState(0);
  const [level, setLevel] = useState<Level>(settings.level ?? "medium");
  const [approach, setApproach] = useState<Approach>(settings.approach);
  const [noRace, setNoRace] = useState(false);
  const [raceName, setRaceName] = useState("");
  const [distance, setDistance] = useState(21.0975);
  const [raceDate, setRaceDate] = useState("");
  const [days, setDays] = useState<WeekDays>(settings.level ? settings : daysOf(level, settings));
  const [source, setSource] = useState<Source>("self");
  // Strava shows up only on a server with a Strava app (docs/decisions/fartlek-strava.md).
  const stravaOn = !!useApi<{ available: boolean }>("/strava").data?.available;
  const today = todayIn(settings.timezone);

  const pickLevel = (l: Level) => { setLevel(l); setDays(daysOf(l, settings)); };
  const kind = STEPS[step];
  // The gym page only asks when no gym day was picked on the week page; it starts with a day suggested.
  const [gymAsked, setGymAsked] = useState(false);
  const next = () => {
    if (kind === "week") {
      const ask = days.gymDays.length === 0;
      setGymAsked(ask);
      if (ask) { const d = suggestGymDay(days); if (d != null) setDays({ ...days, gymDays: [d] }); }
      setStep(step + (ask ? 1 : 2));
    } else setStep(step + 1);
  };
  const back = () => setStep(kind === "data" && !gymAsked ? step - 2 : step - 1);
  const toggleGym = (d: number) => setDays({ ...days, gymDays: days.gymDays.includes(d) ? days.gymDays.filter((x) => x !== d) : [...days.gymDays, d].sort() });
  const canNext = kind === "race" ? noRace || raceDate > today : kind === "week" ? days.runDays.length > 0 && weekDaysValid(days) : true;

  const finish = useAction(async (showMe: boolean) => {
    const saved = await api<Settings>("/settings", { method: "PUT", body: { ...settings, ...days, level, approach } });
    if (!noRace && raceDate) {
      await api("/races", { body: { name: raceName.trim() || t("wizard.raceName", { dist: distLabel(distance) }), date: raceDate, distanceKm: distance, priority: "A" } });
    }
    // The first block straight away, so the wizard ends in a plan (docs/decisions/fartlek-onboarding.md). A failure here
    // leaves the runner where they were before: "Skapa block" opens instead.
    const planned = await autoPlan(approach === "careful").catch(() => false);
    // Stored before the page changes (a fire-and-forget request could be cut off by the load below).
    await api("/tours/onboarding", { method: "PUT" });
    onDone();
    if (showMe) {
      // The tour runs in this page, so it gets the new settings here instead of from a reload.
      setSettings(saved);
      tour.start(onboardingTour({ needsGarmin: source === "garmin", welcome: false }));
      return;
    }
    // A full load, so every page reads the new settings; Settings opens on the watch connections.
    location.assign(source === "strava" ? "/settings#addon-strava" : source !== "self" ? "/settings" : planned ? "/" : "/plan?create=1");
  });

  return (
    <Dialog open dismissable={!!onClose} onClose={onClose ?? (() => {})} title={t(`wizard.${kind}.title`)}>
      <div className="space-y-4">
        {kind === "welcome" ? <p className="text-base">{t("wizard.welcome")}</p> : (
          <div className="flex gap-1" aria-label={t("wizard.stepOf", { n: Math.min(step, QUESTIONS), of: QUESTIONS })}>
            {STEPS.slice(1, -1).map((s, i) => <span key={s} className={cn("h-1.5 flex-1 rounded-full", i < step ? "bg-primary" : "bg-muted")} />)}
          </div>
        )}

        {kind === "level" && (
          <Choice label={t("wizard.level.title")} value={level} onChange={pickLevel}
            options={LEVELS.map((l) => ({ value: l, title: t(`wizard.level.${l}`), text: t(`wizard.level.${l}Text`, { km: PROFILES[l].startKm, long: PROFILES[l].longKm }) }))} />
        )}

        {kind === "approach" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.approach.text")}</p>
            <Choice label={t("wizard.approach.title")} value={approach} onChange={setApproach}
              options={(["careful", "normal"] as const).map((a) => ({ value: a, title: t(`wizard.approach.${a}`), text: t(`wizard.approach.${a}Text`) }))} />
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
            <WeekDaysEditor value={days} onChange={setDays} weekStart={settings.weekStart} />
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
          </>
        )}

        {kind === "data" && (
          <>
            <p className="text-sm text-muted-foreground">{t("wizard.data.text")}</p>
            <Choice label={t("wizard.data.title")} value={source} onChange={setSource}
              options={(stravaOn ? ["garmin", "intervals", "strava", "self"] as const : ["garmin", "intervals", "self"] as const).map((s) => ({ value: s, title: t(`wizard.data.${s}`), text: t(`wizard.data.${s}Text`) }))} />
          </>
        )}

        {kind === "done" && <p className="text-sm text-muted-foreground">{t("wizard.done.text")}</p>}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {kind !== "done"
            ? <Button disabled={!canNext} onClick={next}>{t(kind === "welcome" ? "wizard.start" : "wizard.next")}</Button>
            : <>
              <BusyButton busy={finish.busy} onClick={() => finish.run(true)}>{t("wizard.showMe")}</BusyButton>
              <Button variant="outline" disabled={finish.busy} onClick={() => finish.run(false)}>{t("wizard.findMyself")}</Button>
            </>}
          {step > 0 && <Button variant="ghost" disabled={finish.busy} onClick={back}>{t("wizard.back")}</Button>}
        </div>
        <ErrorText>{finish.error}</ErrorText>
      </div>
    </Dialog>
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
