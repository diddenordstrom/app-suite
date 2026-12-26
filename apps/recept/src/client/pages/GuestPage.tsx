import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { MAX_GUEST_NAME } from "@/shared/api";
import { ApiError, enterAsGuest, getLink, loginHref } from "../api";
import { field, inkButton, Page, textButton, Title } from "../components/Page";
import { locale, t } from "../i18n";
import { problem, start } from "../store";
import { ErrorText, Logo } from "../ui";

/** The household's link, opened on a phone without an account: a name, and in. */
export function GuestPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [names, setNames] = useState<string[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tell = (e: unknown) => setError(e instanceof ApiError && e.status === 404 ? t("join.invalidLink") : problem(e));
  useEffect(() => {
    getLink(code).then((l) => { if (l.inside) navigate("/", { replace: true }); else setNames(l.members.filter((m) => !m.guest).map((m) => m.name)); }, tell);
  }, [code, navigate]);
  const enter = async () => {
    setBusy(true);
    setError(null);
    try { await enterAsGuest(code, name.trim()); await start(); navigate("/", { replace: true }); } catch (e) { tell(e); setBusy(false); }
  };
  return (
    <Page className="justify-center gap-6">
      <Logo className="size-14" />
      <Title>Recept</Title>
      {names && (
        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
          <p className="font-display text-xl leading-7 text-pretty">{t("guest.lead", { names: new Intl.ListFormat(locale).format(names) })}</p>
          <label className="block"><span className="font-semibold">{t("guest.name")}</span>
            <input required maxLength={MAX_GUEST_NAME} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" className={field} />
            <span className="mt-2 block text-sm text-muted-foreground text-pretty">{t("guest.nameText")}</span>
          </label>
          <button type="submit" disabled={busy || !name.trim()} className={inkButton}>{t("guest.enter")}</button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
      <a href={loginHref()} className={textButton}>{t("guest.signIn")}</a>
    </Page>
  );
}
