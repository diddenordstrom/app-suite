import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { useApi } from "../http";
import { locale, t } from "../i18n";
import { Card, CardTitle, Field, Input, SegmentedControl, cn } from "../ui";
import { clock, pacePlan, splits, type SplitMode } from "@/shared/pacecalc";
import type { Race } from "@/shared/types";
import type { RacePredictionData } from "../types";

/*
 * The calculators (docs/decisions/fartlek-calculators.md): open to everyone, signed in or not, and worked out in
 * the browser. A signed-in runner gets the next race and its prediction as starting values, nothing more.
 */

const Chevron = () => (
  <svg viewBox="0 0 24 24" className="size-[18px] shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
);

/** The page head shared by the calculators: eyebrow, serif title, one line under it. */
export function Head({ eyebrow, title, intro }: { eyebrow: string; title: string; intro: string }) {
  return (
    <header>
      <div className="text-[13px] text-muted-foreground">{eyebrow}</div>
      <h1 className="font-display text-[30px] leading-9">{title}</h1>
      <p className="mt-1 text-[15px] text-muted-foreground">{intro}</p>
    </header>
  );
}

/** /tools: the list of calculators. */
export function Tools() {
  const { user } = useAuth();
  const soon = (title: string, sub: string, icon: ReactNode) => (
    <div className="flex items-center gap-3.5 rounded-[1.5rem] bg-muted px-4 py-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-background text-muted-foreground">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block font-semibold text-muted-foreground">{title}</span><span className="block text-sm text-muted-foreground">{sub}</span></span>
      <span className="rounded-full bg-background px-2 py-0.5 text-xs text-muted-foreground">{t("tools.later")}</span>
    </div>
  );
  return (
    <div className="mx-auto max-w-xl space-y-4">
      {user && <Link to="/settings" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">← {t("nav.settings")}</Link>}
      <Head eyebrow={t("tools.eyebrow")} title={t("tools.title")} intro={t("tools.intro")} />
      <Link to="/tools/pace" className="flex items-center gap-3.5 rounded-[1.5rem] bg-card px-4 py-3 shadow-card transition hover:bg-accent motion-safe:active:scale-[0.99]">
        <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent text-primary">
          <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="13" r="8" /><path d="M12 13l3.5-3.5M10 3h4" /></svg>
        </span>
        <span className="min-w-0 flex-1"><span className="block font-semibold">{t("tools.pace")}</span><span className="block text-sm text-muted-foreground">{t("tools.paceSub")}</span></span>
        <Chevron />
      </Link>
      <Link to="/tools/fuel" className="flex items-center gap-3.5 rounded-[1.5rem] bg-card px-4 py-3 shadow-card transition hover:bg-accent motion-safe:active:scale-[0.99]">
        <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent text-primary">
          <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 3h6M10 3v3.5L6.5 13a5.5 5.5 0 1 0 11 0L14 6.5V3" /></svg>
        </span>
        <span className="min-w-0 flex-1"><span className="block font-semibold">{t("tools.fuel")}</span><span className="block text-sm text-muted-foreground">{t("tools.fuelSub")}</span></span>
        <Chevron />
      </Link>
      {soon(t("tools.predict"), t("tools.predictSub"), <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 19l5-6 4 3 7-9" /></svg>)}
      {soon(t("tools.zones"), t("tools.zonesSub"), <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 18h4v-6H4zM10 18h4V8h-4zM16 18h4V4h-4z" /></svg>)}
    </div>
  );
}

const DISTANCES = [
  { id: "5", km: 5, key: "calc.d5" },
  { id: "10", km: 10, key: "calc.d10" },
  { id: "half", km: 21.0975, key: "calc.dHalf" },
  { id: "full", km: 42.195, key: "calc.dFull" },
] as const;
type DistId = (typeof DISTANCES)[number]["id"] | "custom";

interface Form { dist: DistId; customKm: string; mode: "time" | "pace"; h: string; m: string; s: string; pm: string; ps: string; neg: number; split: SplitMode }
const DEFAULT: Form = { dist: "full", customKm: "15", mode: "time", h: "3", m: "0", s: "0", pm: "4", ps: "16", neg: 0, split: "halves" };

const num = (s: string) => { const n = Number(s.replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : 0; };
const dec = (n: number, d = 1) => n.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: d, useGrouping: false });
const pct = (n: number) => `${dec(n, 1)} %`;
/** The distance chip for a race's distance, else "custom". */
const distOf = (km: number): DistId => DISTANCES.find((d) => Math.abs(d.km - km) < 0.05)?.id ?? "custom";

/** /tools/pace. */
export function PaceCalculator() {
  const { user } = useAuth();
  const prefill = usePrefill(!!user);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      {user && <Link to="/tools" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">← {t("tools.title")}</Link>}
      <Head eyebrow={t("tools.title")} title={t("tools.pace")} intro={t("calc.intro")} />
      <PaceCalculatorForm prefill={prefill} />
      {!user && (
        <p className="px-1 text-sm text-muted-foreground">{t("calc.anon")} <a className="font-medium text-primary hover:underline" href="/api/auth/login">{t("calc.anonLink")}</a></p>
      )}
    </div>
  );
}

export interface PacePrefill { race: Race; predictedS: number | null }

/**
 * The calculator itself, with no sign-in or router of its own, so the portfolio's Fartlek page can show it live.
 * `prefill`: a signed-in runner's next race and its prediction, the starting values; null for a visitor.
 */
export function PaceCalculatorForm({ prefill }: { prefill: PacePrefill | null }) {
  const [f, setF] = useState<Form>(DEFAULT);
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const [filled, setFilled] = useState(false);
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    if (!prefill || filled) return;
    const s = prefill.race.goalSeconds!;
    set({ dist: distOf(prefill.race.distanceKm), customKm: String(prefill.race.distanceKm), mode: "time", h: String(Math.floor(s / 3600)), m: String(Math.floor((s % 3600) / 60)), s: String(s % 60) });
    setFilled(true);
  }, [prefill, filled]);

  const km = f.dist === "custom" ? Math.max(0.1, num(f.customKm)) : DISTANCES.find((d) => d.id === f.dist)!.km;
  const total = f.mode === "time" ? num(f.h) * 3600 + num(f.m) * 60 + num(f.s) : (num(f.pm) * 60 + num(f.ps)) * km;
  const plan = useMemo(() => pacePlan(total, km, f.neg / 100, f.split), [total, km, f.neg, f.split]);
  const rows = useMemo(() => splits(plan, f.neg > 0), [plan, f.neg]);
  const kmText = dec(km, 3);
  const valid = total > 0;
  const ms = (s: number) => (valid ? clock(s) : "–");

  const toMode = (mode: Form["mode"]) => {
    if (mode === f.mode) return;
    const r = Math.round(total), p = Math.round(plan.paceS);
    set(mode === "time" ? { mode, h: String(Math.floor(r / 3600)), m: String(Math.floor((r % 3600) / 60)), s: String(r % 60) } : { mode, pm: String(Math.floor(p / 60)), ps: String(p % 60) });
  };
  const box = "h-[52px] w-[72px] text-center text-[22px] font-bold tabular-nums";
  const timeField = (key: "h" | "m" | "s" | "pm" | "ps", label: string) => (
    <Field label={<span className="block text-xs font-normal text-muted-foreground">{label}</span>}>
      <Input type="number" inputMode="numeric" min={0} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} className={box} />
    </Field>
  );
  const colon = <span className="pb-3 font-bold" aria-hidden>:</span>;

  return (
    <div className="space-y-4">
      {filled && !cleared && prefill && (
        <div className="flex items-center gap-2.5 rounded-2xl bg-muted py-1 pl-3.5 pr-1 text-sm">
          <span className="size-2 shrink-0 rounded-full bg-signature" aria-hidden />
          <span className="min-w-0 flex-1">{t("calc.filled", { name: prefill.race.name, time: clock(prefill.race.goalSeconds!) })}</span>
          <button type="button" className="min-h-11 px-2 font-medium text-primary hover:underline" onClick={() => { setF(DEFAULT); setCleared(true); }}>{t("calc.clear")}</button>
        </div>
      )}

      <Card className="space-y-3">
        <CardTitle>{t("calc.distance")}</CardTitle>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("calc.distance")}>
          {[...DISTANCES.map((d) => ({ id: d.id as DistId, label: t(d.key) })), { id: "custom" as DistId, label: t("calc.dCustom") }].map((d) => (
            <button key={d.id} type="button" aria-pressed={f.dist === d.id} onClick={() => set({ dist: d.id })}
              className={cn("min-h-11 rounded-full border px-4 text-[15px] font-medium transition motion-safe:active:scale-[0.97]", f.dist === d.id ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-accent")}>
              {d.label}
            </button>
          ))}
        </div>
        {f.dist === "custom" && (
          <Field label={t("calc.customKm")} className="w-36">
            <Input type="number" inputMode="decimal" step="0.1" min={0.1} value={f.customKm} onChange={(e) => set({ customKm: e.target.value })} className="text-[17px] tabular-nums" />
          </Field>
        )}
      </Card>

      <Card className="space-y-4">
        <SegmentedControl className="w-full" value={f.mode} onChange={toMode} aria-label={t("calc.distance")}
          options={[{ value: "time", label: t("calc.knowTime") }, { value: "pace", label: t("calc.knowPace") }]} />
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{f.mode === "time" ? t("calc.goalTime") : t("calc.pacePerKm")}</legend>
          <div className="flex items-end gap-2">
            {f.mode === "time"
              ? <>{timeField("h", t("calc.h"))}{colon}{timeField("m", t("calc.m"))}{colon}{timeField("s", t("calc.s"))}</>
              : <>{timeField("pm", t("calc.m"))}{colon}{timeField("ps", t("calc.s"))}<span className="pb-3.5 text-[15px] text-muted-foreground">/km</span></>}
          </div>
        </fieldset>
        <div className="flex items-end justify-between gap-3 border-t border-border pt-4">
          <div>
            <div className="text-[13px] text-muted-foreground">{f.mode === "time" ? t("calc.paceNeeded") : t("calc.finish")}</div>
            <div className="text-[40px] leading-[44px] font-bold tracking-[-0.02em] tabular-nums" aria-live="polite">
              {f.mode === "time" ? ms(plan.paceS) : ms(total)}
              {f.mode === "time" && <span className="text-base font-medium tracking-normal text-muted-foreground"> /km</span>}
            </div>
          </div>
          {valid && <div className="text-right text-sm text-muted-foreground tabular-nums">{t("calc.kmh", { v: dec(3600 / plan.paceS) })}<br />{t("calc.perMile", { v: clock(plan.paceS * 1.609344) })}</div>}
        </div>
        {valid && (
          <p className="rounded-[14px] bg-muted px-3 py-2.5 text-sm tabular-nums">
            {f.mode === "time"
              ? t("calc.formulaTime", { time: clock(total), km: kmText, pace: clock(plan.paceS) })
              : t("calc.formulaPace", { pace: clock(plan.paceS), km: kmText, time: clock(total) })}
          </p>
        )}
      </Card>

      <Card className="space-y-3">
        <div>
          <CardTitle>{t("calc.plan")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("calc.planHint")}</p>
        </div>
        <div>
          <label htmlFor="calc-neg" className="flex justify-between text-[15px] font-medium">
            <span>{t("calc.neg")}</span><span className="tabular-nums text-accent-foreground">{f.neg > 0 ? pct(f.neg) : t("calc.even")}</span>
          </label>
          <input id="calc-neg" type="range" min={0} max={5} step={0.5} value={f.neg} onChange={(e) => set({ neg: Number(e.target.value) })} className="h-11 w-full accent-primary" />
          <div className="-mt-1.5 flex justify-between text-xs text-muted-foreground"><span>{t("calc.even")}</span><span>5 %</span></div>
        </div>
        {f.neg > 0 && (
          <SegmentedControl className="w-full" value={f.split} onChange={(split) => set({ split })} aria-label={t("calc.neg")}
            options={[{ value: "halves", label: t("calc.halves") }, { value: "progressive", label: t("calc.progressive") }]} />
        )}
        <div className="grid grid-cols-2 gap-2">
          {[[t("calc.half1"), plan.half1S, plan.half1PaceS], [t("calc.half2"), plan.half2S, plan.half2PaceS]].map(([label, time, pace]) => (
            <div key={label as string} className="rounded-[18px] bg-muted p-3">
              <div className="text-[13px] text-muted-foreground">{label}</div>
              <div className="text-[22px] font-bold tracking-[-0.02em] tabular-nums">{ms(time as number)}</div>
              <div className="text-sm text-muted-foreground tabular-nums">{ms(pace as number)} /km</div>
            </div>
          ))}
        </div>
        {f.neg > 0 && f.split === "progressive" && valid && (
          <p className="text-sm text-muted-foreground tabular-nums">{t("calc.startPace", { pace: clock(plan.startPaceS) })} → {t("calc.endPace", { pace: clock(plan.endPaceS) })}</p>
        )}
        <p className="text-sm text-muted-foreground">
          {f.neg === 0 || !valid
            ? t("calc.explainEven")
            : f.split === "halves"
              ? t("calc.explainHalves", { pct: pct(f.neg), sec: String(Math.round(plan.half1S - plan.half2S)), perKm: String(Math.round(plan.half1PaceS - plan.half2PaceS)) })
              : t("calc.explainProgressive", { start: clock(plan.startPaceS), end: clock(plan.endPaceS) })}
        </p>
      </Card>

      {valid && (
        <Card>
          <CardTitle>{t("calc.splits")}</CardTitle>
          <table className="w-full border-collapse text-[15px] tabular-nums">
            <thead>
              <tr className="text-left text-[13px] text-muted-foreground">
                <th className="py-1.5 font-medium">{t("calc.colKm")}</th>
                <th className="text-right font-medium">{t("calc.colPace")}</th>
                <th className="text-right font-medium">{t("calc.colTime")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.km} className={cn("border-t border-border", r.kind === "finish" && "font-bold", r.kind === "half" && "bg-muted")}>
                  <td className="py-2.5">{r.kind === "finish" ? t("calc.goal", { km: dec(r.km, 3) }) : r.kind === "half" ? t("calc.half", { km: dec(r.km, 3) }) : dec(r.km, 3)}</td>
                  <td className="text-right text-muted-foreground">{clock(r.paceS)}</td>
                  <td className="text-right">{clock(r.elapsedS)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {!cleared && prefill?.predictedS != null && valid && Math.abs(km - prefill.race.distanceKm) < 0.05 && <VsForm predictedS={prefill.predictedS} km={km} goalPaceS={plan.paceS} />}
    </div>
  );
}

/** The goal against today's prediction for the same race: the gap in s/km, never a verdict. */
function VsForm({ predictedS, km, goalPaceS }: { predictedS: number; km: number; goalPaceS: number }) {
  const predPace = predictedS / km;
  const gap = Math.round(predPace - goalPaceS);
  return (
    <Card className="space-y-2">
      <CardTitle>{t("calc.vsForm")}</CardTitle>
      <div className="flex gap-6">
        <div>
          <div className="text-[13px] text-muted-foreground">{t("calc.prediction")}</div>
          <div className="text-[22px] font-bold tabular-nums">{clock(predictedS)}</div>
          <div className="text-sm text-muted-foreground tabular-nums">{clock(predPace)} /km</div>
        </div>
        <div>
          <div className="text-[13px] text-muted-foreground">{t("calc.gap")}</div>
          <div className="text-[22px] font-bold tabular-nums">{Math.abs(gap)} s/km</div>
          <div className="text-sm text-muted-foreground">{gap >= 0 ? t("calc.faster") : t("calc.slower")}</div>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{t("calc.vsFormHint")}</p>
    </Card>
  );
}

/** A signed-in runner's next race with a goal time, and its prediction; null when there is none or nobody is signed in. */
export function usePrefill(signedIn: boolean): PacePrefill | null {
  const races = useApi<Race[]>(signedIn ? "/races" : null).data;
  const preds = useApi<{ today: string; predictions: RacePredictionData[] }>(signedIn ? "/races/predictions" : null).data;
  return useMemo(() => {
    if (!races || !preds) return null;
    const next = races
      .filter((r) => r.date >= preds.today && r.goalSeconds && r.resultSeconds == null)
      .sort((a, b) => (a.priority === b.priority ? a.date.localeCompare(b.date) : a.priority.localeCompare(b.priority)))[0];
    if (!next) return null;
    return { race: next, predictedS: preds.predictions.find((p) => p.raceId === next.id)?.current?.seconds ?? null };
  }, [races, preds]);
}
