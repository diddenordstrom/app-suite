import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { t } from "../i18n";
import { useStore } from "../store";
import { GearIcon } from "./icons";
import { cn } from "../ui";
import { choice, IconLink } from "./Page";

/** The sections of the paper; `children` is what the present one can do. */
export function Sections({ children }: { children?: ReactNode }) {
  const { old } = useStore();
  return (
    <>
      <nav className="flex items-center gap-5 border-b max-[359px]:gap-2.5 border-border" aria-label={t("nav.sections")}>
        {([["/", "tonight.title"], ["/veckan", "week.title"], ["/handla", "shop.tab"], ["/recept", "list.title"]] as const).map(([to, name]) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => cn(choice(isActive), "whitespace-nowrap max-[359px]:text-[0.93rem]")}>{t(name)}</NavLink>)}
        <span className="-mr-3 ml-auto flex">{children}<IconLink to="/installningar" label={t("nav.settings")}><GearIcon /></IconLink></span>
      </nav>
      {old && <p role="status" className="mt-3 bg-muted px-3 py-2 text-sm">{t("offline.old")}</p>}
    </>
  );
}
