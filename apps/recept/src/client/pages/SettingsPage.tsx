import { useEffect, useState, type ReactNode } from "react";
import { lang, LANGS, setLang } from "@homelab/i18n";
import { COLD_GROUPS, MAX_PEOPLE, type Member, type State } from "@/shared/api";
import { type Connections, disconnect, EXPORT_URL, getConnections, getInvite, newInvite, removeMember, savePrefs } from "../api";
import { Link, useLocation } from "react-router-dom";
import { MinusIcon, PlusIcon } from "../components/icons";
import { ReminderPart } from "../components/ReminderPart";
import { Back, Heading, IconAction, inkButton, Page, textButton, Title, tray, trayPiece } from "../components/Page";
import { MAX_WEEKS } from "@/shared/trips";
import { HowItWorks } from "../components/Intro";
import { t, tn } from "../i18n";
import { IcaPart } from "../components/IcaPart";
import { act, problem, signOut, useStore } from "../store";
import { cn, Dialog, DialogActions, ErrorText, SegmentedControl, SuiteLink, ThemeField } from "../ui";

const Section = ({ id, title, children }: { id?: string; title: string; children: ReactNode }) => <section id={id} className="scroll-mt-4 pb-7"><Heading>{title}</Heading><div className="mt-2">{children}</div></section>;
const address = "my-3 bg-muted px-3 py-2.5 font-mono text-sm break-all select-all";

export function SettingsPage({ state }: { state: State }) {
  const { user } = useStore();
  const guest = !!user?.guest;
  const accounts = state.members.filter((m) => !m.guest).length;
  const [invite, setInvite] = useState<string | null>(null);
  const [mcp, setMcp] = useState<Connections | null>(null);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState<Member | "link" | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getInvite().then(setInvite, () => {}); if (!guest) getConnections().then(setMcp, () => {}); }, [guest]);
  const attempt = (what: Promise<unknown>) => { setError(null); what.catch((e: unknown) => setError(problem(e))); };
  const takeOut = (m: Member) => { setAsking(null); attempt(act(removeMember(m.id)).then(getInvite).then(setInvite)); };
  const changeLink = () => { setAsking(null); attempt(act(newInvite()).then((u) => { setInvite(u); setCopied(false); })); };
  const { people, lunches, frozen, weeks } = state.prefs;
  // To the part that was asked for, again when what comes from the server has pushed it down.
  const { hash } = useLocation(), loaded = `${invite !== null}${mcp !== null}`;
  useEffect(() => { if (hash) requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView()); }, [hash, loaded]);
  const me = asking !== "link" && asking?.id === state.me;

  return (
    <Page>
      <div><Back to="/" /></div>
      <Title className="mt-2 mb-5">{t("settings.title")}</Title>
      <ErrorText>{error}</ErrorText>
      <Section title={t("settings.household")}>
        <p className="text-muted-foreground text-pretty">{t("settings.householdText")}</p>
        <ul className="my-2">
          {state.members.map((m) => (
            <li key={m.id} className="flex min-h-11 items-center justify-between">
              <span>{m.name}{m.id === state.me && t("settings.youSuffix")}{m.guest && <span className="text-muted-foreground"> {t("settings.byLink")}</span>}</span>
              {!guest && (m.guest || accounts > 1) && <button type="button" className={textButton} onClick={() => setAsking(m)}>{m.id === state.me ? t("settings.leave") : t("common.remove")}</button>}
            </li>
          ))}
        </ul>
        {invite && (
          <>
            <p className="text-muted-foreground text-pretty">{t("settings.linkText")}</p>
            <p className={address}>{invite}</p>
            <div className="flex gap-6">
              <button type="button" className={textButton} onClick={() => attempt(navigator.clipboard.writeText(invite).then(() => setCopied(true)))}>{copied ? t("common.copied") : t("common.copy")}</button>
              {!guest && <button type="button" className={textButton} onClick={() => setAsking("link")}>{t("settings.replaceLink")}</button>}
            </div>
          </>
        )}
      </Section>
      <Section id="middagarna" title={t("prefs.title")}>
        <div className="flex items-center">
          <span className="mr-auto">{t("prefs.people")}</span>
          <IconAction label={t("prefs.fewer")} disabled={people <= 1} onClick={() => attempt(act(savePrefs({ people: people - 1, lunches })))}><MinusIcon /></IconAction>
          <span role="status" className="min-w-8 text-center font-semibold tabular-nums">{people}</span>
          <IconAction label={t("prefs.more")} disabled={people >= MAX_PEOPLE} onClick={() => attempt(act(savePrefs({ people: people + 1, lunches })))} className="-mr-3"><PlusIcon /></IconAction>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4"><span>{t("prefs.lunches")}</span><input type="checkbox" checked={lunches} onChange={(e) => attempt(act(savePrefs({ people, lunches: e.target.checked })))} className="size-6 shrink-0 accent-foreground" /></label>
        <div role="group" aria-label={t("prefs.weeks")} className="mt-3">
          <span>{t("prefs.weeks")}</span>
          <div className={cn(tray, "mt-2")}>{Array.from({ length: MAX_WEEKS }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={weeks === n} className={trayPiece(weeks === n)} onClick={() => attempt(act(savePrefs({ people, lunches, weeks: n })))}>{tn("prefs.everyWeeks", n)}</button>)}</div>
          <p className="mt-2 text-[0.95rem] text-muted-foreground text-pretty">{t(weeks > 1 ? "prefs.weeksText" : "prefs.weekText")}</p>
        </div>
      </Section>
      <Section title={t("cold.title")}>
        <p className="mb-2 text-muted-foreground text-pretty">{t("cold.text")}</p>
        {COLD_GROUPS.map((g) => (
          <div key={g} role="group" aria-label={t(`cold.${g}`)} className="flex min-h-14 items-center justify-between gap-4 border-t border-border">
            <span className="font-semibold">{t(`cold.${g}`)}</span>
            <span className={cn(tray, "w-44 shrink-0")}>{[true, false].map((on) => <button key={String(on)} type="button" aria-pressed={frozen[g] === on} className={trayPiece(frozen[g] === on)} onClick={() => attempt(act(savePrefs({ people, lunches, frozen: { [g]: on } })))}>{t(on ? "cold.frozen" : "cold.fresh")}</button>)}</span>
          </div>
        ))}
      </Section>
      <Section title={t("staples.name")}>
        <p className="text-muted-foreground text-pretty">{t("staples.lead")}</p>
        <Link to="/handla/basvaror?fran=installningar" className={textButton}>{t("staples.open")}</Link>
      </Section>
      <Section id="frysen" title={t("thaw.title")}><ReminderPart /></Section>
      {!state.rights.guest && <Section title={t("edit.tags")}>
        <p className="text-muted-foreground text-pretty">{t("tags.lead")}</p>
        <Link to="/installningar/taggar" className={textButton}>{t("tags.open")}</Link>
      </Section>}
      {mcp?.url && (
        <Section title={t("settings.mcp")}>
          <p className="text-muted-foreground text-pretty">{t("settings.mcpText")}</p>
          <p className={address}>{mcp.url}</p>
          {mcp.connections.map((c) => <p key={c.clientId} className="flex items-center justify-between">{c.name}<button type="button" className={textButton} onClick={() => attempt(disconnect(c.clientId).then(getConnections).then(setMcp))}>{t("settings.mcpEnd")}</button></p>)}
        </Section>
      )}
      {state.ica !== "off" && <Section id="ica" title={t("ica.title")}><IcaPart connected={state.ica === "connected"} /></Section>}
      {state.recipes.length > 0 && (
        <Section title={t("settings.export")}>
          <p className="text-muted-foreground text-pretty">{t("settings.exportText")}</p>
          <a href={EXPORT_URL} download className={textButton}>{t("settings.exportButton")}</a>
        </Section>
      )}
      <Section title={t("intro.title")}><HowItWorks state={state} /></Section>
      <Section title={t("settings.languageAndTheme")}>
        <div className="space-y-4">
          <SegmentedControl className="flex w-full" aria-label={t("settings.language")} value={lang} options={LANGS} onChange={setLang} />
          <ThemeField />
        </div>
      </Section>
      <Section title={t("settings.account")}>
        <p className="text-muted-foreground">{t("settings.signedInAs", { name: user?.name ?? user?.email ?? "" })}</p>
        <button type="button" className={textButton} onClick={() => attempt(signOut())}>{t("settings.signOut")}</button>
      </Section>
      <div className="mt-auto flex justify-center pt-8"><SuiteLink /></div>
      <Dialog open={asking !== null} onClose={() => setAsking(null)} title={asking === "link" ? t("settings.replaceLink") : me ? t("settings.leave") : t("common.remove")}>
        <p className="text-pretty">{asking === "link" ? t("settings.confirmLink") : me ? t("settings.confirmLeave") : t("settings.confirmTakeOut", { name: asking?.name ?? "" })}</p>
        <DialogActions><button type="button" className={inkButton} onClick={() => { if (asking === "link") changeLink(); else if (asking) takeOut(asking); }}>{asking === "link" ? t("settings.replaceLink") : me ? t("settings.leave") : t("common.remove")}</button></DialogActions>
      </Dialog>
    </Page>
  );
}
