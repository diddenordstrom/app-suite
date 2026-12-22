import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "../auth";
import { api, useAction, useApi } from "../http";
import { useFmt, useSettings } from "../prefs";
import { Badge, BusyButton, Button, Card, CardTitle, ErrorText, Field, FieldGroup, Input, Select, SegmentedControl, NewsList, ThemeField, useTour } from "../ui";
import { PushSettings } from "@homelab/ui";
import { onboardingTour } from "../guide";
import { StartWizard } from "../startwizard";
import { useSave } from "../usesave";
import { PaceZonesCard, PowerSection } from "../powersettings";
import { DeveloperCard } from "../devsettings";
import { Connections } from "../connections";
import { ShoesSection } from "../shoecard";
import { WeekDaysEditor, weekDaysValid } from "../weekdays";
import { NEWS } from "../news";
import { tShared } from "@homelab/i18n";
import { fmtDay } from "../bits";
import type { CsTest, GarminInfo } from "../types";
import { todayIn } from "@/shared/dates";
import { lang, LANGS, setLang, t, type Lang } from "../i18n";
import { parsePace } from "@/shared/format";
import { fmtKg } from "../gymlog";
import { parseClock } from "@/shared/criticalspeed";
import { zoneOf, zonesFromLthr, zonesFromMaxHr } from "@/shared/zones";
import { STYLE_IDS, type BodyWeight, type Settings as SettingsT, type Threshold, type ZoneBounds } from "@/shared/types";

const numOrNull = (s: string) => (s.trim() === "" ? null : Math.round(Number(s)));

/**
 * Settings as a hub (docs/decisions/fartlek-calculators.md, "Settings in sections"): the profile, then rows in
 * groups that each open one section at /settings/<section>. Old links with a hash (/settings#equipment) land
 * in the section that holds that card.
 */
const SECTIONS = ["training", "zones", "power", "weight", "equipment", "connections", "notifications", "appearance", "data", "developer"] as const;
type Section = (typeof SECTIONS)[number];
const HASH_SECTION: Record<string, Section> = {
  equipment: "equipment", thresholds: "zones", "critical-speed": "zones", weight: "weight", privacy: "data",
};

function sectionTitle(s: Section): string {
  switch (s) {
    case "training": return t("prefs.title");
    case "zones": return t("hub.zones");
    case "power": return t("hub.power");
    case "weight": return t("weight.title");
    case "equipment": return t("equip.title");
    case "connections": return t("addons.title");
    case "notifications": return tShared("push.title");
    case "appearance": return t("settings.languageAndTheme");
    case "data": return t("data.title");
    case "developer": return t("dev.title");
  }
}

const Chevron = () => (
  <svg viewBox="0 0 24 24" className="size-[18px] shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
);

function Row({ to, title, sub }: { to: string; title: string; sub?: string }) {
  return (
    <Link to={to} className="flex min-h-[52px] items-center gap-3 border-t border-border px-1 py-2 first:border-t-0 hover:text-primary">
      <span className="min-w-0 flex-1"><span className="block">{title}</span>{sub && <span className="block text-[13px] text-muted-foreground">{sub}</span>}</span>
      <Chevron />
    </Link>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mx-1 mb-2 text-[13px] font-medium text-muted-foreground">{title}</h2>
      <Card className="px-3 py-1">{children}</Card>
    </section>
  );
}

export function Settings() {
  const { user, demoMode, devMode, isAdmin, logout } = useAuth();
  const { hash } = useLocation();
  // The Effekt row shows only when a run has power (docs/decisions/fartlek-pace-power-zones.md).
  const power = useApi<{ runs: number }>(demoMode ? null : "/power/summary").data;
  const old = hash.slice(1);
  if (old && (HASH_SECTION[old] || old.startsWith("addon"))) return <Navigate replace to={{ pathname: `/settings/${HASH_SECTION[old] ?? "connections"}`, hash }} />;
  const name = user?.name ?? user?.email ?? user?.sub ?? "";
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <header className="flex items-center gap-3.5">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-xl font-semibold text-accent-foreground" aria-hidden>{name.trim().charAt(0).toUpperCase() || "?"}</span>
        <div className="min-w-0">
          <h1 className="font-display text-[26px] leading-8">{t("settings.title")}</h1>
          <p className="truncate text-sm text-muted-foreground">{name}</p>
        </div>
      </header>
      <Group title={t("hub.training")}>
        <Row to="/settings/training" title={t("prefs.title")} sub={t("hub.trainingSub")} />
        <Row to="/settings/zones" title={t("hub.zones")} sub={t("hub.zonesSub")} />
        {!!power?.runs && <Row to="/settings/power" title={t("hub.power")} sub={t("hub.powerSub", { n: power.runs })} />}
        <Row to="/settings/weight" title={t("weight.title")} sub={t("hub.weightSub")} />
        <Row to="/settings/equipment" title={t("equip.title")} sub={t("hub.equipSub")} />
      </Group>
      <Group title={t("hub.connections")}>
        <Row to="/settings/connections" title={t("addons.title")} sub={t("hub.connectionsSub")} />
        {!demoMode && <Row to="/settings/notifications" title={tShared("push.title")} sub={t("hub.notificationsSub")} />}
      </Group>
      <Group title={t("hub.tools")}>
        <Row to="/tools" title={t("tools.title")} sub={t("hub.toolsSub")} />
      </Group>
      <Group title={t("hub.app")}>
        <Row to="/settings/appearance" title={t("settings.languageAndTheme")} />
        <Row to="/settings/data" title={t("data.title")} sub={t("hub.dataSub")} />
        {isAdmin && !demoMode && <Row to="/settings/developer" title={t("dev.title")} />}
      </Group>
      <div className="flex items-center justify-between gap-3 px-1 text-sm text-muted-foreground">
        <span className="min-w-0 break-words">{t("settings.signedInAs", { name: user?.email ?? user?.name ?? user?.sub ?? "" })}</span>
        {!devMode && <Button variant="outline" className="shrink-0" onClick={logout}>{demoMode ? t("demo.end") : t("settings.signOut")}</Button>}
      </div>
    </div>
  );
}

/** One section of the settings, with a way back to the hub; scrolls to the card a link's hash names. */
export function SettingsSection() {
  const { section } = useParams();
  const { demoMode, isAdmin } = useAuth();
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const id = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(id);
  }, [hash]);
  const s = SECTIONS.find((x) => x === section);
  const power = useApi<{ runs: number }>(s === "power" && !demoMode ? "/power/summary" : null).data;
  if (s === "power" && (demoMode || (power && !power.runs))) return <Navigate replace to="/settings" />;
  if (!s || (s === "developer" && (!isAdmin || demoMode)) || (s === "notifications" && demoMode)) return <Navigate replace to="/settings" />;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link to="/settings" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">← {t("settings.title")}</Link>
      <h1 className="font-display text-[26px] leading-8">{sectionTitle(s)}</h1>
      {s === "training" && <PreferencesCard />}
      {s === "zones" && <><HeartRateCard /><PaceZonesCard /><ThresholdCard /><CriticalSpeedCard /></>}
      {s === "power" && <PowerSection />}
      {s === "weight" && <WeightCard />}
      {s === "equipment" && <EquipmentCard />}
      {s === "connections" && (demoMode ? <Card data-tour="settings-garmin"><CardTitle>Garmin</CardTitle><p className="text-sm text-muted-foreground">{t("demo.noGarmin")}</p></Card> : <Connections />)}
      {s === "notifications" && <NotificationsCard />}
      {s === "appearance" && <AppearanceCard />}
      {s === "data" && <DataCard />}
      {s === "developer" && <DeveloperCard />}
    </div>
  );
}

function AppearanceCard() {
  return (
    <Card className="space-y-3">
      <CardTitle>{t("settings.languageAndTheme")}</CardTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("settings.language")}>
          <Select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </Select>
        </Field>
        <ThemeField />
      </div>
    </Card>
  );
}

/** Web Push (shared PushSettings) with the morning notification's time (docs/decisions/fartlek-morning-push.md). */
function NotificationsCard() {
  return (
    <PushSettings request={api} intro={t("morning.intro")}>
      <MorningTime />
    </PushSettings>
  );
}

function MorningTime() {
  const { data, reload } = useApi<{ time: string | null; defaultTime: string }>("/push/morning");
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => { if (data) setTime(data.time); }, [data]);
  const save = useAction((next: string | null) => api("/push/morning", { method: "PUT", body: { time: next } }), reload);
  const preview = useAction(() => api("/push/morning/test", { method: "POST" }));
  if (!data) return null;
  const on = time != null;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={on} onChange={(e) => { const next = e.target.checked ? data.time ?? data.defaultTime : null; setTime(next); void save.run(next); }} />
        {t("morning.enabled")}
      </label>
      {on && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("morning.time")}>
            <Input type="time" step={300} value={time ?? ""} onChange={(e) => setTime(e.target.value)} onBlur={() => { if (time && time !== data.time) void save.run(time); }} />
          </Field>
          <BusyButton variant="outline" busy={preview.busy} onClick={() => void preview.run()}>{t("morning.preview")}</BusyButton>
        </div>
      )}
      <ErrorText>{save.error ?? preview.error}</ErrorText>
    </div>
  );
}

function PreferencesCard() {
  const { settings, save, busy, error, saved } = useSave();
  const [s, setS] = useState(settings);
  useEffect(() => setS(settings), [settings]);
  const zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  return (
    <Card className="space-y-3">
      <CardTitle>{t("prefs.title")}</CardTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("prefs.units")}>
          <Select value={s.units} onChange={(e) => setS({ ...s, units: e.target.value as SettingsT["units"] })}>
            <option value="metric">{t("prefs.metric")}</option><option value="imperial">{t("prefs.imperial")}</option>
          </Select>
        </Field>
        <Field label={t("prefs.weekStart")}>
          <Select value={s.weekStart} onChange={(e) => setS({ ...s, weekStart: e.target.value as SettingsT["weekStart"] })}>
            <option value="monday">{t("prefs.monday")}</option><option value="sunday">{t("prefs.sunday")}</option>
          </Select>
        </Field>
        <Field label={t("prefs.timezone")}>
          <Select value={s.timezone} onChange={(e) => setS({ ...s, timezone: e.target.value })}>
            {[...new Set(["UTC", s.timezone, ...zones])].map((z) => <option key={z}>{z}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={t("prefs.repsBy")} hint={t("prefs.repsByHint")}>
        <Select value={s.repsByKm ? "km" : "min"} onChange={(e) => setS({ ...s, repsByKm: e.target.value === "km" })}>
          <option value="min">{t("prefs.repsByMin")}</option><option value="km">{t("prefs.repsByKm")}</option>
        </Select>
      </Field>
      <Field label={t("prefs.style")} hint={t(`style.${s.style}.description`)}>
        <Select value={s.style} onChange={(e) => setS({ ...s, style: e.target.value as typeof s.style })}>
          {STYLE_IDS.map((id) => <option key={id} value={id}>{t(`style.${id}.name`)}</option>)}
        </Select>
      </Field>
      <Field label={t("prefs.approach")} hint={t("prefs.approachHint")}>
        <Select value={s.approach} onChange={(e) => setS({ ...s, approach: e.target.value as typeof s.approach })}>
          {(["normal", "careful", "veryCareful"] as const).map((a) => <option key={a} value={a}>{t(`wizard.approach.${a}`)}</option>)}
        </Select>
      </Field>
      <FieldGroup label={t("prefs.days")} hint={t("prefs.daysHint")}>
        <WeekDaysEditor value={s} onChange={(v) => setS({ ...s, ...v })} weekStart={s.weekStart} />
      </FieldGroup>
      <div className="flex items-center gap-3">
        <BusyButton busy={busy} disabled={!weekDaysValid(s)} onClick={() => save(s)}>{t("common.save")}</BusyButton>
        {saved && <Badge tone="success">{t("common.saved")}</Badge>}
        {s.timezone !== Intl.DateTimeFormat().resolvedOptions().timeZone && (
          <button className="text-xs text-muted-foreground underline" onClick={() => setS({ ...s, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })}>{t("prefs.useDeviceTz")}</button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** Equipment: shoes for now (docs/decisions/fartlek-manual-shoes.md). */
function EquipmentCard() {
  return (
    <Card id="equipment" className="scroll-mt-4 space-y-4">
      <CardTitle>{t("equip.title")}</CardTitle>
      <ShoesSection />
    </Card>
  );
}

function HeartRateCard() {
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

/** Weight history: entering a weight adds a row for its day (today by default). */
function WeightCard() {
  const { settings } = useSettings();
  const { data, reload } = useApi<BodyWeight[]>("/weights");
  const today = todayIn(settings.timezone);
  const [date, setDate] = useState(today);
  const [kg, setKg] = useState("");
  const add = useAction(async () => {
    const v = Number(kg.replace(",", "."));
    if (!(v >= 30 && v <= 250)) throw new Error(t("weight.invalid"));
    await api(`/weights/${date}`, { method: "PUT", body: { kg: v } });
    setKg("");
  }, reload);
  const del = useAction((d: string) => api(`/weights/${d}`, { method: "DELETE" }), reload);
  return (
    <Card id="weight" className="space-y-3">
      <CardTitle>{t("weight.title")}</CardTitle>
      <p className="text-xs text-muted-foreground">{t("weight.hint")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:items-end">
        <Field label={t("common.from")}><Input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t("weight.label")}><Input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder={data?.at(-1) ? fmtKg(data.at(-1)!.kg) : "75"} /></Field>
        <BusyButton variant="outline" busy={add.busy} disabled={!kg || !date} onClick={() => add.run()}>{t("common.add")}</BusyButton>
      </div>
      <ErrorText>{add.error ?? del.error}</ErrorText>
      {data && data.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {[...data].reverse().slice(0, 30).map((w) => (
            <li key={w.date} className="flex items-center justify-between py-1.5">
              <span>{fmtDay(w.date, { day: "numeric", month: "short", year: "numeric" })} · {t("weight.row", { kg: fmtKg(w.kg) })}</span>
              <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => del.run(w.date)}>{t("common.remove")}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ThresholdCard() {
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
    <Card id="thresholds" data-tour="settings-threshold" className="space-y-3">
      <CardTitle>{t("threshold.title")}</CardTitle>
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

function DataCard() {
  const demo = useAction(() => api("/demo", { method: "POST" }), () => location.assign("/"));
  const [confirm, setConfirm] = useState(false);
  const [wizard, setWizard] = useState(false);
  const wipe = useAction(() => api("/data", { method: "DELETE" }), () => location.assign("/"));
  const [confirmAccount, setConfirmAccount] = useState(false);
  const privacy = useApi<{ controller: string | null }>("/privacy");
  const removeAccount = useAction(() => api("/account", { method: "DELETE" }), () => location.assign("/"));
  const tour = useTour();
  const { demoMode } = useAuth();
  const replay = useAction(async () => {
    const g = demoMode ? null : await api<GarminInfo>("/garmin");
    await api("/tours", { method: "DELETE" });
    tour.start(onboardingTour({ needsGarmin: !!g && !g.source }));
  });
  return (
    <Card className="space-y-3">
      <CardTitle>{t("data.title")}</CardTitle>
      <details id="privacy" className="text-sm">
        <summary className="cursor-pointer font-medium">{t("privacy.title")}</summary>
        <div className="space-y-2 pt-2 text-muted-foreground">
          <p>{t("privacy.what")}</p>
          <p>{t("privacy.why")}</p>
          <p>{t("privacy.where")}</p>
          <p>{t("privacy.rights")}</p>
          <p>{privacy.data?.controller ? t("privacy.controller", { who: privacy.data.controller }) : t("privacy.operator")}</p>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => location.assign("/api/data/export")}>{t("data.export")}</Button>
        <span className="text-xs text-muted-foreground">{t("data.exportHint")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <BusyButton variant="outline" busy={demo.busy} busyLabel={`${t("demo.generating")}…`} onClick={() => demo.run()}>{t("demo.load")}</BusyButton>
        <span className="text-xs text-muted-foreground">{t("demo.hint")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {confirm ? (
          <>
            <BusyButton variant="danger" busy={wipe.busy} onClick={() => wipe.run()}>{t("data.confirmWipe")}</BusyButton>
            <Button variant="ghost" onClick={() => setConfirm(false)}>{t("common.cancel")}</Button>
          </>
        ) : <Button variant="outline" onClick={() => setConfirm(true)}>{t("data.wipe")}</Button>}
        <span className="text-xs text-muted-foreground">{t("data.wipeHint")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {confirmAccount ? (
          <>
            <BusyButton variant="danger" busy={removeAccount.busy} onClick={() => removeAccount.run()}>{t("data.confirmDeleteAccount")}</BusyButton>
            <Button variant="ghost" onClick={() => setConfirmAccount(false)}>{t("common.cancel")}</Button>
          </>
        ) : <Button variant="outline" onClick={() => setConfirmAccount(true)}>{t("data.deleteAccount")}</Button>}
        <span className="text-xs text-muted-foreground">{t("data.deleteAccountHint")}</span>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">{tShared("news.list")}</summary>
        <div className="pt-3"><NewsList entries={NEWS} /></div>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setWizard(true)}>{t("wizard.restart")}</Button>
        <span className="text-xs text-muted-foreground">{t("wizard.restartHint")}</span>
      </div>
      {wizard && <StartWizard onDone={() => setWizard(false)} onClose={() => setWizard(false)} />}
      <div className="flex flex-wrap items-center gap-2">
        <BusyButton variant="outline" busy={replay.busy} onClick={() => replay.run()}>{t("tour.replay")}</BusyButton>
        <span className="text-xs text-muted-foreground">{t("tour.replayHint")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/wrapped" className="inline-flex h-10 items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-accent">{t("wr.open")}</Link>
        <span className="text-xs text-muted-foreground">{t("wr.openHint")}</span>
      </div>
      <ErrorText>{demo.error ?? wipe.error ?? removeAccount.error ?? replay.error}</ErrorText>
    </Card>
  );
}

function CriticalSpeedCard() {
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
