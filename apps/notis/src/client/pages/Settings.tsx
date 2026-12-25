import { useEffect, useState, type ReactNode } from "react";
import { DIARY, type Prefs, TRASH_DAYS } from "@/shared/api";
import { lang, LANGS, setLang } from "@homelab/i18n";
import { Link } from "react-router-dom";
import { type Connections, disconnect, EXPORT_URL, getConnections, getPrefs, pushRequest, savePrefs } from "../api";
import { BackIcon } from "../components/icons";
import { IconLink, Page, textButton, Title } from "../components/Page";
import { locale, t, tn } from "../i18n";
import { canLock, LOCK_MINUTES, setMinutes, turnOff, turnOn, useLock } from "../lock";
import { signOut, useStore } from "../store";
import { ErrorText, PushSettings, SegmentedControl, SuiteLink, ThemeField } from "../ui";

const Section = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="border-t border-border py-5"><h2 className="mb-2 font-display text-2xl">{title}</h2>{children}</section>;

export function Settings() {
  const { user } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [mcp, setMcp] = useState<Connections | null>(null);
  useEffect(() => { getPrefs().then(setPrefs, () => {}); getConnections().then(setMcp, () => {}); }, []);
  const change = (patch: Partial<Prefs>) => { setError(null); savePrefs({ ...patch, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }).then(setPrefs, () => setError(t("error.network"))); };
  const field = "h-12 border-0 border-b border-border bg-transparent text-base text-foreground outline-none focus:border-foreground";
  const leave = async () => {
    setBusy(true);
    setError(null);
    try { if (!(await signOut())) setError(t("settings.unsent")); } catch { setError(t("error.network")); }
    setBusy(false);
  };
  return (
    <Page>
      <div><IconLink to="/" label={t("note.back")}><BackIcon /></IconLink></div>
      <Title className="mt-3 mb-5">{t("settings.title")}</Title>
      <Section title={t("rules.title")}>
        <p className="text-base text-muted-foreground text-pretty">{t("settings.rulesText")}</p>
        <Link to="/regler" className={textButton}>{t("settings.rules")}</Link>
      </Section>
      <LockSettings />
      <Section title={t("settings.nudge")}>
        <p className="mb-3 text-base text-muted-foreground text-pretty">{t("settings.nudgeText")}</p>
        {prefs && (
          <div className="flex gap-4">
            <label className="flex-1 text-sm text-muted-foreground">{t("settings.nudgeDay")}
              <select className={`${field} w-full`} value={prefs.nudgeDay ?? ""} onChange={(e) => change({ nudgeDay: e.target.value === "" ? null : Number(e.target.value) })}>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{new Date(Date.UTC(2027, 1, 7 + d)).toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" })}</option>)}
                <option value="">{t("settings.nudgeNever")}</option>
              </select>
            </label>
            <label className="text-sm text-muted-foreground">{t("settings.nudgeTime")}<br /><input type="time" className={field} value={prefs.nudgeTime} disabled={prefs.nudgeDay === null} onChange={(e) => { if (e.target.value) change({ nudgeTime: e.target.value }); }} /></label>
          </div>
        )}
      </Section>
      <Section title={t("settings.diary")}>
        <p className="mb-2 text-base text-muted-foreground text-pretty">{t("settings.diaryText", { tag: DIARY })}</p>
        {prefs && (
          <div className="flex min-h-12 items-center justify-between gap-4">
            <label className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" checked={prefs.diaryTime !== null} onChange={(e) => change({ diaryTime: e.target.checked ? "21:00" : null })} className="size-5 shrink-0 accent-foreground" />{t("settings.diaryAsk")}</label>
            {prefs.diaryTime !== null && <input type="time" aria-label={t("settings.diaryTime")} className={field} value={prefs.diaryTime} onChange={(e) => { if (e.target.value) change({ diaryTime: e.target.value }); }} />}
          </div>
        )}
      </Section>
      <Section title={t("settings.push")}>
        <p className="mb-3 text-base text-muted-foreground text-pretty">{t("settings.pushText")}</p>
        <PushSettings request={pushRequest} />
      </Section>
      {mcp?.url && prefs && (
        <Section title={t("settings.mcp")}>
          <p className="text-base text-muted-foreground text-pretty">{t("settings.mcpText")}</p>
          <p className="my-3 bg-muted px-3 py-2.5 font-mono text-sm break-all select-all">{mcp.url}</p>
          <label className="flex min-h-11 items-start gap-3 py-2 text-base"><input type="checkbox" checked={prefs.sharePeople} onChange={(e) => change({ sharePeople: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-foreground" /><span>{t("settings.mcpPeople")}<span className="block text-sm text-muted-foreground">{t("settings.mcpPeopleText")}</span></span></label>
          {mcp.connections.map((c) => <p key={c.clientId} className="flex items-center justify-between text-base">{c.name}<button type="button" className={textButton} onClick={() => { disconnect(c.clientId).then(getConnections).then(setMcp, () => setError(t("error.network"))); }}>{t("settings.mcpEnd")}</button></p>)}
        </Section>
      )}
      <Section title={t("trash.title")}>
        <p className="text-base text-muted-foreground text-pretty">{t("trash.text", { days: TRASH_DAYS })}</p>
        <Link to="/papperskorg" className={textButton}>{t("trash.open")}</Link>
      </Section>
      <Section title={t("settings.export")}>
        <p className="text-base text-muted-foreground text-pretty">{t("settings.exportText")}</p>
        <a href={EXPORT_URL} download className={textButton}>{t("settings.exportButton")}</a>
      </Section>
      <Section title={t("settings.languageAndTheme")}>
        <div className="space-y-4">
          <SegmentedControl className="flex w-full" aria-label={t("settings.language")} value={lang} options={LANGS} onChange={setLang} />
          <ThemeField />
        </div>
      </Section>
      <Section title={t("settings.account")}>
        <p className="text-base text-muted-foreground">{t("settings.signedInAs", { name: user?.name ?? user?.email ?? "" })}</p>
        <button type="button" className={textButton} disabled={busy} onClick={() => void leave()}>{t("settings.signOut")}</button>
        <ErrorText>{error}</ErrorText>
      </Section>
      <div className="mt-auto flex justify-center pt-8"><SuiteLink /></div>
    </Page>
  );
}

/** Only where the phone can tell who holds it. */
function LockSettings() {
  const { user } = useStore();
  const { lock } = useLock();
  const [can, setCan] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { void canLock().then(setCan); }, []);
  if (!lock && !can) return null;
  const toggle = (on: boolean) => {
    setFailed(false);
    if (!on) turnOff();
    else if (user) turnOn({ id: user.id, name: user.name ?? user.email ?? "Notis" }, 5).catch(() => setFailed(true));
  };
  return (
    <Section title={t("lock.title")}>
      <p className="mb-2 text-base text-muted-foreground text-pretty">{t("lock.text")}</p>
      <label className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" checked={!!lock} onChange={(e) => toggle(e.target.checked)} className="size-5 shrink-0 accent-foreground" />{t("lock.require")}</label>
      {lock && (
        <label className="mt-2 block text-sm text-muted-foreground">{t("lock.after")}
          <select value={lock.minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="h-12 w-full border-0 border-b border-border bg-transparent text-base text-foreground outline-none focus:border-foreground">
            {LOCK_MINUTES.map((m) => <option key={m} value={m}>{m === 0 ? t("lock.atOnce") : m === 60 ? t("lock.hour") : tn("lock.minutes", m)}</option>)}
          </select>
        </label>
      )}
      {lock && <p className="mt-3 text-sm text-muted-foreground text-pretty">{t("lock.keep")}</p>}
      <ErrorText>{failed ? t("lock.failed") : null}</ErrorText>
    </Section>
  );
}
