import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, useAction, useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { BusyButton, Button, Card, ErrorText, Field, Input, Select, cn } from "../ui";
import { fmtDay } from "../bits";
import { t, WEEKDAY_SHORT } from "../i18n";
import { fmtClock } from "@/shared/format";
import { weekOrder } from "../weekdays";
import { addDays, todayIn, weekNumber, weekStartOf } from "@/shared/dates";
import { AWAY_KINDS, type AwayKind, type AwayPeriod } from "@/shared/away";
import type { ScenarioChange, ScenarioSummary } from "@/shared/compare";
import type { Race } from "@/shared/types";

/*
 * The scenario comparison (docs/decisions/fartlek-scenarios.md): the runner's own road to the race as now, beside the same road
 * with one change per column, played to race day by the simulator (POST /api/scenarios). "Välj det här" saves the change's
 * settings, never the simulated sessions.
 */

type Kind = "days" | "later" | "cap" | "noAway" | "away";
const KINDS: Kind[] = ["days", "later", "cap", "noAway", "away"];
interface Variant { id: number; kind: Kind; runDays: number[]; longRunDay: number; weeks: number; capKm: string; from: string; to: string; awayKind: AwayKind }
interface Result { start: string; race: { id: number; name: string; date: string; distanceKm: number; goalSeconds: number | null } | null; columns: { change: ScenarioChange | null; summary: ScenarioSummary }[] }

const MAX_VARIANTS = 3;
let nextId = 1;

export function Compare() {
  const { settings, setSettings } = useSettings();
  const fmt = useFmt();
  const [params] = useSearchParams();
  const today = todayIn(settings.timezone);
  const races = useApi<Race[]>("/races");
  const away = useApi<AwayPeriod[]>("/away");
  const asked = Number(params.get("race")) || null;
  const race = (races.data ?? []).find((r) => (asked ? r.id === asked : r.priority === "A" && r.date >= today)) ?? null;
  const nextMonday = weekStartOf(addDays(today, 7), "monday");
  const fresh = (kind: Kind): Variant => {
    // One more run day: the first free day in the week's order that isn't the day before the long run.
    const free = weekOrder(settings.weekStart).find((d) => !settings.runDays.includes(d) && (d + 1) % 7 !== settings.longRunDay);
    return {
      id: nextId++, kind, runDays: free != null ? [...settings.runDays, free] : [...settings.runDays], longRunDay: settings.longRunDay, weeks: 4,
      capKm: race?.peakKm ? String(Math.max(10, race.peakKm - 10)) : "60", from: nextMonday, to: addDays(nextMonday, 6), awayKind: "off",
    };
  };
  const [variants, setVariants] = useState<Variant[] | null>(null);
  const list = variants ?? [fresh("days")];
  const setList = (f: (v: Variant[]) => Variant[]) => setVariants(f(list));
  const [result, setResult] = useState<Result | null>(null);
  const [shown, setShown] = useState<Variant[]>([]);
  const run = useAction(async () => {
    const changes = list.map((v) => changeOf(v, away.data ?? [], fmt));
    setResult(await api<Result>("/scenarios", { body: { ...(race ? { raceId: race.id } : {}), changes } }));
    setShown(list);
  });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="space-y-1">
        <Link to="/plan" className="text-sm text-muted-foreground hover:underline">← {t("nav.plan")}</Link>
        <h1 className="text-2xl font-semibold">{t("cmp.title")}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {race ? t("cmp.intro", { race: `${race.name} (${fmtDay(race.date, { day: "numeric", month: "short", year: "numeric" })})` }) : races.data && t("cmp.noRace")}
        </p>
      </header>

      <div className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
        <Card className="flex flex-col justify-center gap-1 p-4">
          <div className="text-sm font-medium">{t("cmp.baseline")}</div>
          <p className="text-xs text-muted-foreground">
            {settings.runDays.length} {t("cmp.kind.days").toLowerCase()} · {t("cmp.longDay").toLowerCase()} {WEEKDAY_SHORT[settings.longRunDay]}
            {race?.peakKm ? ` · ${t("cmp.label.cap", { km: fmt.dist(race.peakKm, 0) })}` : ""}
            {away.data?.length ? ` · ${away.data.length} × ${t("away.title").toLowerCase()}` : ""}
          </p>
        </Card>
        {list.map((v) => (
          <VariantCard key={v.id} v={v} canRemove={list.length > 1} hasAway={!!away.data?.length}
            onChange={(next) => setList((l) => l.map((x) => (x.id === v.id ? next : x)))}
            onRemove={() => setList((l) => l.filter((x) => x.id !== v.id))} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <BusyButton busy={run.busy} busyLabel={`${t("cmp.run")}…`} onClick={() => run.run()}>{t("cmp.run")}</BusyButton>
        {list.length < MAX_VARIANTS && !run.busy && <Button variant="ghost" onClick={() => setList((l) => [...l, fresh("later")])}>+ {t("cmp.add")}</Button>}
        {run.busy && <span className="text-sm text-muted-foreground">{t("cmp.running")}</span>}
      </div>
      <ErrorText>{run.error && /already running/.test(run.error) ? t("cmp.busy") : run.error}</ErrorText>

      {result && <Results result={result} variants={shown} race={race} away={away.data ?? []}
        onChosen={() => { void away.reload(); void races.reload(); }}
        saveSettings={async (runDays, longRunDay) => setSettings(await api("/settings", { method: "PUT", body: { ...settings, runDays, longRunDay } }))} />}
    </div>
  );
}

/** The change a variant asks for, with its column label. */
function changeOf(v: Variant, away: AwayPeriod[], fmt: ReturnType<typeof useFmt>): ScenarioChange {
  switch (v.kind) {
    case "days": return { label: t("cmp.label.days", { n: v.runDays.length }), runDays: v.runDays, longRunDay: v.runDays.includes(v.longRunDay) ? v.longRunDay : undefined };
    case "later": return { label: t("cmp.label.later", { n: v.weeks }), startLater: v.weeks };
    case "cap": {
      const km = Number(v.capKm.replace(",", "."));
      return v.capKm.trim() && km > 0 ? { label: t("cmp.label.cap", { km: fmt.dist(km, 0) }), peakKm: km } : { label: t("cmp.label.noCap"), peakKm: null };
    }
    case "noAway": return { label: t("cmp.label.noAway"), awayRemove: away.flatMap((p) => (p.id != null ? [p.id] : [])) };
    case "away": return {
      label: t("cmp.label.away", { kind: t(`away.kind.${v.awayKind}`), from: fmtDay(v.from, { day: "numeric", month: "short" }), to: fmtDay(v.to, { day: "numeric", month: "short" }) }),
      awayAdd: [{ from: v.from, to: v.to, kind: v.awayKind, runs: null }],
    };
  }
}

function VariantCard({ v, canRemove, hasAway, onChange, onRemove }: { v: Variant; canRemove: boolean; hasAway: boolean; onChange: (v: Variant) => void; onRemove: () => void }) {
  const { settings } = useSettings();
  const fmt = useFmt();
  const set = (p: Partial<Variant>) => onChange({ ...v, ...p });
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-end gap-2">
        <Field label={t("cmp.kind")} className="flex-1">
          <Select value={v.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
            {KINDS.filter((k) => k !== "noAway" || hasAway).map((k) => <option key={k} value={k}>{t(`cmp.kind.${k}`)}</option>)}
          </Select>
        </Field>
        {canRemove && <Button variant="ghost" className="h-10 px-2" aria-label={t("cmp.remove")} onClick={onRemove}>✕</Button>}
      </div>
      {v.kind === "days" && (
        <>
          <div className="flex flex-wrap gap-1" role="group" aria-label={t("cmp.kind.days")}>
            {weekOrder(settings.weekStart).map((d) => {
              const on = v.runDays.includes(d);
              return (
                <button key={d} type="button" aria-pressed={on}
                  onClick={() => set({ runDays: on ? v.runDays.filter((x) => x !== d) : [...v.runDays, d] })}
                  className={cn("press h-8 min-w-10 rounded-md px-2 text-xs font-medium ring-1 ring-border ring-inset", on ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-accent")}>
                  {WEEKDAY_SHORT[d]}
                </button>
              );
            })}
          </div>
          <Field label={t("cmp.longDay")}>
            <Select value={v.longRunDay} onChange={(e) => set({ longRunDay: Number(e.target.value) })}>
              {v.runDays.map((d) => <option key={d} value={d}>{WEEKDAY_SHORT[d]}</option>)}
            </Select>
          </Field>
        </>
      )}
      {v.kind === "later" && (
        <Field label={t("cmp.weeksLater")}>
          <Select value={v.weeks} onChange={(e) => set({ weeks: Number(e.target.value) })}>
            {[1, 2, 3, 4, 6, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </Field>
      )}
      {v.kind === "cap" && (
        <Field label={t("cmp.capKm", { unit: fmt.unit })}>
          <Input inputMode="decimal" value={v.capKm} placeholder={t("cmp.noCap")} onChange={(e) => set({ capKm: e.target.value })} />
        </Field>
      )}
      {v.kind === "away" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("common.from")}><Input type="date" value={v.from} onChange={(e) => set({ from: e.target.value, to: e.target.value > v.to ? e.target.value : v.to })} /></Field>
            <Field label={t("common.to")}><Input type="date" value={v.to} min={v.from} onChange={(e) => set({ to: e.target.value })} /></Field>
          </div>
          <Select value={v.awayKind} aria-label={t("away.kind")} onChange={(e) => set({ awayKind: e.target.value as AwayKind })}>
            {AWAY_KINDS.map((k) => <option key={k} value={k}>{t(`away.kind.${k}`)}</option>)}
          </Select>
        </>
      )}
    </Card>
  );
}

function Results({ result, variants, race, away, onChosen, saveSettings }: {
  result: Result; variants: Variant[]; race: Race | null; away: AwayPeriod[]; onChosen: () => void; saveSettings: (runDays: number[], longRunDay: number) => Promise<void>;
}) {
  const fmt = useFmt();
  const cols = result.columns;
  const base = cols[0].summary;
  const top = Math.max(1, ...cols.flatMap((c) => c.summary.kmPerWeek));
  const goal = cols.find((c) => c.summary.prediction?.goalSeconds)?.summary.prediction?.goalSeconds ?? result.race?.goalSeconds ?? null;
  /** A number with its difference from "as now" beside it (variant columns only). */
  const num = (i: number, v: number | null, show: (n: number) => string, b: number | null, better: "up" | "down" | null = null, signed = false) => {
    if (v == null) return "–";
    const d = i > 0 && b != null ? Math.round((v - b) * 10) / 10 : 0;
    const good = better && d !== 0 ? (better === "up" ? d > 0 : d < 0) : null;
    return (
      <>
        <span className="tabular-nums">{signed && v > 0 ? "+" : v < 0 ? "−" : ""}{show(Math.abs(v))}</span>
        {i > 0 && d !== 0 && <span className={cn("ml-1 text-xs tabular-nums", good ? "text-success" : good === false ? "text-warning" : "text-muted-foreground")}>{d > 0 ? "+" : "−"}{show(Math.abs(d))}</span>}
      </>
    );
  };
  const rows: { key: string; label: string; cell: (s: ScenarioSummary, i: number) => React.ReactNode }[] = [
    { key: "pred", label: t("cmp.row.prediction"), cell: (s, i) => {
      const p = s.prediction;
      if (!p) return "–";
      const mid = (x: NonNullable<ScenarioSummary["prediction"]>) => (x.low + x.high) / 2;
      const d = i > 0 && base.prediction ? Math.round(mid(p) - mid(base.prediction)) : 0;
      return (
        <>
          <span className="tabular-nums">{p.low === p.high ? fmtClock(p.low) : `${fmtClock(p.low)}–${fmtClock(p.high)}`}</span>
          {d !== 0 && <span className={cn("ml-1 text-xs tabular-nums", d < 0 ? "text-success" : "text-warning")}>{d > 0 ? "+" : "−"}{mmss(Math.abs(d))}</span>}
        </>
      );
    } },
    { key: "form", label: t("cmp.row.form"), cell: (s, i) => num(i, s.raceForm, (n) => fmt.num(n), base.raceForm, "up", true) },
    { key: "total", label: t("cmp.row.total"), cell: (s, i) => num(i, s.totalKm, (n) => fmt.dist(n, 0), base.totalKm, "up") },
    { key: "peak", label: t("cmp.row.peak"), cell: (s, i) => num(i, s.peakWeekKm, (n) => fmt.dist(n, 1), base.peakWeekKm) },
    { key: "longest", label: t("cmp.row.longest"), cell: (s, i) => num(i, s.longestRunKm, (n) => fmt.dist(n, 1), base.longestRunKm, "up") },
    { key: "runs30", label: t("cmp.row.runs30"), cell: (s, i) => num(i, s.longRuns30, (n) => String(n), base.longRuns30, "up") },
    { key: "short", label: t("cmp.row.trackShort"), cell: (s, i) => num(i, s.trackShort.length, (n) => String(n), base.trackShort.length, "down") },
    { key: "lighter", label: t("cmp.row.lighter"), cell: (s) => <span className="tabular-nums">{s.lighterWeeks}</span> },
    { key: "quality", label: t("cmp.row.quality"), cell: (s, i) => num(i, s.twoQualityWeeks, (n) => String(n), base.twoQualityWeeks) },
    { key: "days", label: t("cmp.row.moreDays"), cell: (s) => (s.notes.some((n) => /asked for (another run day|doubles)/.test(n)) ? t("cmp.yes") : "–") },
  ];
  return (
    <section className="space-y-3">
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[40rem] table-fixed text-sm">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="w-48 px-4 py-3 font-medium text-muted-foreground" />
              {cols.map((c, i) => <th key={i} className="px-4 py-3 font-semibold">{i === 0 ? t("cmp.baseline") : c.change?.label}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border">
              <th className="px-4 py-2 text-left font-normal text-muted-foreground">{t("cmp.row.weeks")}</th>
              {cols.map((c, i) => <td key={i} className="px-4 py-2"><KmBars km={c.summary.kmPerWeek} top={top} start={result.start} startLater={c.change?.startLater ?? 0} /></td>)}
            </tr>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-border last:border-b-0">
                <th className="px-4 py-2 text-left font-normal text-muted-foreground">
                  {r.label}
                  {r.key === "pred" && goal != null && <span className="block text-xs">{t("cmp.row.goal", { time: fmtClock(goal) })}</span>}
                </th>
                {cols.map((c, i) => <td key={i} className="px-4 py-2">{r.cell(c.summary, i)}</td>)}
              </tr>
            ))}
            <tr>
              <td className="px-4 py-3" />
              <td className="px-4 py-3" />
              {cols.slice(1).map((c, i) => <td key={i} className="px-4 py-3 align-top"><Choose v={variants[i]} result={result} race={race} away={away} onChosen={onChosen} saveSettings={saveSettings} /></td>)}
            </tr>
          </tbody>
        </table>
      </Card>
      <p className="max-w-3xl text-xs text-muted-foreground">{t("cmp.caveat")}</p>
    </section>
  );
}

/** A difference in seconds as m:ss. */
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Km per week as thin bars on the same scale in every column; a later start leaves its first weeks empty. */
function KmBars({ km, top, start, startLater }: { km: number[]; top: number; start: string; startLater: number }) {
  const fmt = useFmt();
  const first = addDays(start, startLater * 7);
  return (
    <div className="flex h-12 items-end gap-0.5" role="img" aria-label={km.map((k) => fmt.dist(k, 0)).join(", ")}>
      {Array.from({ length: startLater }, (_, i) => <span key={`x${i}`} className="h-full flex-1" />)}
      {km.map((k, i) => (
        <span key={i} title={t("cmp.weekBar", { week: weekNumber(addDays(first, i * 7)), km: fmt.dist(k, 1) })}
          className="min-w-0 flex-1 rounded-t-[3px] bg-signature" style={{ height: `${Math.max(3, (k / top) * 100)}%` }} />
      ))}
    </div>
  );
}

/** Saves a column's change as the runner's own: settings, the race's cap, absence. A later start has nothing to save. */
function Choose({ v, result, race, away, onChosen, saveSettings }: {
  v: Variant | undefined; result: Result; race: Race | null; away: AwayPeriod[]; onChosen: () => void; saveSettings: (runDays: number[], longRunDay: number) => Promise<void>;
}) {
  const [done, setDone] = useState(false);
  const save = useAction(async () => {
    if (!v) return;
    if (v.kind === "days") await saveSettings([...v.runDays].sort((a, b) => a - b), v.runDays.includes(v.longRunDay) ? v.longRunDay : v.runDays.at(-1)!);
    if (v.kind === "cap" && race) {
      const km = Number(v.capKm.replace(",", "."));
      await api(`/races/${race.id}`, { method: "PUT", body: { name: race.name, date: race.date, distanceKm: race.distanceKm, goalSeconds: race.goalSeconds, priority: race.priority, peakKm: v.capKm.trim() && km > 0 ? km : null } });
    }
    if (v.kind === "noAway") for (const p of away) if (p.id != null) await api(`/away/${p.id}`, { method: "DELETE" });
    if (v.kind === "away") await api("/away", { body: { from: v.from, to: v.to, kind: v.awayKind } });
    setDone(true);
    onChosen();
  });
  const later = useMemo(() => (v?.kind === "later" ? weekNumber(addDays(result.start, v.weeks * 7)) : null), [v, result.start]);
  if (!v) return null;
  if (later != null) return <p className="text-xs text-muted-foreground">{t("cmp.laterHint", { week: later })}</p>;
  if (done) return <p className="text-xs text-success">{t("cmp.chosen")}</p>;
  return (
    <>
      <BusyButton variant="outline" className="h-8 px-3 text-xs" busy={save.busy} busyLabel={`${t("cmp.choose")}…`} onClick={() => save.run()}>{t("cmp.choose")}</BusyButton>
      <ErrorText>{save.error}</ErrorText>
    </>
  );
}
