import { Link } from "react-router-dom";
import { useMe } from "../me";
import { t } from "../i18n";
import { Marks, Screen } from "../ui/kit";

export function Home() {
  const me = useMe().data!;
  return (
    <Screen>
      <header className="flex items-center justify-between px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-4"><h1 className="text-[1.9375rem] leading-none font-bold tracking-[-0.045em]">hundöra</h1><Marks /></header>
      <div className="flex flex-col gap-3 p-5">
        {me.clubs.map((c) => <Link key={c.id} to={`/klubb/${c.id}`} className="pill pill-line">{c.name}</Link>)}
        {me.mayStartClub ? <Link to="/ny-klubb" className="quiet">{t("club.new")}</Link> : <p>{t("welcome.outside")}</p>}
      </div>
    </Screen>
  );
}
