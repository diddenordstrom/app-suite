import { Link, useParams } from "react-router-dom";
import { t } from "../i18n";

export function NewMatch() {
  const { code } = useParams();
  return (
    <main className="mx-auto max-w-md px-4 pt-6">
      <Link to={`/g/${code}`} className="text-sm font-bold text-muted-foreground">← {t("back")}</Link>
      <h1 className="mt-3 text-2xl font-black">{t("newMatch.title")}</h1>
      <p className="mt-2 text-muted-foreground">{t("app.soon")}</p>
    </main>
  );
}
