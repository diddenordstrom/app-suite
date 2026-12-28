import { useCallback, useEffect } from "react";
import { useParams } from "react-router-dom";
import { getDraw } from "../api";
import { t } from "../i18n";
import { forget, manifestFor, remember } from "../phone";
import { useSend } from "../send";
import { Failed, Heading, LinkButton, Loading, MailButton, Page, Row, SmallButton, SmallLink } from "../ui/kit";
import { useLoad } from "../useLoad";

/** The tomte's page: everyone's link, and who has opened theirs. */
export function List() {
  const { token = "" } = useParams();
  const { data, error, load } = useLoad(useCallback(() => getDraw(token), [token]));
  const { sent, send } = useSend();
  useEffect(() => manifestFor(`/t/${token}`), [token]);
  useEffect(() => { if (data) remember(token); else if (error === "gone") forget(token); }, [data, error, token]);
  if (error) return <Failed gone={error === "gone"} retry={load} />;
  if (!data) return <Loading />;
  const mail = `mailto:?subject=${encodeURIComponent(t("list.mailSubject"))}&body=${encodeURIComponent(`${t("list.mailBody")}\n\n${location.origin}/t/${token}`)}`;
  return (
    <Page title={t("list.done")}>
      <p>{t("list.text")}</p>
      <ul>
        {data.people.map((p) => (
          <Row key={p.id} name={p.tomte ? t("names.you", { name: p.name }) : p.name} sub={t(p.opened ? "list.opened" : "list.notOpened")}>
            {p.tomte
              ? <SmallLink to={`/l/${p.token}`} label={t("list.openLabel")}>{t("list.open")}</SmallLink>
              : <SmallButton aria-label={sent === p.id ? undefined : t("list.sendLabel", { name: p.name })} onClick={() => void send(p)}><span aria-live="polite">{t(sent === p.id ? "list.copied" : "list.send")}</span></SmallButton>}
          </Row>
        ))}
      </ul>
      <LinkButton to="lagg-till" other>{t("list.add")}</LinkButton>
      <LinkButton to="ta-bort" other>{t("list.remove")}</LinkButton>
      <section className="flex flex-col gap-3 pt-2">
        <Heading>{t("list.save")}</Heading>
        <p>{t("list.saveText")}</p>
        <MailButton href={mail}>{t("list.mail")}</MailButton>
      </section>
    </Page>
  );
}
