import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { loginHref } from "../api";
import { field, inkButton, Page, textButton } from "../components/Page";
import { t } from "../i18n";
import { ErrorText, Logo } from "../ui";

export function SignInPage() {
  const navigate = useNavigate();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  // An app put on the home screen may not know what the browser knew, and has no address bar to open the link in.
  const open = () => {
    const code = /\/ga-med\/([\w-]+)/.exec(link)?.[1];
    if (code) navigate(`/ga-med/${code}`); else setError(t("join.invalidLink"));
  };
  return (
    <Page className="justify-center gap-8">
      <Logo className="size-14" />
      <div className="border-t-2 border-foreground pt-6">
        <h1 className="font-display text-6xl font-medium tracking-tighter">Recept</h1>
        <p className="mt-4 font-display text-xl leading-7 text-muted-foreground text-pretty">{t("signin.lead")}</p>
      </div>
      <a href={loginHref()} className={inkButton}>{t("signin.button")}</a>
      <form onSubmit={(e) => { e.preventDefault(); open(); }}>
        <label><span className="text-sm text-muted-foreground">{t("guest.paste")}</span>
          <span className="flex items-end gap-3">
            <input value={link} onChange={(e) => { setLink(e.target.value); setError(null); }} inputMode="url" autoCapitalize="none" autoCorrect="off" className={field} />
            <button type="submit" disabled={!link.trim()} className={textButton}>{t("guest.open")}</button>
          </span>
        </label>
        <ErrorText>{error}</ErrorText>
      </form>
    </Page>
  );
}
