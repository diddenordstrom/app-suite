import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";
import { useApi } from "../http";
import { locale, t } from "../i18n";
import { Card, CardTitle, Field, Input, SegmentedControl, cn } from "../ui";
import { fuelPlan, stationKms, type Carry, type FuelItem } from "@/shared/fuelcalc";
import { FuelTimeline } from "../fueltimeline";
import { MIX_DEFAULT, MixTab, type MixState } from "../fuelmix";
import type { TrainedFuel } from "@/shared/activitylog";
import { Head, usePrefill, type PacePrefill } from "./Tools";

/*
 * Race fuel (docs/decisions/fartlek-calculators.md): grams of carbohydrate over a race at a rate, what the gel before
 * the start and the course's stations cover, and when to take the rest. Open to everyone and worked out in the
 * browser; a signed-in runner gets the next race and the rate the stomach has trained on as starting values.
 */

const DISTANCES = [
  { id: "10", km: 10, key: "calc.d10" },
  { id: "half", km: 21.0975, key: "calc.dHalf" },
  { id: "full", km: 42.195, key: "calc.dFull" },
  { id: "50", km: 50, key: "fuel.d50" },
] as const;
type DistId = (typeof DISTANCES)[number]["id"];
/** The goal time slider, in minutes, per distance: its range and where it starts. */
const GOAL: Record<DistId, { min: number; max: number; def: number }> = {
  "10": { min: 25, max: 100, def: 50 },
  half: { min: 55, max: 210, def: 105 },
  full: { min: 120, max: 360, def: 180 },
  "50": { min: 150, max: 480, def: 300 },
};
const snap5 = (min: number, d: DistId) => Math.min(GOAL[d].max, Math.max(GOAL[d].min, Math.round(min / 5) * 5));

const GEL_SIZES = [20, 30] as const;

interface Form {
  dist: DistId; mins: number; gPerH: number;
  preOn: boolean; preG: string; preMin: string;
  courseOn: boolean; courseMode: "every" | "own"; firstKm: string; everyKm: string; stationG: string; kms: number[]; kmDraft: string; snap: boolean;
  kind: Carry["kind"]; gelPick: "20" | "30" | "own"; gelG: string; flasks: string; flaskG: string; everyMin: string;
}
const DEFAULT: Form = {
  dist: "full", mins: GOAL.full.def, gPerH: 60,
  preOn: true, preG: "20", preMin: "15",
  courseOn: true, courseMode: "every", firstKm: "5", everyKm: "5", stationG: "10", kms: [], kmDraft: "", snap: true,
  kind: "gel", gelPick: "30", gelG: "30", flasks: "2", flaskG: "50", everyMin: "20",
};

const num = (s: string) => { const n = Number(s.replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : 0; };
/** Km typed as `24,5` or `4, 8,5, 13`: every number in the text, a comma or a point as the decimal mark. */
const parseKms = (text: string, km: number) =>
  (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((v) => Number(v.replace(",", "."))).filter((n) => n > 0 && n < km);
const dec = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1, useGrouping: false });
const pad = (n: number) => String(n).padStart(2, "0");
/** `2:45`, or `−0:15` before the start. */
const hm = (s: number) => { const r = Math.round(Math.abs(s) / 60); return `${s < 0 ? "−" : ""}${Math.floor(r / 60)}:${pad(r % 60)}`; };
const ms = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${pad(r % 60)}`; };

export type FuelTab = "plan" | "mix";

/** /tools/fuel, with the tab in the URL (`?tab=mix`). */
export function FuelCalculator() {
  const { user } = useAuth();
  const prefill = usePrefill(!!user);
  const trained = useApi<{ trained: TrainedFuel | null }>(user ? "/fuel/trained" : null).data;
  const [params, setParams] = useSearchParams();
  const tab: FuelTab = params.get("tab") === "mix" ? "mix" : "plan";
  const onTab = (next: FuelTab) => setParams((p) => { const q = new URLSearchParams(p); if (next === "mix") q.set("tab", "mix"); else q.delete("tab"); return q; }, { replace: true });
  return (
    <div className="mx-auto max-w-xl space-y-4">
      {user && <Link to="/tools" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">← {t("tools.title")}</Link>}
      <Head eyebrow={t("tools.title")} title={t("tools.fuel")} intro={t("fuel.intro")} />
      <FuelCalculatorForm prefill={prefill} signedIn={!!user} trained={trained ? trained.trained : undefined} tab={tab} onTab={onTab} />
      {!user && <p className="px-1 text-sm text-muted-foreground">{t("fuel.anon")} <a className="font-medium text-primary hover:underline" href="/api/auth/login">{t("fuel.anonLink")}</a></p>}
    </div>
  );
}

/** A labelled on/off switch beside a card title. */
function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cn("relative h-8 w-[52px] shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-border")}>
      <span className={cn("absolute top-[3px] size-[26px] rounded-full bg-card shadow transition-[left]", on ? "left-[23px]" : "left-[3px]")} />
    </button>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn("min-h-11 rounded-full border px-4 text-[15px] font-medium transition motion-safe:active:scale-[0.97]", on ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent")}>
      {children}
    </button>
  );
}

/**
 * The calculator without sign-in or router. `trained`: the rate the stomach has trained on (null: none logged;
 * undefined: not signed in or not loaded).
 */
export function FuelCalculatorForm({ prefill, signedIn, trained, tab: tabProp, onTab }: { prefill: PacePrefill | null; signedIn: boolean; trained?: TrainedFuel | null; tab?: FuelTab; onTab?: (tab: FuelTab) => void }) {
  const [f, setF] = useState<Form>(DEFAULT);
  const [ownTab, setOwnTab] = useState<FuelTab>("plan");
  const tab = tabProp ?? ownTab;
  const pickTab = (v: FuelTab) => (onTab ?? setOwnTab)(v);
  const [mx, setMx] = useState<MixState>(MIX_DEFAULT);
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const [raceFilled, setRaceFilled] = useState(false);
  /** The goal the runner's race gave, for "Återställ": only on that race's distance. */
  const [home, setHome] = useState<{ dist: DistId; mins: number } | null>(null);
  const goalId = useId();
  const [rateFilled, setRateFilled] = useState(false);
  useEffect(() => {
    if (!prefill || raceFilled) return;
    const d = DISTANCES.find((x) => Math.abs(x.km - prefill.race.distanceKm) < 0.05);
    const s = prefill.race.goalSeconds!;
    if (d) {
      const mins = snap5(s / 60, d.id);
      set({ dist: d.id, mins });
      setHome({ dist: d.id, mins });
    }
    setRaceFilled(!!d);
  }, [prefill, raceFilled]);
  useEffect(() => {
    if (!trained || rateFilled) return;
    set({ gPerH: trained.gPerH });
    setRateFilled(true);
  }, [trained, rateFilled]);

  const km = DISTANCES.find((d) => d.id === f.dist)!.km;
  const totalS = f.mins * 60;
  const goal = GOAL[f.dist];
  const carry: Carry = f.kind === "gel" ? { kind: "gel", gelG: Math.max(1, num(f.gelG)) }
    : f.kind === "flask" ? { kind: "flask", count: Math.max(1, Math.round(num(f.flasks))), flaskG: num(f.flaskG), everyMin: num(f.everyMin) }
      : { kind: "mix", everyMin: num(f.everyMin) };
  const plan = useMemo(() => fuelPlan({
    km, totalS, gPerH: f.gPerH,
    pre: f.preOn ? { g: num(f.preG), minBefore: num(f.preMin) } : null,
    course: !f.courseOn ? null : f.courseMode === "own" ? { kms: f.kms, g: num(f.stationG) } : { firstKm: num(f.firstKm), everyKm: num(f.everyKm), g: num(f.stationG) },
    snapToStations: f.snap,
    carry,
  }), [km, totalS, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const valid = totalS > 0;
  const ownKms = stationKms(km, { kms: f.kms, g: 0 });
  const addKms = () => {
    const add = parseKms(f.kmDraft, km);
    set({ kms: [...new Set([...ownKms, ...add])].sort((a, b) => a - b), kmDraft: "" });
  };
  const pct = (g: number) => (plan.totalG > 0 ? Math.min(100, (g / plan.totalG) * 100) : 0);
  const stations = plan.items.filter((i) => i.kind === "station").length;
  const carried = plan.items.filter((i) => i.kind !== "pre" && i.kind !== "station");
  const perIntake = carried.length ? Math.round(carried[0].g) : 0;
  const box = "text-[17px] tabular-nums";
  const field = (key: keyof Form, label: string, step?: string) => (
    <Field label={label}><Input type="number" inputMode="decimal" min={0} step={step} value={f[key] as string} onChange={(e) => set({ [key]: e.target.value })} className={box} /></Field>
  );

  const itemText = (i: FuelItem) => {
    switch (i.kind) {
      case "pre": return t("fuel.itemPre");
      case "gel": return i.beforeStation ? t("fuel.itemGelStation", { n: String(i.n) }) : t("fuel.itemGel", { n: String(i.n) });
      case "flask": return t("fuel.itemFlask", { n: String(i.n) });
      case "mix": return t("fuel.itemMix");
      case "station": return t("fuel.itemStation");
    }
  };
  const dot = (i: FuelItem) => (i.kind === "pre" ? "bg-brand" : i.kind === "station" ? "bg-metric-form" : "bg-primary");

  return (
    <div className="space-y-4">
      <SegmentedControl className="w-full" value={tab} onChange={pickTab} aria-label={t("fuel.tabs")}
        options={[{ value: "plan", label: t("fuel.tabPlan") }, { value: "mix", label: t("fuel.tabMix") }]} />
      {tab === "mix" ? (
        <MixTab signedIn={signedIn} race={prefill ? { id: prefill.race.id, name: prefill.race.name } : null} plan={plan} totalS={totalS} cups={f.courseOn ? stations : 0} carry={f.kind}
          state={mx} set={(p) => setMx((x) => ({ ...x, ...p }))} />
      ) : (
        <>
          {valid && <FuelTimeline plan={plan} km={km} totalS={totalS} gPerH={f.gPerH} distLabel={t(DISTANCES.find((d) => d.id === f.dist)!.key)} carry={f.kind} snap={f.snap} />}
          <Card className="space-y-3">
            <CardTitle>{t("fuel.race")}</CardTitle>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("fuel.race")}>
              {DISTANCES.map((d) => <Chip key={d.id} on={f.dist === d.id} onClick={() => set({ dist: d.id, mins: home && home.dist === d.id ? home.mins : GOAL[d.id].def })}>{t(d.key)}</Chip>)}
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={goalId} className="text-sm font-medium">{t("fuel.goal")}</label>
              <span><span className="text-[28px] font-bold tracking-[-0.02em] tabular-nums">{hm(totalS)}</span><span className="text-sm text-muted-foreground tabular-nums"> · {ms(totalS / km)} /km</span></span>
            </div>
            <input id={goalId} type="range" min={goal.min} max={goal.max} step={5} value={f.mins} onChange={(e) => set({ mins: Number(e.target.value) })} className="h-11 w-full accent-primary" />
            <div className="-mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums"><span>{hm(goal.min * 60)}</span><span>{t("fuel.goalStep")}</span><span>{hm(goal.max * 60)}</span></div>
            {home && home.dist === f.dist && home.mins !== f.mins && <button type="button" className="min-h-11 self-start text-sm font-medium text-primary hover:underline" onClick={() => set({ mins: home.mins })}>{t("fuel.resetGoal", { time: hm(home.mins * 60) })}</button>}
            {raceFilled && prefill && <p className="text-sm text-muted-foreground">{t("fuel.filled", { name: prefill.race.name })}</p>}
          </Card>

          <Card className="space-y-2">
            <div className="flex items-baseline justify-between">
              <CardTitle>{t("fuel.rate")}</CardTitle>
              <span className="text-[28px] font-bold tracking-[-0.02em] tabular-nums">{f.gPerH}<span className="text-[15px] font-medium tracking-normal text-muted-foreground"> g/h</span></span>
            </div>
            <input type="range" min={30} max={120} step={5} value={f.gPerH} onChange={(e) => set({ gPerH: Number(e.target.value) })} aria-label={t("fuel.rateLabel")} className="h-11 w-full accent-primary" />
            <div className="-mt-1.5 flex justify-between text-xs text-muted-foreground"><span>30</span><span>120 g/h</span></div>
            {trained ? (
              <>
                <div className="rounded-[14px] bg-muted px-3 py-2.5 text-sm">
                  <div className="flex items-center gap-2 font-semibold"><span className="size-2 shrink-0 rounded-full bg-signature" aria-hidden />{t("fuel.trained", { g: String(trained.gPerH) })}</div>
                  <div className="text-muted-foreground">{t("fuel.trainedHint", { count: String(trained.sessions), g: String(trained.gPerH) })}</div>
                </div>
                {f.gPerH > trained.gPerH && <p className="text-sm text-muted-foreground">{t("fuel.over", { g: String(f.gPerH - trained.gPerH) })}</p>}
                {f.gPerH !== trained.gPerH && <button type="button" className="min-h-11 self-start text-sm font-medium text-primary hover:underline" onClick={() => set({ gPerH: trained.gPerH })}>{t("fuel.useTrained", { g: String(trained.gPerH) })}</button>}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{signedIn && trained === null ? t("fuel.noTrained") : t("fuel.anonRate")}</p>
            )}
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div><CardTitle>{t("fuel.pre")}</CardTitle><p className="text-sm text-muted-foreground">{t("fuel.preSub")}</p></div>
              <Switch on={f.preOn} label={t("fuel.pre")} onChange={(preOn) => set({ preOn })} />
            </div>
            {f.preOn && (
              <>
                <div className="grid grid-cols-2 gap-2.5">{field("preG", t("fuel.grams"))}{field("preMin", t("fuel.minBefore"))}</div>
                <p className="text-sm text-muted-foreground">{t("fuel.preHint")}</p>
              </>
            )}
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div><CardTitle>{t("fuel.course")}</CardTitle><p className="text-sm text-muted-foreground">{t("fuel.courseSub")}</p></div>
              <Switch on={f.courseOn} label={t("fuel.course")} onChange={(courseOn) => set({ courseOn })} />
            </div>
            {f.courseOn && (
              <>
                <SegmentedControl className="w-full" value={f.courseMode} onChange={(courseMode) => set({ courseMode })} aria-label={t("fuel.courseMode")}
                  options={[{ value: "every", label: t("fuel.everyKm") }, { value: "own", label: t("fuel.courseOwn") }]} />
                {f.courseMode === "every" ? (
                  <div className="grid grid-cols-3 gap-2.5">{field("firstKm", t("fuel.firstKm"), "0.5")}{field("everyKm", t("fuel.everyKm"), "0.5")}{field("stationG", t("fuel.perStation"))}</div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="text-sm font-medium">{t("fuel.ownKmTitle")}</div>
                    {ownKms.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {ownKms.map((k) => (
                          <li key={k} className="inline-flex h-9 items-center gap-0.5 rounded-full bg-metric-form/15 pl-3 text-[15px] font-semibold tabular-nums">
                            {dec(k)}
                            <button type="button" aria-label={t("fuel.removeStation", { km: dec(k) })} onClick={() => set({ kms: ownKms.filter((x) => x !== k) })}
                              className="-my-1 flex size-11 items-center justify-center rounded-full text-[17px] hover:bg-metric-form/15">×</button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="flex items-end gap-2">
                      <Field label={t("fuel.addKm")}>
                        <Input type="text" inputMode="decimal" placeholder={t("fuel.addKmPlaceholder")} value={f.kmDraft} className={box}
                          onChange={(e) => set({ kmDraft: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKms(); } }} />
                      </Field>
                      <button type="button" onClick={addKms} className="h-11 shrink-0 rounded-full border border-border bg-card px-4 text-[15px] font-medium text-primary hover:bg-accent">{t("fuel.add")}</button>
                    </div>
                    <p className="text-[13px] text-muted-foreground">{t("fuel.ownKmHint")}</p>
                    <button type="button" className="min-h-11 self-start text-sm font-medium text-primary hover:underline"
                      onClick={() => set({ kms: stationKms(km, { firstKm: num(f.firstKm), everyKm: num(f.everyKm), g: 0 }) })}>{t("fuel.fillFive", { n: dec(num(f.everyKm) || 5) })}</button>
                    <div className="w-28">{field("stationG", t("fuel.perStation"))}</div>
                  </div>
                )}
                <p className="text-sm text-muted-foreground">{f.courseMode === "own" && !stations ? t("fuel.noOwnKm") : t("fuel.stations", { count: String(stations), g: String(plan.courseG) })}</p>
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                  <div><div className="text-[15px] font-semibold">{t("fuel.snap")}</div><p className="text-[13px] leading-[18px] text-muted-foreground">{t("fuel.snapSub")}</p></div>
                  <Switch on={f.snap} label={t("fuel.snap")} onChange={(snap) => set({ snap })} />
                </div>
              </>
            )}
          </Card>

          <Card className="space-y-3">
            <CardTitle>{t("fuel.carry")}</CardTitle>
            <SegmentedControl className="w-full" value={f.kind} onChange={(kind) => set({ kind, everyMin: kind === "flask" ? "15" : "20" })} aria-label={t("fuel.carry")}
              options={[{ value: "gel", label: t("fuel.gels") }, { value: "flask", label: t("fuel.flasks") }, { value: "mix", label: t("fuel.mix") }]} />
            {f.kind === "gel" && (
              <div className="space-y-2">
                <div className="text-sm font-medium">{t("fuel.gelSize")}</div>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t("fuel.gelSize")}>
                  {GEL_SIZES.map((g) => <Chip key={g} on={f.gelPick === String(g)} onClick={() => set({ gelPick: String(g) as Form["gelPick"], gelG: String(g) })}>{g} g</Chip>)}
                  <Chip on={f.gelPick === "own"} onClick={() => set({ gelPick: "own" })}>{t("fuel.own")}</Chip>
                </div>
                {f.gelPick === "own" && <div className="w-36">{field("gelG", t("fuel.ownSize"))}</div>}
                <p className="text-sm text-muted-foreground">{t("fuel.roundUp")}</p>
              </div>
            )}
            {f.kind === "flask" && <div className="grid grid-cols-3 gap-2.5">{field("flasks", t("fuel.flaskCount"))}{field("flaskG", t("fuel.flaskG"))}{field("everyMin", t("fuel.everyMin"))}</div>}
            {f.kind === "mix" && (
              <>
                <div className="w-36">{field("everyMin", t("fuel.everyMin"))}</div>
                <p className="text-sm text-muted-foreground">{t("fuel.mixHint")}</p>
              </>
            )}
          </Card>

          {valid && (
            <Card className="space-y-3">
              <div>
                <div className="text-[13px] text-muted-foreground">{t("fuel.total")}</div>
                <div className="text-[40px] leading-[44px] font-bold tracking-[-0.02em] tabular-nums" aria-live="polite">{plan.totalG}<span className="text-base font-medium tracking-normal text-muted-foreground"> g</span></div>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="bg-brand" style={{ width: `${pct(plan.preG)}%` }} />
                <div className="bg-metric-form" style={{ width: `${pct(plan.courseG)}%` }} />
                <div className="bg-primary" style={{ width: `${pct(plan.carriedG)}%` }} />
              </div>
              <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px]">
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-brand" />{t("fuel.legendPre", { g: String(plan.preG) })}</span>
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-metric-form" />{t("fuel.legendCourse", { g: String(plan.courseG) })}</span>
                <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-primary" />{t("fuel.legendCarry", { g: String(Math.round(plan.carriedG)) })}</span>
              </div>
              <p className="rounded-[14px] bg-muted px-3 py-2.5 text-sm tabular-nums">
                {t("fuel.formula", { rate: String(f.gPerH), time: hm(totalS), total: String(plan.totalG), pre: String(plan.preG), course: String(plan.courseG), need: String(plan.needG) })}{" "}
                {f.kind === "gel" ? t("fuel.formulaGels", { count: String(plan.gels), g: String(num(f.gelG)), carried: String(plan.carriedG) })
                  : f.kind === "flask" ? t("fuel.formulaSips", { count: String(carried.length), g: String(perIntake) })
                    : t("fuel.formulaMix", { count: String(carried.length), g: String(perIntake) })}
              </p>
              {plan.shortG > 0 && <p className="text-sm text-muted-foreground">{t("fuel.short", { cap: String(Math.round(plan.carriedG)), short: String(Math.round(plan.shortG)) })}</p>}
            </Card>
          )}

          {valid && (
            <Card>
              <CardTitle>{t("fuel.schedule")}</CardTitle>
              <p className="text-sm text-muted-foreground">{t("fuel.scheduleHint")}</p>
              <table className="mt-2 w-full border-collapse text-[15px] tabular-nums">
                <thead>
                  <tr className="text-left text-[13px] text-muted-foreground">
                    <th className="py-1.5 font-medium">{t("fuel.colTime")}</th>
                    <th className="font-medium">{t("fuel.colKm")}</th>
                    <th className="font-medium">{t("fuel.colWhat")}</th>
                    <th className="text-right font-medium">{t("fuel.colG")}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.items.map((i) => (
                    <tr key={`${i.kind}-${i.n}-${i.atS}`} className={cn("border-t border-border", i.kind === "station" && "text-muted-foreground")}>
                      <td className="w-14 py-2.5">{hm(i.atS)}</td>
                      <td className="w-12 text-muted-foreground">{i.km == null ? t("fuel.start") : dec(i.km)}</td>
                      <td><span className="inline-flex items-center gap-1.5"><span className={cn("size-2 shrink-0 rounded-full", dot(i))} aria-hidden />{itemText(i)}</span></td>
                      <td className="text-right">{Math.round(i.g)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-border font-bold">
                    <td className="py-2.5">{hm(totalS)}</td>
                    <td>{dec(km)}</td>
                    <td>{t("fuel.finish")}</td>
                    <td className="text-right">{Math.round(plan.preG + plan.courseG + plan.carriedG)}</td>
                  </tr>
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
