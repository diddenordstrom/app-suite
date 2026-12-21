import { locale, t, tn } from "./i18n";
import { useApi } from "./http";
import { Card, CardTitle, Field, Input, SegmentedControl, cn } from "./ui";
import type { FuelPlan } from "@/shared/fuelcalc";
import type { BodyWeight } from "@/shared/types";
import {
  MIX_DEFAULT_KG, MIX_DEFAULT_TEMP_C, RATIO_DEFAULT, RATIO_MAX, RATIO_MIN, SODIUM_ORDER, msk, saltTsk, sodiumPlan, sugars, waterMl,
  type SodiumLevel, type SugarKind, type Vessel,
} from "@/shared/fuelmix";

/*
 * The homemade mix tab of the fuel calculator (docs/decisions/fartlek-calculators.md): salt from weight and
 * temperature, sugars and water for the grams the plan says to carry. Its state lives in the page above, so
 * switching tabs keeps it. A visitor makes no API calls; a signed-in runner gets the weight from Settings and, with
 * weather turned on, the race-day temperature.
 */

export interface MixState {
  /** What the runner typed; null while the value comes from Settings / the weather / the default. */
  kg: string | null;
  temp: string | null;
  level: SodiumLevel;
  sugar: SugarKind;
  ratio: number;
  vessel: Vessel;
}
export const MIX_DEFAULT: MixState = { kg: null, temp: null, level: "normal", sugar: "mf", ratio: RATIO_DEFAULT, vessel: "gel" };

interface RaceWeather { weather: { tempC: number; dewC: number | null; source: "forecast" | "lastYear"; city: string; date: string } | null; reason?: string; race?: string }

const SOURCES = { rowlands: "https://pubmed.ncbi.nlm.nih.gov/26373645/", obrien: "https://pubmed.ncbi.nlm.nih.gov/21071509/" };
const sv = locale.startsWith("sv");
const dec = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 1, useGrouping: false });
const pad = (n: number) => String(n).padStart(2, "0");
const hm = (s: number) => { const r = Math.round(Math.abs(s) / 60); return `${Math.floor(r / 60)}:${pad(r % 60)}`; };
/** A number typed with a comma or a point; null when empty or not a number. */
const parse = (s: string): number | null => { const n = Number(s.trim().replace(",", ".")); return s.trim() !== "" && Number.isFinite(n) ? n : null; };
/** "15:e" in Swedish, 15 in English: for "every 15th minute". */
const every = (m: number) => (sv ? `${m}:${(m % 10 === 1 || m % 10 === 2) && m % 100 !== 11 && m % 100 !== 12 ? "a" : "e"}` : String(m));
const FRACTIONS: Record<number, string> = { 0.25: "¼", 0.5: "½", 0.75: "¾", 1: "1", 1.5: "1½", 2: "2" };
const tsk = (v: number) => t("mix.tsk", { n: Math.abs(v - 1 / 3) < 1e-9 ? "⅓" : FRACTIONS[v] ?? dec(v) });

const BTN = "min-h-11 self-start text-sm font-medium text-primary hover:underline";

export function MixTab({ signedIn, race, plan, totalS, cups, carry, state, set }: {
  signedIn: boolean; race: { id: number; name: string } | null; plan: FuelPlan; totalS: number; cups: number; carry: "gel" | "flask" | "mix";
  state: MixState; set: (p: Partial<MixState>) => void;
}) {
  const weights = useApi<BodyWeight[]>(signedIn ? "/weights" : null).data;
  const weatherAnswer = useApi<RaceWeather>(signedIn && race ? `/fuel/weather?raceId=${race.id}` : null).data;
  const w = weatherAnswer?.weather ?? null;

  const settingsKg = weights?.length ? weights[weights.length - 1].kg : null;
  const homeKg = settingsKg ?? MIX_DEFAULT_KG;
  const homeTemp = w ? Math.round(w.tempC) : MIX_DEFAULT_TEMP_C;
  const kgText = state.kg ?? String(homeKg);
  const tempText = state.temp ?? String(homeTemp);
  const kg = parse(kgText) != null && parse(kgText)! > 0 ? parse(kgText)! : homeKg;
  const tempC = parse(tempText) ?? homeTemp;

  const na = sodiumPlan({ kg, tempC, level: state.level, hours: totalS / 3600, cups });
  const carbs = Math.round(plan.carriedG);

  const kgLine = state.kg != null ? t("mix.kgOwn") : !signedIn ? t("mix.kgAnon", { kg: String(MIX_DEFAULT_KG) }) : settingsKg != null ? t("mix.kgSettings") : t("mix.kgNone", { kg: String(MIX_DEFAULT_KG) });
  const tempLine = state.temp != null ? t("mix.tempOwn")
    : w ? (w.source === "forecast" ? t("mix.tempForecast", { t: String(homeTemp) }) : t("mix.tempLastYear", { race: weatherAnswer?.race ?? race?.name ?? "", t: String(homeTemp) }))
      : signedIn ? t("mix.tempType") : t("mix.tempAnon", { t: String(MIX_DEFAULT_TEMP_C) });
  const kgBack = state.kg != null && state.kg !== String(homeKg) ? (settingsKg != null ? t("mix.kgBack") : t("mix.kgBackDefault", { kg: String(MIX_DEFAULT_KG) })) : null;
  const tempBack = state.temp != null && state.temp !== String(homeTemp) ? (w ? (w.source === "forecast" ? t("mix.tempBackForecast") : t("mix.tempBackLastYear")) : t("mix.tempBackDefault", { t: String(MIX_DEFAULT_TEMP_C) })) : null;

  const levelLabel = { none: t("mix.lvNone"), less: t("mix.lvLess"), normal: t("mix.lvNormal"), more: t("mix.lvMore") };
  const levels = SODIUM_ORDER.map((v) => ({ value: v, label: levelLabel[v] }));

  const mf = state.sugar === "mf";
  const list = sugars(carbs, state.sugar, state.ratio);
  const ing = (id: (typeof list)[number]["id"]) => id === "maltodextrin" ? t("mix.maltodextrin") : id === "fructose" ? t("mix.fructose") : t("mix.tableSugar");
  const water = waterMl(carbs, state.vessel);
  const tskSalt = saltTsk(na.saltG);
  // About 0.63 ml of volume per gram of sugar once dissolved.
  const flaskDl = Math.max(1, Math.round((water + carbs * 0.63) / 50) / 2);

  const times = plan.items.filter((i) => i.kind !== "pre" && i.kind !== "station").map((i) => i.atS);
  const n = times.length;
  const m = n > 1 ? Math.max(1, Math.round((times[n - 1] - times[0]) / (n - 1) / 60)) : 0;
  const a = hm(times[0] ?? 0), b = hm(times[n - 1] ?? 0);
  const asGels = carry === "gel" && n >= 2 && n <= 3 ? ` ${t("mix.asGels", { n: n === 2 ? (sv ? "1 och 2" : "1 and 2") : "1–3" })}` : "";
  const take = state.vessel === "drink" ? (n > 1 ? t("mix.sipsDrink", { m: every(m), a }) : t("mix.sipsOne", { a }))
    : n <= 1 ? t("mix.takeOne", { a }) : n === 2 ? t("mix.takeTwo", { a, b: hm(times[1]) }) + asGels
      : n === 3 ? t("mix.takeMany", { n: "3", times: times.map(hm).join(", ") }) + asGels : t("mix.sips", { m: every(m), a, b });

  const row = "flex justify-between gap-3 border-b border-border py-2";
  const val = "whitespace-nowrap font-semibold";
  const th = "py-1.5 font-medium";

  return (
    <div className="space-y-4">
      <p className="text-[15px] text-muted-foreground">{t("mix.intro")}</p>

      <Card className="space-y-3.5">
        <CardTitle>{t("mix.you")}</CardTitle>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t("mix.kg")}><Input type="number" inputMode="decimal" min={30} step="0.5" value={kgText} onChange={(e) => set({ kg: e.target.value })} className="text-[17px] tabular-nums" /></Field>
          <Field label={t("mix.temp")}><Input type="number" inputMode="decimal" step="1" value={tempText} onChange={(e) => set({ temp: e.target.value })} className="text-[17px] tabular-nums" /></Field>
        </div>
        <div className="space-y-1 text-[13px] leading-[18px] text-muted-foreground"><p>{kgLine}</p><p>{tempLine}</p></div>
        {kgBack && <button type="button" className={BTN} onClick={() => set({ kg: null })}>{kgBack}</button>}
        {tempBack && <button type="button" className={BTN} onClick={() => set({ temp: null })}>{tempBack}</button>}
      </Card>

      <Card className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <CardTitle>{t("mix.salt")}</CardTitle>
          <span className="text-[28px] font-bold tracking-[-0.02em] tabular-nums" aria-live="polite">{na.targetH}<span className="text-[15px] font-medium tracking-normal text-muted-foreground">{t("mix.naH")}</span></span>
        </div>
        <SegmentedControl className="w-full" value={state.level} onChange={(level) => set({ level })} aria-label={t("mix.level")} options={levels} />
        <div className="text-sm tabular-nums">
          <div className={row}><span className="text-muted-foreground">{t("mix.rowSweat", { kg: dec(kg), ml: String(na.mlPerKgH), t: dec(tempC) })}</span><span className={val}>{dec(na.sweatL)} l/h</span></div>
          <div className={row}><span className="text-muted-foreground">{t("mix.rowLoss", { conc: String(na.concMgL) })}</span><span className={val}>{na.lossH} mg/h</span></div>
          <div className={row}><span className="text-muted-foreground">{t("mix.rowHalf", { time: hm(totalS) })}</span><span className={val}>{na.total} mg</span></div>
          {na.courseMg > 0 && <div className={row}><span className="text-muted-foreground">{tn("mix.rowCourse", cups)}</span><span className={val}>−{na.courseMg} mg</span></div>}
          <div className="flex justify-between gap-3 py-2 font-bold"><span>{t("mix.rowMix")}</span><span className="whitespace-nowrap">{na.mixMg} mg</span></div>
        </div>
        <p className="rounded-[14px] bg-muted px-3 py-2.5 text-[13px] leading-[18px]">{t("mix.saltNote")}</p>
      </Card>

      {carbs <= 0 ? (
        <Card><p className="text-sm text-muted-foreground">{t("mix.noCarry")}</p></Card>
      ) : (
        <Card className="space-y-3">
          <div>
            <div className="text-[13px] text-muted-foreground">{t("mix.recipe")}</div>
            <div className="text-[34px] leading-[38px] font-bold tracking-[-0.02em] tabular-nums">{carbs}<span className="text-[15px] font-medium tracking-normal text-muted-foreground">{t("mix.carbs")}</span></div>
          </div>
          <SegmentedControl className="w-full" value={state.vessel} onChange={(vessel) => set({ vessel })} aria-label={t("mix.consistency")}
            options={[{ value: "gel", label: t("mix.gel") }, { value: "drink", label: t("mix.drink") }]} />
          <div className="space-y-2">
            <div className="text-sm font-medium">{t("mix.sugar")}</div>
            <SegmentedControl className="w-full" value={state.sugar} onChange={(sugar) => set({ sugar })} aria-label={t("mix.sugar")}
              options={[{ value: "mf", label: t("mix.mf") }, { value: "sugar", label: t("mix.table") }]} />
          </div>
          {mf && (
            <div className="space-y-0.5">
              <div className="flex items-baseline justify-between"><label htmlFor="mix-ratio" className="text-sm font-medium">{t("mix.ratio")}</label><span className="text-xl font-bold tabular-nums">1 : {dec(state.ratio)}</span></div>
              <input id="mix-ratio" type="range" min={RATIO_MIN} max={RATIO_MAX} step={0.1} value={state.ratio} onChange={(e) => set({ ratio: Math.round(Number(e.target.value) * 10) / 10 })} className="h-11 w-full accent-primary" />
              <div className="flex justify-between text-xs text-muted-foreground"><span>{t("mix.ratioClassic")}</span><span>{t("mix.ratioEven")}</span></div>
              {state.ratio !== RATIO_DEFAULT && <button type="button" className={BTN} onClick={() => set({ ratio: RATIO_DEFAULT })}>{t("mix.ratioBack", { r: dec(RATIO_DEFAULT) })}</button>}
            </div>
          )}
          <table className="w-full border-collapse text-[15px] tabular-nums">
            <thead>
              <tr className="text-left text-[13px] text-muted-foreground"><th className={th}>{t("mix.colIng")}</th><th className="font-medium">{t("mix.colAbout")}</th><th className="text-right font-medium">{t("mix.colAmount")}</th></tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id} className="border-t border-border"><td className="py-2.5">{ing(i.id)}</td><td className="text-muted-foreground">{t("mix.msk", { n: dec(i.msk) })}</td><td className="text-right">{i.g} g</td></tr>
              ))}
              <tr className="border-t border-border"><td className="py-2.5">{t("mix.saltName")}</td><td className="text-muted-foreground">{tskSalt == null ? "–" : tsk(tskSalt)}</td><td className="text-right">{dec(na.saltG)} g</td></tr>
              <tr className="border-t border-border"><td className="py-2.5">{t("mix.water")}</td><td className="text-muted-foreground">{state.vessel === "drink" ? t("mix.dl", { n: "5" }) : t("mix.msk", { n: dec(msk(water, 15)) })}</td><td className="text-right">{water} ml</td></tr>
              <tr className={cn("border-t border-border text-muted-foreground")}><td className="py-2.5">{t("mix.lemon")}</td><td>{t("mix.tsk", { n: "1" })}</td><td className="text-right">5 ml</td></tr>
            </tbody>
          </table>
          <div className="space-y-1.5 rounded-[14px] bg-muted px-3 py-2.5 text-[13px] leading-[18px]">
            <p>{mf ? t("mix.sugarWhyMf", { malto: String(list[0].g), fruct: String(list[1].g), r: dec(state.ratio) }) : t("mix.sugarWhyTable")} {na.mixMg > 0 ? t("mix.saltWhy", { g: dec(na.saltG), mg: String(na.mixMg) }) : t("mix.saltWhyNone")}</p>
            <p>{t("mix.twoSugars")}</p>
            <p>{t("mix.readMore")}{" "}
              <a className="font-medium text-primary hover:underline" href={SOURCES.rowlands} target="_blank" rel="noreferrer">{t("mix.linkRowlands")}</a> ·{" "}
              <a className="font-medium text-primary hover:underline" href={SOURCES.obrien} target="_blank" rel="noreferrer">{t("mix.linkObrien")}</a></p>
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-[15px] leading-[21px]">
            <li>{t("mix.step1")}</li>
            <li>{t("mix.step2", { vessel: state.vessel === "drink" ? t("mix.vesselDrink") : t("mix.vesselGel", { dl: dec(flaskDl) }) })}</li>
            <li>{take}</li>
          </ol>
          <p className="text-[13px] leading-[18px] text-muted-foreground">{t("mix.tryFirst")}</p>
        </Card>
      )}
    </div>
  );
}
