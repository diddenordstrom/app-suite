import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { State } from "@/shared/api";
import { ApiError, getLink, join } from "../api";
import { inkButton, Page, textButton, Title } from "../components/Page";
import { locale, t } from "../i18n";
import { act, problem } from "../store";
import { ErrorText, Logo } from "../ui";

export function JoinPage({ state }: { state: State }) {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [names, setNames] = useState<string[] | null>(null);
  const [already, setAlready] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getLink(code).then((l) => { setNames(l.members.map((m) => m.name)); setAlready(l.inside); }, (e: unknown) => setError(e instanceof ApiError && e.status === 404 ? t("join.invalidLink") : problem(e)));
  }, [code]);
  const go = async () => {
    setBusy(true);
    try { await act(join(code)); navigate("/", { replace: true }); } catch (e) { setError(problem(e)); setBusy(false); }
  };
  return (
    <Page className="justify-center gap-6">
      <Logo className="size-14" />
      {names && (
        <>
          <Title>{names.join(", ")}</Title>
          <p className="font-display text-xl leading-7 text-pretty">{already ? t("join.already") : t(state.members.filter((m) => !m.guest).length > 1 ? "join.leadShared" : "join.lead", { names: new Intl.ListFormat(locale).format(names) })}</p>
          {!already && <button type="button" disabled={busy} className={inkButton} onClick={() => void go()}>{t("join.join")}</button>}
        </>
      )}
      <ErrorText>{error}</ErrorText>
      {(already || error) && <Link to="/" className={textButton}>{t("tonight.title")}</Link>}
    </Page>
  );
}
