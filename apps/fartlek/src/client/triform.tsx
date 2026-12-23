import { legRate, parseLegTime, parseTransition, presetOf, TRI_LEGS, TRI_PRESETS, triTotal, type TriLeg } from "../shared/trirace";
import { fmtClock } from "../shared/format";
import type { Race, RaceLegs } from "../shared/types";
import { t } from "./i18n";
import { useFmt } from "./prefs";
import { sportName } from "./sport";
import { Button, Field, Input } from "./ui";

/** What the triathlon fields hold, as typed. */
export interface TriDraft { m: Record<TriLeg, string>; goal: Record<TriLeg, string>; result: Record<TriLeg, string>; t1: string; t2: string; r1: string; r2: string }

const clock = (s: number | null | undefined) => (s == null ? "" : fmtClock(s));
const each = <T,>(f: (k: TriLeg) => T) => ({ swim: f("swim"), bike: f("bike"), run: f("run") });

/** The draft, and the legs it means: the distances as shown map back to the exact metres behind them. */
export function useTriDraft(race: Race | null) {
  const fmt = useFmt();
  const shown = (k: TriLeg, m: number) => String(k === "swim" ? m : Math.round(fmt.distNum(m / 1000) * 100) / 100);
  const stored = race?.legs ?? null;
  const start = stored ?? { ...each((k) => ({ m: TRI_PRESETS[1][k] as number, goalS: null })), t1: null, t2: null, results: null };
  const initial: TriDraft = {
    m: each((k) => shown(k, start[k].m)), goal: each((k) => clock(start[k].goalS)), result: each((k) => clock(start.results?.[k])),
    t1: clock(start.t1), t2: clock(start.t2), r1: clock(start.results?.t1), r2: clock(start.results?.t2),
  };
  const metres = (k: TriLeg, text: string): number | null => {
    const known = [...(stored ? [stored[k].m] : []), ...TRI_PRESETS.map((p) => p[k])].find((m) => shown(k, m) === text.trim());
    if (known) return known;
    const n = Number(text.replace(",", "."));
    return n > 0 ? Math.round(k === "swim" ? n : fmt.fromUser(n) * 1000) : null;
  };
  /** The legs to send; throws what to tell the runner when something can't be read. */
  const read = (d: TriDraft, withResults: boolean): RaceLegs => {
    const time = (text: string, parsed: number | null, message = t("rr.timeFormat")) => {
      if (!text.trim()) return null;
      if (parsed == null) throw new Error(message);
      return parsed;
    };
    const legs = each((k) => {
      const m = metres(k, d.m[k]);
      if (m == null) throw new Error(t("tri.races.distances"));
      return { m, goalS: time(d.goal[k], parseLegTime(d.goal[k], k, m), t("races.goalFormat")) };
    });
    const results = withResults
      ? { ...each((k) => time(d.result[k], parseLegTime(d.result[k], k, legs[k].m))), t1: time(d.r1, parseTransition(d.r1)), t2: time(d.r2, parseTransition(d.r2)) }
      : stored?.results ?? null;
    return { ...legs, t1: time(d.t1, parseTransition(d.t1)), t2: time(d.t2, parseTransition(d.t2)), results };
  };
  /** The sum of what is typed, once all three legs are there. */
  const total = (d: TriDraft, of: "goal" | "result"): number | null => {
    const v = each((k) => parseLegTime(d[of][k], k, metres(k, d.m[k]) ?? 0));
    return triTotal(v, parseTransition(of === "goal" ? d.t1 : d.r1), parseTransition(of === "goal" ? d.t2 : d.r2));
  };
  return { initial, metres, read, total };
}

/** Distances, goals and (on or after the day) results, leg by leg, with what each time means. */
export function TriFields({ draft, set, api, hasResult }: { draft: TriDraft; set: (d: TriDraft) => void; api: ReturnType<typeof useTriDraft>; hasResult: boolean }) {
  const fmt = useFmt();
  const sizes = each((k) => ({ m: api.metres(k, draft.m[k]) ?? 0 }));
  const preset = presetOf(each((k) => ({ ...sizes[k], goalS: null })));
  const rate = (k: TriLeg, text: string) => {
    const m = sizes[k].m, s = m ? parseLegTime(text, k, m) : null;
    if (!s) return undefined;
    const r = legRate(k, m, s);
    return k === "swim" ? fmt.pace100(r) : k === "run" ? fmt.pace(r) : `${fmt.num(fmt.distNum(r))} ${fmt.unit}/h`;
  };
  const input = (label: string, value: string, change: (v: string) => void, hint?: string, mode: "decimal" | "text" = "text") => (
    <Field label={label} hint={hint}><Input inputMode={mode === "decimal" ? "decimal" : undefined} value={value} onChange={(e) => change(e.target.value)} className="tabular-nums" /></Field>
  );
  const rows = (of: "goal" | "result") => (
    <>
      {TRI_LEGS.map((k) => (
        <div key={k} className="min-w-0">
          {input(t(of === "goal" ? "tri.races.legGoal" : "tri.races.legResult", { sport: sportName(k) }), draft[of][k], (v) => set({ ...draft, [of]: { ...draft[of], [k]: v } }), rate(k, draft[of][k]))}
        </div>
      ))}
      {input(t(of === "goal" ? "tri.races.t1" : "tri.races.t1Result"), of === "goal" ? draft.t1 : draft.r1, (v) => set({ ...draft, [of === "goal" ? "t1" : "r1"]: v }), t("tri.races.example", { v: "1:30" }))}
      {input(t(of === "goal" ? "tri.races.t2" : "tri.races.t2Result"), of === "goal" ? draft.t2 : draft.r2, (v) => set({ ...draft, [of === "goal" ? "t2" : "r2"]: v }), t("tri.races.example", { v: "1:00" }))}
    </>
  );
  return (
    <div className="space-y-3">
      <div role="group" aria-label={t("tri.races.distance")} className="flex flex-wrap gap-1">
        {TRI_PRESETS.map((p) => (
          <Button key={p.key} variant={preset?.key === p.key ? undefined : "outline"} aria-pressed={preset?.key === p.key} className="h-11 px-3 text-sm"
            onClick={() => set({ ...draft, m: each((k) => String(k === "swim" ? p[k] : Math.round(fmt.distNum(p[k] / 1000) * 100) / 100)) })}>{t(`tri.races.${p.key}`)}</Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {TRI_LEGS.map((k) => (
          <div key={k} className="min-w-0">
            {input(k === "swim" ? t("tri.races.legM", { sport: sportName(k) }) : t("tri.races.legUnit", { sport: sportName(k), unit: fmt.unit }), draft.m[k], (v) => set({ ...draft, m: { ...draft.m, [k]: v } }), undefined, "decimal")}
          </div>
        ))}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">{t("tri.races.goals")}</legend>
        <p className="text-xs text-muted-foreground">{t("tri.races.goalsHint")}</p>
        <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">{rows("goal")}</div>
      </fieldset>
      {hasResult && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">{t("tri.races.results")}</legend>
          <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3">{rows("result")}</div>
        </fieldset>
      )}
    </div>
  );
}
