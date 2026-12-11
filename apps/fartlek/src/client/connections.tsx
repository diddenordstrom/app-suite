import { useEffect, useState } from "react";
import { api, useAction, useApi } from "./http";
import { useReloadOnSync, useSync } from "./garminSync";
import { useSettings } from "./prefs";
import { BusyButton, Button, ErrorText, Field, Input, Select, useTour } from "./ui";
import { SyncIcon, fmtAgo, fmtDay } from "./bits";
import { FitUploadRow } from "./fitupload";
import { WeatherRow } from "./weatheraddon";
import { CalendarIcon, ConnectionGroup, ConnectionRow, PhoneIcon, PulseIcon, WatchIcon } from "./connectionrow";
import type { GarminInfo } from "./types";
import { addDays, todayIn } from "@/shared/dates";
import { lang, locale, t, tn } from "./i18n";

/** A moment within the next day or so, as weekday and time in the UI's language. */
const fmtWhen = (ms: number) => new Date(ms).toLocaleString(locale, { weekday: "short", hour: "2-digit", minute: "2-digit" });

interface IntervalsInfo { connected: boolean; athleteName?: string | null; lastPushAt?: number | null; lastError?: string | null; warnings?: string[]; sent?: number; pull?: boolean; lastSyncAt?: number | null; syncError?: string | null }
interface StravaInfo { available: boolean; connected: boolean; athleteName?: string | null; lastSyncAt?: number | null; syncError?: string | null; isSource?: boolean; missing?: string[] }
interface PushResult { sent: number; deleted: number; unchanged: number }

/** A link that looks like an outline button. */
const linkButton = "inline-flex h-10 items-center justify-center rounded-md border border-card-edge bg-control px-4 text-sm font-medium shadow-control hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring";

/** The small action button at the end of a row. */
const actionClass = "h-9 text-xs";

/**
 * Connections in Settings, in two groups: where runs and recovery come from (Garmin, intervals.icu as a
 * stand-in, FIT files) and where workouts go (intervals.icu to the watch). Every row has the same shape
 * (connectionrow.tsx); links elsewhere point at #addon-<id> (docs/decisions/fartlek-connectors.md).
 */
export function Connections() {
  const intervals = useApi<IntervalsInfo>("/intervals");
  const garmin = useApi<GarminInfo>("/garmin");
  const strava = useApi<StravaInfo>("/strava");
  const reloadBoth = () => { void intervals.reload(); void garmin.reload(); void strava.reload(); };
  useReloadOnSync(reloadBoth);
  return (
    <section className="space-y-4" aria-labelledby="addons-title">
      <div className="px-1">
        <h2 id="addons-title" className="text-lg font-semibold">{t("addons.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("addons.intro")} <a href="#privacy" className="underline underline-offset-2" onClick={() => { const d = document.getElementById("privacy"); if (d instanceof HTMLDetailsElement) d.open = true; }}>{t("privacy.link")}</a></p>
      </div>
      <ConnectionGroup title={t("conn.pullGroup")}>
        <GarminRow data={garmin.data} reload={garmin.reload} />
        <IntervalsSourceRow data={intervals.data} reload={reloadBoth} />
        {strava.data?.available && <StravaRow data={strava.data} reload={reloadBoth} />}
        <FitUploadRow />
        <WeatherRow />
      </ConnectionGroup>
      <ConnectionGroup title={t("conn.pushGroup")}>
        <IntervalsPushRow data={intervals.data} reload={reloadBoth} />
      </ConnectionGroup>
      <ConnectionGroup title={t("conn.calendarGroup")}>
        <CalendarFeedRow />
      </ConnectionGroup>
    </section>
  );
}

function GarminRow({ data, reload }: { data: GarminInfo | null | undefined; reload: () => unknown }) {
  const { settings } = useSettings();
  const [key, setKey] = useState("");
  const [expiry, setExpiry] = useState("90");
  const [open, setOpen] = useState(false);
  const today = todayIn(settings.timezone);
  const sync = useSync();
  const tour = useTour();
  const connect = useAction(async () => {
    await api("/garmin", { method: "PUT", body: { apiKey: key, keyExpiresOn: expiry === "unknown" ? null : addDays(today, Number(expiry)) } });
    setKey("");
    setOpen(false);
  }, () => { reload(); void sync.run(); tour.signal("garmin-connected"); }); // the first sync starts right away
  const disconnect = useAction(() => api("/garmin", { method: "DELETE" }), () => { setOpen(false); reload(); });

  const connected = !!data?.connected;
  const isSource = connected && data.source === "garmin";
  const refused = connected && !!data.retryAt;
  const failing = connected && (refused || !!data.lastError);
  // Not connected: the steps and the key form show at once, as the first-login tour expects.
  const showBody = open || (!!data && !connected);
  const expiring = data?.daysLeft != null && data.daysLeft <= 7;

  const keyForm = <KeyForm keyVal={key} setKey={setKey} expiry={expiry} setExpiry={setExpiry} busy={connect.busy} onSubmit={() => connect.run()} error={connect.error} />;

  return (
    <ConnectionRow
      id="addon-garmin" tour="settings-garmin" icon={<WatchIcon />} title="Garmin"
      badge={!connected ? null : refused ? { tone: "warning", label: t("conn.refused") } : failing ? { tone: "warning", label: t("addons.needsAttention") }
        : isSource ? { tone: "signature", label: t("conn.source") } : { tone: "success", label: t("garmin.connected") }}
      summary={!connected ? t("conn.garminWhat")
        : refused ? <span className="text-warning">{t("conn.garminRefused", { time: fmtWhen(data.retryAt!) })}</span>
        : !isSource ? t(data.source === "strava" ? "conn.garminStandbyStrava" : "conn.garminStandby")
        : <>
            {t("conn.synced", { ago: fmtAgo(data.lastSyncAt) })}
            {data.keyExpiresOn && <> · <span className={expiring ? "text-warning" : undefined}>
              {data.daysLeft != null && data.daysLeft < 0 ? t("conn.keyExpired") : t("conn.keyUntil", { date: fmtDay(data.keyExpiresOn, { day: "numeric", month: "short", year: "numeric" }) })}
            </span></>}
          </>}
      action={isSource && (
        <BusyButton data-tour="settings-sync" variant="outline" className={actionClass} busy={sync.busy} busyLabel={`${t("garmin.syncing")}…`} disabled={refused} onClick={() => sync.run()}>
          <SyncIcon />{t("garmin.syncNow")}
        </BusyButton>
      )}
      open={showBody} onToggle={connected ? () => setOpen((o) => !o) : undefined}
      notice={isSource && (sync.result || sync.error) && <SyncNotice />}
    >
      {connected ? (
        <>
          {data.retryAt && <p className="text-sm text-muted-foreground">{t("garmin.retryAt", { time: fmtWhen(data.retryAt) })}</p>}
          {data.lastError && <ErrorText>{t("garmin.lastError", { error: data.lastError })}</ErrorText>}
          {expiring && data.daysLeft != null && data.daysLeft >= 0 && <p className="text-sm text-warning">{tn("garmin.daysLeft", data.daysLeft)}</p>}
          <div>
            <p className="text-sm font-medium">{t("garmin.replaceKey")}</p>
            {keyForm}
          </div>
          <div className="flex justify-end border-t border-border pt-3">
            <BusyButton variant="ghost" className="text-danger" busy={disconnect.busy} onClick={() => disconnect.run()}>{t("conn.disconnectGarmin")}</BusyButton>
          </div>
          <ErrorText>{disconnect.error}</ErrorText>
        </>
      ) : (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t("garmin.step1a")} <a className="underline" href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">Garmin Connect → Personal API key</a> {t("garmin.step1b")}</li>
            <li>{t("garmin.step2")}</li>
          </ol>
          {keyForm}
        </>
      )}
    </ConnectionRow>
  );
}

/** The last sync's result or error, under the row of the source that ran it. */
function SyncNotice() {
  const { result, error } = useSync();
  return (
    <>
      {result && <p className="text-sm text-muted-foreground">{t("garmin.syncResult", { added: result.added, details: result.details })}{result.moreDetails > 0 && ` ${t("garmin.moreDetails", { count: result.moreDetails })}`}</p>}
      <ErrorText>{error}</ErrorText>
    </>
  );
}

/** intervals.icu standing in for Garmin as the source of runs and recovery. */
function IntervalsSourceRow({ data, reload }: { data: IntervalsInfo | null | undefined; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const sync = useSync();
  const setPull = useAction(async (pull: boolean) => {
    await api("/intervals/pull", { method: "PUT", body: { pull } });
    if (pull) void sync.run(); // the first pull starts right away
  }, reload);

  const connected = !!data?.connected;
  const pulling = connected && !!data.pull;

  return (
    <ConnectionRow
      id="addon-intervals-source" icon={<PulseIcon />} title={t("intervals.title")}
      badge={pulling ? (data.syncError ? { tone: "warning", label: t("addons.needsAttention") } : { tone: "signature", label: t("conn.source") }) : null}
      summary={!connected ? t("conn.backupNeeds") : pulling ? t("conn.pulling", { ago: fmtAgo(data.lastSyncAt ?? null) }) : t("conn.backupWhat")}
      action={connected && (pulling
        ? <BusyButton variant="outline" className={actionClass} busy={sync.busy} busyLabel={`${t("garmin.syncing")}…`} onClick={() => sync.run()}><SyncIcon />{t("garmin.syncNow")}</BusyButton>
        : <BusyButton variant="outline" className={actionClass} busy={setPull.busy} onClick={() => void setPull.run(true)}>{t("conn.useAsSource")}</BusyButton>)}
      open={open} onToggle={connected ? () => setOpen((o) => !o) : undefined}
      notice={<>
        {pulling && (sync.result || sync.error) && <SyncNotice />}
        {pulling && data.syncError && !sync.error && <ErrorText>{t("garmin.lastError", { error: data.syncError })}</ErrorText>}
        <ErrorText>{setPull.error}</ErrorText>
      </>}
    >
      <p className="text-sm text-muted-foreground">{t("intervals.pullHint")}</p>
      {pulling && (
        <BusyButton variant="outline" busy={setPull.busy} onClick={() => void setPull.run(false)}>{t("conn.backToGarmin")}</BusyButton>
      )}
    </ConnectionRow>
  );
}

/** What Strava's redirect back to Settings said, from `?strava=`; read once and then cleared from the address. */
function takeStravaResult(): string | null {
  const q = new URLSearchParams(location.search);
  const v = q.get("strava");
  if (!v) return null;
  q.delete("strava");
  history.replaceState(history.state, "", `${location.pathname}${q.size ? `?${q}` : ""}${location.hash}`);
  return v;
}

/**
 * Strava as the source of runs for runners who record with its phone app (docs/decisions/fartlek-strava.md).
 * Connecting is a full-page trip to Strava's approval page and back. Strava's brand rules ask for its own
 * "Connect with Strava" button: this orange one stands in until the official artwork is added.
 */
function StravaRow({ data, reload }: { data: StravaInfo; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [result] = useState(takeStravaResult);
  const sync = useSync();
  const disconnect = useAction(() => api("/strava", { method: "DELETE" }), () => { setOpen(false); reload(); });
  useEffect(() => {
    if (result) document.getElementById("addon-strava")?.scrollIntoView({ block: "start" });
  }, [result]);

  const connected = data.connected;
  const isSource = connected && !!data.isSource;
  const connectButton = (
    <a href="/api/strava/connect" className="inline-flex h-10 items-center justify-center rounded-md bg-[#fc5200] px-4 text-sm font-semibold text-white hover:bg-[#e34a00] focus-visible:outline-2 focus-visible:outline-ring">
      {t("strava.connect")}
    </a>
  );

  return (
    <ConnectionRow
      id="addon-strava" icon={<PhoneIcon />} title="Strava"
      badge={!connected ? null : data.syncError ? { tone: "warning", label: t("addons.needsAttention") }
        : isSource ? { tone: "signature", label: t("conn.source") } : { tone: "success", label: t("garmin.connected") }}
      summary={!connected ? t("strava.what") : isSource ? t("conn.synced", { ago: fmtAgo(data.lastSyncAt ?? null) }) : t("strava.standby")}
      action={!connected ? connectButton : isSource && (
        <BusyButton variant="outline" className={actionClass} busy={sync.busy} busyLabel={`${t("garmin.syncing")}…`} onClick={() => sync.run()}><SyncIcon />{t("garmin.syncNow")}</BusyButton>
      )}
      open={open} onToggle={() => setOpen((o) => !o)}
      notice={<>
        {result && result !== "connected" && <ErrorText>{t(`strava.result.${result === "denied" || result === "expired" ? result : "failed"}`)}</ErrorText>}
        {isSource && (sync.result || sync.error) && <SyncNotice />}
        {isSource && data.syncError && !sync.error && <ErrorText>{t("garmin.lastError", { error: data.syncError })}</ErrorText>}
      </>}
    >
      {connected ? (
        <>
          <p className="text-sm text-muted-foreground">
            {data.athleteName && <>{t("intervals.connectedAs", { name: data.athleteName })} </>}{t("strava.connectedHint")}
          </p>
          {!!data.missing?.length && <p className="text-sm text-warning">{t("strava.missingScopes")}</p>}
          <p className="text-sm text-muted-foreground">{t("strava.noAi")}</p>
          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground">Powered by Strava</span>
            <BusyButton variant="ghost" className="text-danger" busy={disconnect.busy}
              onClick={() => { if (window.confirm(t("strava.disconnectConfirm"))) disconnect.run(); }}>{t("intervals.disconnect")}</BusyButton>
          </div>
          <ErrorText>{disconnect.error}</ErrorText>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("strava.intro")}</p>
          <p className="text-sm text-muted-foreground">{t("strava.noAi")}</p>
        </>
      )}
    </ConnectionRow>
  );
}

/** intervals.icu as the way to the watch. */
function IntervalsPushRow({ data, reload }: { data: IntervalsInfo | null | undefined; reload: () => void }) {
  const [open, setOpen] = useState(() => location.hash === "#addon-intervals");
  const [key, setKey] = useState("");
  const [result, setResult] = useState<PushResult | null>(null);
  const connect = useAction(async () => {
    await api("/intervals", { method: "PUT", body: { apiKey: key, lang } });
    setKey("");
    setOpen(false);
  }, reload);
  const push = useAction(async () => {
    const r = await api<{ result: PushResult }>("/intervals/push", { method: "POST" });
    setResult(r.result);
  }, reload);
  const disconnect = useAction(() => api("/intervals", { method: "DELETE" }), () => { setResult(null); setOpen(false); reload(); });
  useEffect(() => {
    if (location.hash === "#addon-intervals") document.getElementById("addon-intervals")?.scrollIntoView({ block: "start" });
  }, []);

  const connected = !!data?.connected;
  const attention = connected && (!!data.lastError || !!data.warnings?.length);
  const form = (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void connect.run(); }}>
      <Field label={t("intervals.apiKey")}><Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></Field>
      <BusyButton type="submit" busy={connect.busy} busyLabel={`${t("intervals.checking")}…`} disabled={!key.trim()}>{t("intervals.connect")}</BusyButton>
      <ErrorText>{connect.error}</ErrorText>
    </form>
  );

  return (
    <ConnectionRow
      id="addon-intervals" icon={<PulseIcon />} title={t("intervals.title")}
      badge={connected ? { tone: attention ? "warning" : "success", label: t(attention ? "addons.needsAttention" : "garmin.connected") } : null}
      summary={!connected ? t("conn.pushWhat")
        : data.lastPushAt ? t("conn.pushStatus", { count: data.sent ?? 0, ago: fmtAgo(data.lastPushAt) }) : t("intervals.never")}
      action={connected
        ? <BusyButton variant="outline" className={actionClass} busy={push.busy} busyLabel={`${t("intervals.sending")}…`} onClick={() => push.run()}>{t("intervals.sendNow")}</BusyButton>
        : !open && <Button variant="outline" className={actionClass} onClick={() => setOpen(true)}>{t("addons.connect")}</Button>}
      open={open} onToggle={() => setOpen((o) => !o)}
      notice={<>
        {connected && !open && data.warnings?.map((w) => <p key={w} className="text-sm text-warning">{t(w as Parameters<typeof t>[0])}</p>)}
        {connected && !open && data.lastError && <ErrorText>{t("intervals.lastError", { error: data.lastError })}</ErrorText>}
        {result && <p className="text-sm text-muted-foreground">{t("intervals.result", { sent: result.sent, deleted: result.deleted, unchanged: result.unchanged })}</p>}
        <ErrorText>{push.error}</ErrorText>
      </>}
    >
      {connected ? (
        <>
          <p className="text-sm text-muted-foreground">
            {data.athleteName && <>{t("intervals.connectedAs", { name: data.athleteName })} </>}{t("conn.pushAuto")}
          </p>
          {data.warnings?.map((w) => <p key={w} className="text-sm text-warning">{t(w as Parameters<typeof t>[0])}</p>)}
          {data.lastError && <ErrorText>{t("intervals.lastError", { error: data.lastError })}</ErrorText>}
          <div>
            <p className="text-sm font-medium">{t("intervals.replaceKey")}</p>
            <div className="mt-2">{form}</div>
          </div>
          <div className="flex justify-end border-t border-border pt-3">
            <BusyButton variant="ghost" className="text-danger" busy={disconnect.busy} onClick={() => disconnect.run()} title={t("intervals.disconnectHint")}>{t("intervals.disconnect")}</BusyButton>
          </div>
          <ErrorText>{disconnect.error}</ErrorText>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("intervals.intro")}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t("intervals.step1")} <a className="underline" href="https://intervals.icu/settings" target="_blank" rel="noreferrer">intervals.icu/settings</a></li>
            <li>{t("intervals.step2")}</li>
            <li>{t("intervals.step3")}</li>
          </ol>
          {form}
        </>
      )}
    </ConnectionRow>
  );
}

interface CalendarInfo { enabled: boolean; url?: string; lastFetchAt?: number | null }

/** The plan as a calendar subscription (docs/decisions/fartlek-calendar-feed.md). */
function CalendarFeedRow() {
  const feed = useApi<CalendarInfo>("/calendar");
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const enable = useAction(() => api("/calendar", { method: "POST", body: { lang } }), () => { setOpen(true); void feed.reload(); });
  const disable = useAction(() => api("/calendar", { method: "DELETE" }), () => { setOpen(false); void feed.reload(); });
  const data = feed.data;
  const url = data?.enabled ? data.url! : null;
  const copy = async () => {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the field can be selected by hand */ }
  };

  return (
    <ConnectionRow
      id="addon-calendar" icon={<CalendarIcon />} title={t("cal.title")}
      badge={url ? { tone: "success", label: t("conn.on") } : null}
      summary={!url ? t("cal.what") : data?.lastFetchAt ? t("cal.fetched", { ago: fmtAgo(data.lastFetchAt) }) : t("cal.notFetched")}
      action={!url && <BusyButton variant="outline" className={actionClass} busy={enable.busy} onClick={() => enable.run()}>{t("conn.enable")}</BusyButton>}
      open={open} onToggle={url ? () => setOpen((o) => !o) : undefined}
      notice={<><ErrorText>{enable.error}</ErrorText><ErrorText>{disable.error}</ErrorText></>}
    >
      {url && (
        <>
          <Field label={t("cal.link")}>
            <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void copy()}>{copied ? t("cal.copied") : t("cal.copy")}</Button>
            <a className={linkButton} href={url.replace(/^https?:/, "webcal:")}>{t("cal.openApple")}</a>
            <a className={linkButton} target="_blank" rel="noreferrer"
              href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(url.replace(/^https?:/, "webcal:"))}`}>{t("cal.openGoogle")}</a>
          </div>
          <p className="text-sm text-muted-foreground">{t("cal.hint")}</p>
          <p className="text-sm text-muted-foreground">{t("cal.secret")}</p>
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            <BusyButton variant="ghost" busy={enable.busy} onClick={() => enable.run()}>{t("cal.newLink")}</BusyButton>
            <BusyButton variant="ghost" className="text-danger" busy={disable.busy} onClick={() => disable.run()}>{t("conn.disable")}</BusyButton>
          </div>
        </>
      )}
    </ConnectionRow>
  );
}

function KeyForm({ keyVal, setKey, expiry, setExpiry, busy, onSubmit, error }: {
  keyVal: string; setKey: (v: string) => void; expiry: string; setExpiry: (v: string) => void; busy: boolean; onSubmit: () => void; error: string | null;
}) {
  return (
    <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
        <Field label={t("garmin.apiKey")}><Input type="password" autoComplete="off" value={keyVal} onChange={(e) => setKey(e.target.value)} /></Field>
        <Field label={t("garmin.expiresAfter")}>
          <Select value={expiry} onChange={(e) => setExpiry(e.target.value)}>
            <option value="30">{tn("garmin.days", 30)}</option><option value="90">{tn("garmin.days", 90)}</option><option value="180">{tn("garmin.days", 180)}</option><option value="365">{t("trends.year")}</option><option value="unknown">{t("garmin.notSure")}</option>
          </Select>
        </Field>
      </div>
      <BusyButton type="submit" busy={busy} busyLabel={`${t("garmin.checking")}…`} disabled={!keyVal.trim()}>{t("garmin.connectShort")}</BusyButton>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
