import { useState, type ReactNode } from "react";
import { lang, LANGS, setLang } from "@homelab/i18n";
import { EXPORT_URL } from "../api";
import { BackIcon } from "../components/icons";
import { IconLink, Page, textButton, Title } from "../components/Page";
import { t } from "../i18n";
import { signOut, useStore } from "../store";
import { ErrorText, SegmentedControl, SuiteLink, ThemeField } from "../ui";

const Section = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="border-t border-border py-5"><h2 className="mb-2 font-display text-2xl">{title}</h2>{children}</section>;

export function Settings() {
  const { user } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
