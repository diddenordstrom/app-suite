import { useEffect, useState, type ReactNode } from "react";
import { lang, LANGS, setLang } from "@homelab/i18n";
import type { Member, State } from "@/shared/api";
import { type Connections, disconnect, EXPORT_URL, getConnections, getInvite, newInvite, removeMember } from "../api";
import { Back, Heading, inkButton, Page, textButton, Title } from "../components/Page";
import { t } from "../i18n";
import { IcaPart } from "../components/IcaPart";
import { act, problem, signOut, useStore } from "../store";
import { Dialog, DialogActions, ErrorText, SegmentedControl, SuiteLink, ThemeField } from "../ui";

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-border py-5"><Heading>{title}</Heading><div className="mt-2">{children}</div></section>;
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
      {mcp?.url && (
        <Section title={t("settings.mcp")}>
          <p className="text-muted-foreground text-pretty">{t("settings.mcpText")}</p>
          <p className={address}>{mcp.url}</p>
          {mcp.connections.map((c) => <p key={c.clientId} className="flex items-center justify-between">{c.name}<button type="button" className={textButton} onClick={() => attempt(disconnect(c.clientId).then(getConnections).then(setMcp))}>{t("settings.mcpEnd")}</button></p>)}
        </Section>
      )}
      {state.ica !== "off" && <Section title={t("ica.title")}><IcaPart connected={state.ica === "connected"} /></Section>}
      {state.recipes.length > 0 && (
        <Section title={t("settings.export")}>
          <p className="text-muted-foreground text-pretty">{t("settings.exportText")}</p>
          <a href={EXPORT_URL} download className={textButton}>{t("settings.exportButton")}</a>
        </Section>
      )}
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
