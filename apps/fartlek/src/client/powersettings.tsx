import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { api, useAction, useApi } from "./http";
import { useFmt } from "./prefs";
import { useSave } from "./usesave";
import { Badge, BusyButton, Button, Card, CardTitle, ErrorText, Field, Input, SegmentedControl } from "./ui";
import { fmtDay } from "./bits";
import { locale, t } from "./i18n";
import { todayIn } from "@/shared/dates";
import { fmtNum, parsePace } from "@/shared/format";
import { parseClock } from "@/shared/criticalspeed";
import { INTENSITY_ZONE_SHARES } from "@/shared/zones";
import { paceZonesFromThreshold } from "@/shared/pacezones";
import { powerZonesFromCp, type DatedPowerEffort, type ResolvedCp } from "@/shared/power";
import { thresholdOn } from "@/shared/threshold";
import type { LoadBasis, PowerSettings, PowerSource, PowerZoneBounds, Threshold } from "@/shared/types";

const pct = (n: number) => Math.round(n * 100);
const ZONE_NAMES = ["pz.zone1", "pz.zone2", "pz.zone3", "pz.zone4", "pz.zone5"] as const;
const num = (n: number, digits = 0) => fmtNum(n, 0, digits, locale);

/** The five zones as rows: colour, name, range and, when the bounds come from a share, that share. */
function ZoneRows({ ranges, shares }: { ranges: string[]; shares?: boolean }) {
  const S = INTENSITY_ZONE_SHARES;
  const share = (i: number) =>
    i === 0 ? t("pz.shareLow", { a: pct(S[0]) }) : i === 4 ? t("pz.shareHigh", { a: pct(S[3]) }) : t("pz.shareMid", { a: pct(S[i - 1]), b: pct(S[i]) });
  return (
    <ul className="divide-y divide-border text-sm" aria-label={t("pz.title")}>
      {ranges.map((range, i) => (
        <li key={i} className="flex items-center gap-2 py-1.5">
          <span aria-hidden className="size-3 shrink-0 rounded-sm" style={{ background: `var(--zone-${i + 1})` }} />
          <span className="w-32 shrink-0 font-medium">{`Z${i + 1} ${t(ZONE_NAMES[i])}`}</span>
          <span className="min-w-0 flex-1 tabular-nums">{range}</span>
          {shares && <span className="hidden text-xs text-muted-foreground sm:inline">{share(i)}</span>}
        </li>
      ))}
    </ul>
  );
}

/** A pace without its unit (`4:33`), for the fields and the ranges. */
const bare = (pace: string) => pace.split("/")[0];

/**
 * Pace zones (docs/decisions/fartlek-pace-power-zones.md): mirrors the heart-rate card. Empty fields mean automatic, from the
 * threshold pace valid on each run's date; the buttons fill or clear them.
 */
export function PaceZonesCard() {
  const fmt = useFmt();
  const { settings, save, busy, error, saved } = useSave();
  const thresholds = useApi<Threshold[]>("/thresholds");
  const thr = thresholdOn(thresholds.data ?? [], todayIn(settings.timezone))?.paceSecPerKm ?? null;
  const [fields, setFields] = useState<string[]>(["", "", "", ""]);
  const [filled, setFilled] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  const show = (b: readonly number[]) => b.map((p) => bare(fmt.pace(p)));
  useEffect(() => { setFields(settings.paceZones ? show(settings.paceZones) : ["", "", "", ""]); setFilled(null); setInvalid(false); }, [settings.paceZones, settings.units]); // eslint-disable-line react-hooks/exhaustive-deps
  const bounds = settings.paceZones ?? (thr ? paceZonesFromThreshold(thr) : null);
  const ranges = bounds && [
    t("pz.slowerThan", { pace: fmt.pace(bounds[0]) }),
    ...[0, 1, 2].map((i) => t("pz.between", { from: bare(fmt.pace(bounds[i + 1])), to: fmt.pace(bounds[i]) })),
    t("pz.fasterThan", { pace: fmt.pace(bounds[3]) }),
  ];
  const onSave = () => {
    if (fields.every((f) => f.trim() === "")) { setInvalid(false); void save({ ...settings, paceZones: null }); return; }
    const parsed = fields.map((f) => parsePace(f, fmt.units));
    const ok = parsed.every((p) => p != null) && parsed.every((p, i) => i === 0 || p! < parsed[i - 1]!);
    setInvalid(!ok);
    if (ok) void save({ ...settings, paceZones: parsed.map((p) => Math.round(p!)) as [number, number, number, number] });
  };
  return (
    <Card id="pace-zones" className="space-y-3">
      <CardTitle>{t("pz.title")}</CardTitle>
      <div>
        <p className="mb-2 text-xs text-muted-foreground">{t("pz.hint")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {fields.map((z, i) => (
            <Field key={i} label={t("pz.zoneSlower", { n: i + 1 })}>
              <Input value={z} placeholder={bounds ? bare(fmt.pace(bounds[i])) : "5:08"} onChange={(e) => setFields(fields.map((x, j) => (j === i ? e.target.value : x)))} />
            </Field>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <Button variant="outline" className="h-8 text-xs" disabled={!thr} onClick={() => { if (thr) { setFields(show(paceZonesFromThreshold(thr))); setFilled(thr); } }}>{t("pz.fromThreshold")}</Button>
          {/* Clears and saves in one go, like "Använd klockans zoner" does for heart rate. */}
          {(settings.paceZones || fields.some((z) => z.trim())) && (
            <Button variant="ghost" className="h-8 text-xs" disabled={busy} onClick={() => { setFields(["", "", "", ""]); setFilled(null); setInvalid(false); void save({ ...settings, paceZones: null }); }}>{t("pz.useAuto")}</Button>
          )}
        </div>
        {filled != null && <p role="status" className="mt-1 text-xs font-medium text-foreground">{t("pz.filled", { pace: fmt.pace(filled) })}</p>}
      </div>
      {ranges && <ZoneRows ranges={ranges} shares={!settings.paceZones} />}
      <p className="text-xs text-muted-foreground">{t("pz.model")}</p>
      <p className="text-xs text-muted-foreground">
        {settings.paceZones ? t("pz.usingOwn") : thr ? t("pz.usingAuto", { pace: fmt.pace(thr) }) : t("pz.noThreshold")}
      </p>
      <div className="flex items-center gap-3">
        <BusyButton busy={busy} onClick={onSave}>{t("common.save")}</BusyButton>
        {saved && <Badge tone="success">{t("common.saved")}</Badge>}
      </div>
      <ErrorText>{invalid ? t("pz.invalid") : error}</ErrorText>
    </Card>
  );
}

interface CpTestRow { id: number; date: string; kind: "trials" | "three_min"; cp: number; wPrimeJ: number }
interface FormNow { date: string; ctl: number; atl: number; tsb: number; formPct: number }
interface PowerData {
  runs: number;
  pending: number;
  settings: PowerSettings;
  cp: (ResolvedCp & { wPerKg: number | null }) | null;
  auto: { cp: number; wPrimeJ: number; r2: number | null; newest: string; efforts: DatedPowerEffort[] } | null;
  kg: number | null;
  zones: { bounds: PowerZoneBounds; auto: boolean; cp: number | null } | null;
  tests: CpTestRow[];
  loadPreview: { basis: LoadBasis; pace: FormNow | null; power: FormNow | null };
}

const minutes = (s: number) => `${Math.round(s / 60)} min`;
const kj = (j: number) => num(j / 1000, 1);

/**
 * The "Effekt" section (docs/decisions/fartlek-pace-power-zones.md), shown only when a run has power: critical power with the
 * efforts it comes from, power zones, what load is counted on, and watts per kilo. Everything is optional.
 */
export function PowerSection() {
  const { data, reload } = useApi<PowerData>("/power");
  if (!data) return null;
  return (
    <>
      <p className="text-sm text-muted-foreground">{t("pw.intro")}</p>
      <CriticalPowerCard data={data} reload={reload} />
      <PowerZonesCard data={data} reload={reload} />
      <LoadBasisCard data={data} reload={reload} />
      <PerKgCard reload={reload} />
      <p className="px-1 text-xs text-muted-foreground">{t("pw.note")}</p>
    </>
  );
}

function CriticalPowerCard({ data, reload }: { data: PowerData; reload: () => void }) {
  const { settings, save, error } = useSave();
  const p = settings.power;
  const setSource = async (source: PowerSource) => { if (await save({ ...settings, power: { ...p, source } })) reload(); };
  const cp = data.cp;
  return (
    <Card id="critical-power" className="space-y-3">
      <CardTitle>{t("pw.cp.title")}</CardTitle>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {cp ? (
          <>
            <span className="font-display text-3xl tabular-nums">{cp.cp} W</span>
            {cp.wPerKg != null && <span className="text-sm tabular-nums">{t("pw.cp.perKg", { v: num(cp.wPerKg, 2) })}</span>}
            {cp.wPrimeJ != null && <span className="text-sm tabular-nums text-muted-foreground">{t("pw.cp.wPrime", { kj: kj(cp.wPrimeJ) })}</span>}
          </>
        ) : <span className="text-sm text-muted-foreground">{t(`pw.cp.none.${p.source}`)}</span>}
      </div>
      <div className="space-y-1">
        <div className="text-xs font-medium text-muted-foreground">{t("pw.cp.source")}</div>
        <SegmentedControl<PowerSource> value={p.source} onChange={(v) => void setSource(v)} aria-label={t("pw.cp.source")}
          options={(["auto", "test", "manual"] as const).map((v) => ({ value: v, label: t(`pw.cp.src.${v}`) }))} />
      </div>
      <p className="font-mono text-xs text-muted-foreground">{t("pw.cp.formula")}</p>
      <p className="text-xs text-muted-foreground">{t("pw.cp.model")}</p>
      {p.source === "auto" && cp && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t("pw.cp.fromRuns")}{cp.r2 != null ? ` ${t("pw.cp.fit", { r2: num(cp.r2, 2) })}` : ""}</p>
          <ul className="divide-y divide-border text-sm">
            {cp.efforts.map((e) => (
              <li key={e.durationS} className="flex items-center justify-between py-1.5">
                <span className="tabular-nums">{t("pw.cp.effort", { dur: minutes(e.durationS), w: Math.round(e.watts) })}</span>
                <Link to={`/activities/${encodeURIComponent(e.activityId)}`} className="text-sm text-primary underline">{fmtDay(e.date, { day: "numeric", month: "short", year: "numeric" })}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {p.source !== "auto" && data.auto && <p className="text-xs text-muted-foreground">{t("pw.cp.autoBeside", { w: data.auto.cp })}</p>}
      {p.source === "test" && cp?.date && <p className="text-xs text-muted-foreground">{t("pw.cp.testOn", { date: fmtDay(cp.date, { day: "numeric", month: "short", year: "numeric" }) })}</p>}
      {p.source === "manual" && cp && <p className="text-xs text-muted-foreground">{t("pw.cp.own")}</p>}
      {p.source === "test" && <CpTests tests={data.tests} reload={reload} />}
      {p.source === "manual" && <ManualCp p={p} reload={reload} />}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function ManualCp({ p, reload }: { p: PowerSettings; reload: () => void }) {
  const { settings, save, busy, error, saved } = useSave();
  const [cp, setCp] = useState(p.manualCp?.toString() ?? "");
  const [w, setW] = useState(p.manualWPrime != null ? kj(p.manualWPrime) : "");
  const [bad, setBad] = useState(false);
  const parse = (s: string) => Number(s.trim().replace(",", "."));
  const onSave = async () => {
    const v = cp.trim() === "" ? null : Math.round(parse(cp));
    const wp = w.trim() === "" ? null : Math.round(parse(w) * 1000);
    if ((v != null && !(v >= 60 && v <= 700)) || (wp != null && !(wp >= 0 && wp <= 100000))) { setBad(true); return; }
    setBad(false);
    if (await save({ ...settings, power: { ...settings.power, manualCp: v, manualWPrime: wp } })) reload();
  };
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
        <Field label={t("pw.manual.cp")}><Input inputMode="numeric" value={cp} onChange={(e) => setCp(e.target.value)} placeholder="280" /></Field>
        <Field label={t("pw.manual.w")}><Input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} placeholder="18" /></Field>
        <BusyButton variant="outline" busy={busy} onClick={() => void onSave()}>{t("pw.manual.save")}</BusyButton>
        {saved && <Badge tone="success">{t("common.saved")}</Badge>}
      </div>
      <ErrorText>{bad ? t("pw.manual.invalid") : error}</ErrorText>
    </div>
  );
}

/** Tests, like critical speed's: maximal efforts (watts and time) or the 3-minute all-out test. */
function CpTests({ tests, reload }: { tests: CpTestRow[]; reload: () => void }) {
  const { settings } = useSave();
  const [kind, setKind] = useState<"trials" | "three_min">("trials");
  const [date, setDate] = useState(todayIn(settings.timezone));
  const [rows, setRows] = useState([{ w: "", t: "" }, { w: "", t: "" }, { w: "", t: "" }]);
  const [avg, setAvg] = useState("");
  const [last30, setLast30] = useState("");
  const setRow = (i: number, k: "w" | "t", v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const add = useAction(async () => {
    if (kind === "three_min") {
      await api("/cp-tests", { body: { date, kind, avg3minW: Number(avg), last30W: Number(last30) } });
      setAvg(""); setLast30("");
      return;
    }
    const efforts = rows.filter((r) => r.w.trim() || r.t.trim()).map((r, i) => {
      const secs = parseClock(r.t);
      if (secs == null || !Number(r.w)) throw new Error(t("pw.test.invalid", { n: i + 1 }));
      return { watts: Number(r.w), durationS: secs };
    });
    await api("/cp-tests", { body: { date, kind, efforts } });
    setRows([{ w: "", t: "" }, { w: "", t: "" }, { w: "", t: "" }]);
  }, reload);
  const del = useAction((id: number) => api(`/cp-tests/${id}`, { method: "DELETE" }), reload);
  return (
    <div className="space-y-3 border-t border-border pt-3">
      <SegmentedControl value={kind} onChange={setKind} options={[{ value: "trials", label: t("pw.test.trials") }, { value: "three_min", label: t("pw.test.threeMin") }]} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
        <Field label={t("common.date")}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      {kind === "trials" ? (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
              <Field label={t("pw.test.watts", { n: i + 1 })}><Input inputMode="numeric" value={r.w} onChange={(e) => setRow(i, "w", e.target.value)} placeholder={["340", "310", "290"][i]} /></Field>
              <Field label={t("pw.test.time")}><Input value={r.t} onChange={(e) => setRow(i, "t", e.target.value)} placeholder={["3:00", "6:00", "12:00"][i]} /></Field>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
          <Field label={t("pw.test.avg")}><Input inputMode="numeric" value={avg} onChange={(e) => setAvg(e.target.value)} placeholder="330" /></Field>
          <Field label={t("pw.test.last30")}><Input inputMode="numeric" value={last30} onChange={(e) => setLast30(e.target.value)} placeholder="290" /></Field>
        </div>
      )}
      <BusyButton variant="outline" busy={add.busy} onClick={() => add.run()}>{t("pw.test.calculate")}</BusyButton>
      <ErrorText>{add.error ?? del.error}</ErrorText>
      {tests.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {[...tests].reverse().map((c) => (
            <li key={c.id} className="flex items-center justify-between py-1.5">
              <span>{fmtDay(c.date, { day: "numeric", month: "short", year: "numeric" })} · {t("pw.test.row", { cp: Math.round(c.cp), kj: kj(c.wPrimeJ) })} <span className="text-muted-foreground">({c.kind === "trials" ? t("pw.test.kindTrials") : t("pw.test.kindThree")})</span></span>
              <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => del.run(c.id)}>{t("common.remove")}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PowerZonesCard({ data, reload }: { data: PowerData; reload: () => void }) {
  const { settings, save, busy, error, saved } = useSave();
  const [fields, setFields] = useState<string[]>(["", "", "", ""]);
  const [filled, setFilled] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => { setFields(settings.power.zones ? settings.power.zones.map(String) : ["", "", "", ""]); setFilled(null); setInvalid(false); }, [settings.power.zones]);
  const cp = data.cp?.cp ?? null;
  const bounds = settings.power.zones ?? (cp ? powerZonesFromCp(cp) : null);
  const kg = settings.power.perKg ? data.kg : null;
  const perKg = (w: number) => (kg ? ` · ${t("pw.zones.perKg", { v: num(w / kg, 2) })}` : "");
  const ranges = bounds && [
    `${t("pw.zones.upTo", { w: bounds[0] })}${perKg(bounds[0])}`,
    ...[0, 1, 2].map((i) => `${t("pw.zones.range", { a: bounds[i] + 1, b: bounds[i + 1] })}${perKg(bounds[i + 1])}`),
    `${t("pw.zones.over", { w: bounds[3] })}${perKg(bounds[3])}`,
  ];
  const done = (ok: boolean) => { if (ok) reload(); };
  const onSave = async () => {
    if (fields.every((f) => f.trim() === "")) { setInvalid(false); done(await save({ ...settings, power: { ...settings.power, zones: null } })); return; }
    const v = fields.map((f) => Math.round(Number(f.trim().replace(",", "."))));
    const ok = v.every((x) => x >= 30 && x <= 1500) && v.every((x, i) => i === 0 || x > v[i - 1]);
    setInvalid(!ok);
    if (ok) done(await save({ ...settings, power: { ...settings.power, zones: v as PowerZoneBounds } }));
  };
  return (
    <Card id="power-zones" className="space-y-3">
      <CardTitle>{t("pw.zones.title")}</CardTitle>
      <div>
        <p className="mb-2 text-xs text-muted-foreground">{t("pw.zones.hint")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {fields.map((z, i) => (
            <Field key={i} label={t("pw.zones.top", { n: i + 1 })}>
              <Input inputMode="numeric" value={z} placeholder={cp ? String(powerZonesFromCp(cp)[i]) : ""} onChange={(e) => setFields(fields.map((x, j) => (j === i ? e.target.value : x)))} />
            </Field>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <Button variant="outline" className="h-8 text-xs" disabled={!cp} onClick={() => { if (cp) { setFields(powerZonesFromCp(cp).map(String)); setFilled(cp); } }}>{t("pw.zones.fromCp")}</Button>
          {(settings.power.zones || fields.some((z) => z.trim())) && (
            <Button variant="ghost" className="h-8 text-xs" disabled={busy} onClick={async () => { setFields(["", "", "", ""]); setFilled(null); setInvalid(false); done(await save({ ...settings, power: { ...settings.power, zones: null } })); }}>{t("pw.zones.useAuto")}</Button>
          )}
        </div>
        {filled != null && <p role="status" className="mt-1 text-xs font-medium text-foreground">{t("pw.zones.filled", { w: filled })}</p>}
      </div>
      {ranges && <ZoneRows ranges={ranges} shares={!settings.power.zones} />}
      <p className="text-xs text-muted-foreground">{t("pw.zones.model")}</p>
      <p className="text-xs text-muted-foreground">
        {settings.power.zones ? t("pw.zones.usingOwn") : cp ? t("pw.zones.usingAuto", { w: cp }) : t("pw.zones.none")}
      </p>
      <div className="flex items-center gap-3">
        <BusyButton busy={busy} onClick={() => void onSave()}>{t("common.save")}</BusyButton>
        {saved && <Badge tone="success">{t("common.saved")}</Badge>}
      </div>
      <ErrorText>{invalid ? t("pw.zones.invalid") : error}</ErrorText>
    </Card>
  );
}

/** What load is counted on, with today's fitness and form before → after, so the choice is no leap in the dark. */
function LoadBasisCard({ data, reload }: { data: PowerData; reload: () => void }) {
  const { settings, save, busy, error } = useSave();
  const basis = settings.power.loadBasis;
  const { pace, power } = data.loadPreview;
  const same = !pace || !power || (Math.round(pace.ctl) === Math.round(power.ctl) && pace.formPct === power.formPct);
  const setBasis = async (loadBasis: LoadBasis) => { if (await save({ ...settings, power: { ...settings.power, loadBasis } })) reload(); };
  return (
    <Card id="load-basis" className="space-y-3">
      <CardTitle>{t("pw.load.title")}</CardTitle>
      <SegmentedControl<LoadBasis> value={basis} onChange={(v) => void setBasis(v)} aria-label={t("pw.load.title")}
        options={[{ value: "pace", label: t("pw.load.pace"), disabled: busy }, { value: "power", label: t("pw.load.power"), disabled: busy }]} />
      <p className="text-xs text-muted-foreground">{t("pw.load.explain")}</p>
      {pace && power && (
        <div className="text-sm">
          <div className="text-xs font-medium text-muted-foreground">{t("pw.load.preview")}</div>
          {same ? <p>{t("pw.load.same")}</p> : <p className="tabular-nums">{t("pw.load.line", { a: Math.round(pace.ctl), b: Math.round(power.ctl), c: pace.formPct, d: power.formPct })}</p>}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("pw.load.reassure")}</p>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

function PerKgCard({ reload }: { reload: () => void }) {
  const { settings, save, busy, error } = useSave();
  return (
    <Card id="power-per-kg" className="space-y-2">
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={settings.power.perKg} disabled={busy} onChange={async (e) => { if (await save({ ...settings, power: { ...settings.power, perKg: e.target.checked } })) reload(); }} />
        <span><span className="block font-medium">{t("pw.perKg")}</span><span className="block text-xs text-muted-foreground">{t("pw.perKgHint")}</span></span>
      </label>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
