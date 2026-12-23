import { useEffect, useState } from "react";
import { api, useAction, useApi } from "./http";
import { useFmt, useSettings } from "./prefs";
import { Badge, BusyButton, Button, Card, CardTitle, ErrorText, Field, Input, SegmentedControl } from "./ui";
import { useSave } from "./usesave";
import { fmtDay } from "./bits";
import { t } from "./i18n";
import type { CsTest } from "./types";
import { todayIn } from "@/shared/dates";
import { parsePace } from "@/shared/format";
import { parseClock } from "@/shared/criticalspeed";
import { zoneOf, zonesFromLthr, zonesFromMaxHr } from "@/shared/zones";
import type { Threshold, ZoneBounds } from "@/shared/types";

/*
 * Running's thresholds and heart-rate zones as cards: "Puls och tempo" for a runner, and the Running page with more sports on
 * (docs/decisions/fartlek-triathlon.md), where they open in dialogs.
 */

const numOrNull = (s: string) => (s.trim() === "" ? null : Math.round(Number(s)));

export function HeartRateCard() {
  const { settings, save, busy, error, saved } = useSave();
  const [maxHr, setMaxHr] = useState("");
  const [lthr, setLthr] = useState("");
  // The latest threshold HR from the threshold card: fills the LTHR field and checks where the saved zones put it.
  const thresholds = useApi<Threshold[]>("/thresholds");
  const thrHr = [...(thresholds.data ?? [])].reverse().find((x) => x.hr)?.hr ?? null;
  useEffect(() => { if (thrHr && !lthr) setLthr(String(thrHr)); }, [thrHr]); // eslint-disable-line react-hooks/exhaustive-deps
  const thrZone = settings.zones && thrHr ? zoneOf(thrHr, settings.zones) + 1 : null;
  // The watch's own zones, read from the newest kept FIT file (null without one, e.g. in the demo).
  const watch = useApi<{ bounds: ZoneBounds; maxHr: number | null; thresholdHr: number | null; date: string } | null>("/settings/watch-zones").data ?? null;
  const [fromWatch, setFromWatch] = useState(false);
  const useWatchZones = () => {
    if (!watch) { setZones(["", "", "", ""]); void onSave(true); return; }
    setZones(watch.bounds.map(String));
    if (watch.thresholdHr) setLthr(String(watch.thresholdHr));
    setFromWatch(true);
  };
  const [zones, setZones] = useState<string[]>(["", "", "", ""]);
  useEffect(() => {
    setMaxHr(settings.maxHr?.toString() ?? "");
    setZones(settings.zones ? settings.zones.map(String) : ["", "", "", ""]);
    setFromWatch(false);
  }, [settings]);
  const custom = zones.every((z) => z.trim() !== "");
  const onSave = (useWatch = false) => save({
    ...settings, maxHr: numOrNull(maxHr),
    zones: custom && !useWatch ? (zones.map(Number) as ZoneBounds) : null,
  });
  return (
    <Card className="space-y-3">
      <CardTitle>{t("stat.heartRate")}</CardTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("hr.max")}><Input inputMode="numeric" value={maxHr} onChange={(e) => setMaxHr(e.target.value)} placeholder="190" /></Field>
      </div>
      <div>
        <div className="mb-1 text-sm font-medium">{t("hr.zones")}</div>
        <p className="mb-2 text-xs text-muted-foreground">{t("hr.zonesHint")}</p>
        <div className="grid grid-cols-4 gap-2">
          {zones.map((z, i) => (
            <Field key={i} label={t("hr.zoneTop", { n: i + 1 })}><Input inputMode="numeric" value={z} onChange={(e) => setZones(zones.map((x, j) => (j === i ? e.target.value : x)))} /></Field>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <Button variant="outline" className="h-8 text-xs" disabled={!maxHr} onClick={() => setZones(zonesFromMaxHr(Number(maxHr)).map(String))}>{t("hr.fromMax")}</Button>
          <Input className="h-8 w-24 text-xs" inputMode="numeric" placeholder="LTHR" value={lthr} onChange={(e) => setLthr(e.target.value)} />
          <Button variant="outline" className="h-8 text-xs" disabled={!lthr} onClick={() => setZones(zonesFromLthr(Number(lthr)).map(String))}>{t("hr.fromLthr")}</Button>
          {/* Clears and saves in one go: clearing alone looked like nothing happened when the fields were already empty. */}
          {(watch || settings.zones || zones.some((z) => z.trim())) && (
            <Button variant="ghost" className="h-8 text-xs" disabled={busy} onClick={useWatchZones}>{t("hr.useWatch")}</Button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t("hr.model")}</p>
        {fromWatch && watch && (
          <p role="status" className="mt-1 text-xs font-medium text-foreground">
            {t("hr.watchFilled", { date: fmtDay(watch.date, { day: "numeric", month: "short" }), zones: watch.bounds.join(" / ") })}
            {watch.thresholdHr ? ` ${t("hr.watchLthr", { hr: watch.thresholdHr })}` : ""}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          {settings.zones ? t("hr.usingOwn", { zones: settings.zones.join(" / ") })
            : watch ? t("hr.usingWatchKnown", { zones: watch.bounds.join(" / ") }) : t("hr.usingWatch")}
        </p>
        {thrZone != null && thrZone !== 4 && (
          <p role="status" className="mt-1 text-xs font-medium text-warning">{t("hr.thresholdOutside", { hr: thrHr!, zone: thrZone })}</p>
        )}
      </div>
      <div className="flex items-center gap-3">
        <BusyButton busy={busy} onClick={() => onSave()}>{t("common.save")}</BusyButton>
        {saved && <Badge tone="success">{t("common.saved")}</Badge>}
      </div>
      <ErrorText>{error && t("hr.invalid")}</ErrorText>
    </Card>
  );
}

/** `bare`: in a dialog that already has the title and the surface. */
export function ThresholdCard({ bare = false }: { bare?: boolean }) {
  const fmt = useFmt();
  const { settings } = useSettings();
  const { data, reload } = useApi<Threshold[]>("/thresholds");
  const [date, setDate] = useState(todayIn(settings.timezone));
  const [pace, setPace] = useState("");
  const [hr, setHr] = useState("");
  const add = useAction(async () => {
    const p = pace ? parsePace(pace, fmt.units) : null;
    if (pace && p == null) throw new Error(t("threshold.paceFormat"));
    await api("/thresholds", { body: { effectiveDate: date, paceSecPerKm: p, hr: hr ? Number(hr) : null } });
    setPace(""); setHr("");
  }, reload);
  const del = useAction((id: number) => api(`/thresholds/${id}`, { method: "DELETE" }), reload);
  return (
    <Card id={bare ? undefined : "thresholds"} data-tour={bare ? undefined : "settings-threshold"} className={bare ? "space-y-3 rounded-none border-0 bg-transparent p-0 shadow-none" : "space-y-3"}>
      {!bare && <CardTitle>{t("threshold.title")}</CardTitle>}
      <p className="text-xs text-muted-foreground">{t("threshold.settingsHint")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
        <Field label={t("common.from")}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t("threshold.paceLabel", { unit: fmt.unit })}><Input value={pace} onChange={(e) => setPace(e.target.value)} placeholder="4:41" /></Field>
        <Field label={t("threshold.hrLabel")}><Input inputMode="numeric" value={hr} onChange={(e) => setHr(e.target.value)} placeholder={t("common.optional").toLowerCase()} /></Field>
        <BusyButton variant="outline" busy={add.busy} disabled={!pace && !hr} onClick={() => add.run()}>{t("common.add")}</BusyButton>
      </div>
      <ErrorText>{add.error ?? del.error}</ErrorText>
      {data && data.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {[...data].reverse().map((th) => (
            <li key={th.id} className="flex items-center justify-between py-1.5">
              <span>{fmtDay(th.effectiveDate, { day: "numeric", month: "short", year: "numeric" })} · {fmt.pace(th.paceSecPerKm)}{th.hr && ` · ${th.hr} bpm`}</span>
              <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => del.run(th.id)}>{t("common.remove")}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function CriticalSpeedCard() {
  const fmt = useFmt();
  const { settings } = useSettings();
  const { data, reload } = useApi<CsTest[]>("/cs-tests");
  const [kind, setKind] = useState<"trials" | "three_min">("trials");
  const [date, setDate] = useState(todayIn(settings.timezone));
  const [rows, setRows] = useState([{ d: "", t: "" }, { d: "", t: "" }, { d: "", t: "" }]);
  const [total, setTotal] = useState("");
  const [last30, setLast30] = useState("");
  const setRow = (i: number, k: "d" | "t", v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const add = useAction(async () => {
    if (kind === "three_min") {
      await api("/cs-tests", { body: { date, kind, totalM: Number(total), last30M: Number(last30) } });
      setTotal(""); setLast30("");
      return;
    }
    const filled = rows.filter((r) => r.d.trim() || r.t.trim());
    const efforts = filled.map((r, i) => {
      const secs = parseClock(r.t);
      if (secs == null || !Number(r.d)) throw new Error(t("cs.effortInvalid", { n: i + 1 }));
      return { distanceM: Number(r.d), durationS: secs };
    });
    await api("/cs-tests", { body: { date, kind, efforts } });
    setRows([{ d: "", t: "" }, { d: "", t: "" }, { d: "", t: "" }]);
  }, reload);
  const del = useAction((id: number) => api(`/cs-tests/${id}`, { method: "DELETE" }), reload);
  return (
    <Card id="critical-speed" className="space-y-3">
      <CardTitle>{t("cs.title")}</CardTitle>
      <p className="text-xs text-muted-foreground">{t("cs.settingsHint")}</p>
      <SegmentedControl value={kind} onChange={setKind} options={[{ value: "trials", label: t("cs.trialsLabel") }, { value: "three_min", label: t("cs.threeMinLabel") }]} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
        <Field label={t("common.date")}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      {kind === "trials" ? (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
              <Field label={t("cs.effortDist", { n: i + 1 })}><Input inputMode="numeric" value={r.d} onChange={(e) => setRow(i, "d", e.target.value)} placeholder={["900", "1700", "3000"][i]} /></Field>
              <Field label={t("cs.time")}><Input value={r.t} onChange={(e) => setRow(i, "t", e.target.value)} placeholder={["3:00", "6:30", "12:00"][i]} /></Field>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:items-end">
          <Field label={t("cs.total")}><Input inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="900" /></Field>
          <Field label={t("cs.last30")}><Input inputMode="numeric" value={last30} onChange={(e) => setLast30(e.target.value)} placeholder="115" /></Field>
        </div>
      )}
      <BusyButton variant="outline" busy={add.busy} onClick={() => add.run()}>{t("cs.calculate")}</BusyButton>
      <ErrorText>{add.error ?? del.error}</ErrorText>
      {data && data.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {[...data].reverse().map((c) => (
            <li key={c.id} className="flex items-center justify-between py-1.5">
              <span>{fmtDay(c.date, { day: "numeric", month: "short", year: "numeric" })} · CS {fmt.pace(c.paceSecPerKm)} · D′ {Math.round(c.dPrimeM)} m <span className="text-muted-foreground">({c.kind === "trials" ? t("cs.trials") : t("cs.threeMin")})</span></span>
              <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => del.run(c.id)}>{t("common.remove")}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
