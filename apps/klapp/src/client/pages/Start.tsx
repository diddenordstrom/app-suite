import { lang, setLang, t } from "../i18n";
import { myDraws } from "../phone";
import { LinkButton, Page, Quiet, Tag } from "../ui/kit";

export function Start() {
  const [latest] = myDraws();
  return (
    <Page title={t("start.title")} foot={<>
      {latest && <LinkButton to={`/t/${latest}`}>{t("start.again")}</LinkButton>}
      <LinkButton to="/ny" other={!!latest}>{t("start.button")}</LinkButton>
      <Quiet>{t("start.noAccount")}</Quiet>
      <button type="button" lang={lang === "sv" ? "en" : "sv"} onClick={() => setLang(lang === "sv" ? "en" : "sv")} className="min-h-12 cursor-pointer self-start text-xl underline underline-offset-4">{t("start.lang")}</button>
    </>}>
      <p>{t("start.text")}</p>
      <Tag over={t("start.tagTo")} name={t("start.tagName")} under={t("slip.from")} />
    </Page>
  );
}
