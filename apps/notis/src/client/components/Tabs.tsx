import { NavLink } from "react-router-dom";
import { t } from "../i18n";
import { cn } from "../ui";
import { GearIcon } from "./icons";
import { IconLink } from "./Page";

/** The four sections of the paper. */
export function Tabs() {
  const tab = ({ isActive }: { isActive: boolean }) => cn("inline-flex h-12 items-center text-base focus-visible:outline-2 focus-visible:outline-ring", isActive ? "font-semibold shadow-[inset_0_-2px_0_var(--foreground)]" : "text-muted-foreground");
  return (
    <nav className="flex items-center gap-7 border-b border-border" aria-label={t("nav.sections")}>
      <NavLink to="/" end className={tab}>{t("heap.title")}</NavLink>
      <NavLink to="/listor" className={tab}>{t("lists.title")}</NavLink>
      <NavLink to="/folk" className={tab}>{t("people.title")}</NavLink>
      <NavLink to="/tid" className={tab}>{t("time.title")}</NavLink>
      <span className="ml-auto"><IconLink to="/installningar" label={t("nav.settings")}><GearIcon /></IconLink></span>
    </nav>
  );
}
