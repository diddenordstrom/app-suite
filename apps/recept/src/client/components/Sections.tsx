import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { t } from "../i18n";
import { useStore } from "../store";
import { GearIcon } from "./icons";
import { choice, IconLink } from "./Page";

/** The two sections of the paper; `children` is what the present one can do. */
export function Sections({ children }: { children?: ReactNode }) {
  const { old } = useStore();
  return (
    <>
      <nav className="flex items-center gap-7 border-b border-border" aria-label={t("nav.sections")}>
        <NavLink to="/" end className={({ isActive }) => choice(isActive)}>{t("list.title")}</NavLink>
        <NavLink to="/veckan" className={({ isActive }) => choice(isActive)}>{t("week.title")}</NavLink>
        <span className="-mr-3 ml-auto flex">{children}<IconLink to="/installningar" label={t("nav.settings")}><GearIcon /></IconLink></span>
      </nav>
      {old && <p role="status" className="mt-3 bg-muted px-3 py-2 text-sm">{t("offline.old")}</p>}
    </>
  );
}
