import { Link } from "react-router-dom";
import type { State } from "@/shared/api";
import { Finder, rowClass } from "../components/Finder";
import { Intro } from "../components/Intro";
import { PlusIcon } from "../components/icons";
import { IconLink, inkButton, Page, Title } from "../components/Page";
import { Sections } from "../components/Sections";
import { t } from "../i18n";

export function ListPage({ state }: { state: State }) {
  return (
    <Page>
      <Sections />
      <Intro state={state} />
      <div className="mt-4 flex items-center justify-between"><Title>{t("list.title")}</Title><IconLink to="/recept/ny" label={t("list.new")} className="rounded-md border-[1.5px] border-foreground"><PlusIcon /></IconLink></div>
      {state.recipes.length ? (
        <Finder state={state} row={(r, content) => <Link to={`/recept/${r.id}`} className={rowClass}>{content}</Link>} />
      ) : (
        <div className="my-auto space-y-5 py-12">
          <Title>{t("list.empty")}</Title>
          <p className="font-display text-xl leading-7 text-pretty">{t("list.emptyText")}</p>
          <Link to="/recept/ny" className={inkButton}>{t("list.new")}</Link>
        </div>
      )}
    </Page>
  );
}
