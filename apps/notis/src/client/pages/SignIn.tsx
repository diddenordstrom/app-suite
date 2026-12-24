import { loginHref } from "../api";
import { inkButton, Page } from "../components/Page";
import { t } from "../i18n";
import { Logo } from "../ui";

export function SignIn() {
  return (
    <Page className="justify-center gap-8">
      <Logo className="size-14" />
      <div className="rule-double pt-6">
        <h1 className="font-display text-6xl font-medium tracking-tighter">Notis</h1>
        <p className="mt-4 font-display text-xl leading-7 text-muted-foreground text-pretty">{t("signin.lead")}</p>
      </div>
      <a href={loginHref()} className={inkButton}>{t("signin.button")}</a>
    </Page>
  );
}
